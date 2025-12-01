#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fetch as undiciFetch } from "undici";
const fetchFn = typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : undiciFetch;

const parseEnvNumber = (value, fallback) => {
    if (value === undefined)
        return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

// config
const VAULT_ADDR = process.env.VAULT_ADDR ?? 'http://vault:8200';
const VAULT_TOKEN = process.env.VAULT_TOKEN ?? '';
const VAULT_NAMESPACE = process.env.VAULT_NAMESPACE ?? '';
const SECRET_PATH = process.env.VAULT_SECRET_PATH ?? 'secret/data/backend'; // KV v2
const TRANSIT_KEY = process.env.VAULT_TRANSIT_KEY ?? 'backend';
const RUNTIME_ENV_FILE = process.env.RUNTIME_ENV_FILE ?? path.join(process.cwd(), '.env.runtime');
const FETCH_TIMEOUT_MS = parseEnvNumber(process.env.FETCH_TIMEOUT_MS, 5000);
const BASE_BACKOFF_MS = parseEnvNumber(process.env.BASE_BACKOFF_MS, 200);
const RETRIES = parseEnvNumber(process.env.RETRIES, 3);
const TRANSIT_CONTEXT_B64 = process.env.VAULT_TRANSIT_CONTEXT_B64 ?? '';
const TRANSIT_NONCE_B64 = process.env.VAULT_TRANSIT_NONCE_B64 ?? '';
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
function buildHeaders(extra = {}) {
    const headers = {
        'X-Vault-Token': VAULT_TOKEN,
        'Accept': 'application/json',
        ...extra,
    };
    if (VAULT_NAMESPACE)
        headers['X-Vault-Namespace'] = VAULT_NAMESPACE;
    return headers;
}
async function fetchWithRetries(url, init = {}) {
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
        const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
        try {
            const res = await fetchFn(url, { ...init, signal });
            if (res.status === 429 || res.status === 503) {
                if (attempt === RETRIES)
                    return res;
                const retryAfterHeader = res.headers.get('retry-after');
                const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : 0;
                const delay = retryAfterSeconds > 0
                    ? retryAfterSeconds * 1000
                    : (BASE_BACKOFF_MS * 2 ** attempt) + Math.floor(Math.random() * 100);
                await sleep(delay);
                continue;
            }
            return res;
        }
        catch (error) {
            if (attempt === RETRIES) {
                if (error instanceof Error)
                    throw error;
                throw new Error(String(error));
            }
            const delay = (BASE_BACKOFF_MS * 2 ** attempt) + Math.floor(Math.random() * 100);
            await sleep(delay);
        }
    }
    throw new Error('Unreachable retry state');
}
// .env encoding
function envEncode(value) {
    let v = value.replace(/\r/g, '').replace(/\n/g, '\\n');
    if (/[=\s#"']/u.test(v) || v.includes('\\'))
        v = `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    return v;
}
function atomicWriteEnv(file, data) {
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, data, { encoding: 'utf8', mode: 0o644 });
    fs.renameSync(tmp, file);
    try {
        fs.chmodSync(file, 0o644);
    }
    catch {
        // Best-effort; ignore chmod failures on platforms that do not support it.
    }
}
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
async function readKV(secretPath) {
    // Try KV v2 first: /v1/<mount>/data/<name>, value at data.data
    const urlV2 = new URL(`/v1/${secretPath}`, VAULT_ADDR);
    let res = await fetchWithRetries(urlV2, { headers: buildHeaders() });
    if (res.ok) {
        const payload = await res.json();
        const data = isRecord(payload) && isRecord(payload.data) && isRecord(payload.data.data)
            ? payload.data.data
            : null;
        if (data)
            return data;
        throw new Error('Vault KV v2 response missing data.data object');
    }
    // Fallback to KV v1 path & shape
    if (res.status === 404 || /\/data\//u.test(secretPath)) {
        const v1Path = secretPath.replace(/\/data\//gu, '/'); // "secret/data/backend" -> "secret/backend"
        const urlV1 = new URL(`/v1/${v1Path}`, VAULT_ADDR);
        res = await fetchWithRetries(urlV1, { headers: buildHeaders() });
        if (res.ok) {
            const payload = await res.json();
            const data = isRecord(payload) && isRecord(payload.data) ? payload.data : payload;
            if (isRecord(data))
                return data;
            throw new Error('Vault KV v1 response missing data object');
        }
        const body = await res.text();
        throw new Error(`Failed to fetch secrets (v1 & v2) (${res.status}): ${body}`);
    }
    const body = await res.text();
    throw new Error(`Failed to fetch secrets (${res.status}): ${body}`);
}
async function transitDecryptBatch(keyName, ciphertexts) {
    if (ciphertexts.length === 0)
        return [];
    const url = new URL(`/v1/transit/decrypt/${encodeURIComponent(keyName)}`, VAULT_ADDR);
    const batch_input = ciphertexts.map(ciphertext => {
        const item = { ciphertext };
        if (TRANSIT_CONTEXT_B64)
            item.context = TRANSIT_CONTEXT_B64;
        if (TRANSIT_NONCE_B64)
            item.nonce = TRANSIT_NONCE_B64;
        return item;
    });
    const res = await fetchWithRetries(url, {
        method: 'POST',
        headers: buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ batch_input }),
    });
    if (!res.ok) {
        const body = await res.text();
        throw new Error(`Transit decrypt failed (${res.status}): ${body}`);
    }
    const payload = await res.json();
    if (!isRecord(payload) || !isRecord(payload.data) || !Array.isArray(payload.data.batch_results))
        throw new Error('Transit decrypt response missing batch_results');
    const results = payload.data.batch_results;
    return results.map(result => {
        if (result?.error)
            throw new Error(`Transit decrypt item error: ${result.error}`);
        const plaintextB64 = result?.plaintext;
        if (!plaintextB64)
            throw new Error('Transit decrypt item missing plaintext');
        return Buffer.from(plaintextB64, 'base64').toString('utf8');
    });
}
(async function main() {
    if (!VAULT_TOKEN)
        throw new Error('VAULT_TOKEN is not set; cannot authenticate to Vault.');
    const kvSecrets = await readKV(SECRET_PATH);
    if (Object.keys(kvSecrets).length === 0)
        throw new Error(`No secrets returned from Vault path '${SECRET_PATH}'.`);
    const plainEntries = [];
    const cipherEntries = [];
    for (const [key, value] of Object.entries(kvSecrets)) {
        const stringValue = String(value);
        if (key.endsWith('_CIPHERTEXT'))
            cipherEntries.push([key, stringValue]);
        else
            plainEntries.push([key, stringValue]);
    }
    const decrypted = await transitDecryptBatch(TRANSIT_KEY, cipherEntries.map(([, ciphertext]) => ciphertext));
    if (decrypted.length !== cipherEntries.length)
        throw new Error('Transit decrypt returned an unexpected number of results');
    const resolved = {};
    for (const [key, value] of plainEntries)
        resolved[key] = value;
    cipherEntries.forEach(([key], index) => {
        const targetKey = key.replace(/_CIPHERTEXT$/u, '');
        const plaintext = decrypted[index];
        if (plaintext === undefined)
            throw new Error(`Missing plaintext for cipher entry '${key}'`);
        resolved[targetKey] = plaintext;
    });
    const lines = Object.entries(resolved)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${envEncode(value)}`)
        .join('\n') + '\n';
    atomicWriteEnv(RUNTIME_ENV_FILE, lines);
})().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exit(1);
});
