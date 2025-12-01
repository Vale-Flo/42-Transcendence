// srcs/module/backend/security/vault.js

const fs = require("node:fs");
const path = require("node:path");
const { fetch: undiciFetch } = require("undici");

const fetchFn =
	typeof globalThis.fetch === "function"
		? globalThis.fetch.bind(globalThis)
		: undiciFetch;

// ---------- helpers ----------

function parseEnvNumber(name, fallback) {
	const raw = process.env[name];
	if (raw === undefined) return fallback;
	const n = Number(raw);
	return Number.isFinite(n) ? n : fallback;
}

const VAULT_ADDR = process.env.VAULT_ADDR || "http://vault:8200";
const VAULT_SECRET_PATH =
	process.env.VAULT_SECRET_PATH || "secret/data/backend";
const VAULT_TOKEN_PATH =
	process.env.VAULT_TOKEN_PATH || path.join("/vault/tokens", "backend.token");
const VAULT_TRANSIT_KEY = process.env.VAULT_TRANSIT_KEY;

const HTTP_RETRIES = parseEnvNumber("VAULT_HTTP_RETRIES", 3);
const HTTP_RETRY_DELAY_MS = parseEnvNumber(
	"VAULT_HTTP_RETRY_DELAY_MS",
	200
);
const HTTP_TIMEOUT_MS = parseEnvNumber("VAULT_HTTP_TIMEOUT_MS", 3000);

// ---------- token loading ----------

function readBackendToken() {
	let raw;
	try {
		raw = fs.readFileSync(VAULT_TOKEN_PATH, "utf8").trim();
	} catch (err) {
		throw new Error(
			`Failed to read Vault token file at "${VAULT_TOKEN_PATH}": ${err.message}`
		);
	}

	// Support both "plain id" and "-format=json" formats
	try {
		const parsed = JSON.parse(raw);
		if (parsed && parsed.auth && parsed.auth.client_token) {
			return parsed.auth.client_token;
		}
		if (parsed && parsed.id) return parsed.id;
	} catch {
		// not JSON, fall back to raw
	}

	if (!raw) {
		throw new Error(
			`Vault token file "${VAULT_TOKEN_PATH}" is empty or invalid`
		);
	}
	return raw;
}

function buildHeaders(token) {
	return {
		"X-Vault-Token": token,
		Accept: "application/json",
	};
}

async function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetries(url, options) {
	let lastError;
	for (let attempt = 0; attempt <= HTTP_RETRIES; attempt++) {
		try {
			const controller = new AbortController();
			const timeout = setTimeout(
				() => controller.abort(),
				HTTP_TIMEOUT_MS
			);

			const res = await fetchFn(url, {
				...options,
				signal: controller.signal,
			});
			clearTimeout(timeout);

			// retry on 5xx or network-level errors, but return 4xx directly
			if (res.status >= 500) {
				lastError = new Error(
					`Vault HTTP ${res.status} ${res.statusText}`
				);
			} else {
				return res;
			}
		} catch (err) {
			lastError = err;
		}
		if (attempt < HTTP_RETRIES) {
			await sleep(HTTP_RETRY_DELAY_MS);
		}
	}
	throw lastError || new Error("Unknown error talking to Vault");
}

function isRecord(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---------- KV read (v2 with v1 fallback) ----------

async function readKV(secretPath, token) {
	// 1) Try KV v2: /v1/<mount>/data/<name>, values at payload.data.data
	const urlV2 = new URL(`/v1/${secretPath}`, VAULT_ADDR);
	let res = await fetchWithRetries(urlV2, {
		headers: buildHeaders(token),
	});

	if (res.ok) {
		const payload = await res.json();
		const data =
			isRecord(payload) &&
				isRecord(payload.data) &&
				isRecord(payload.data.data)
				? payload.data.data
				: null;

		if (!data) {
			throw new Error(
				`Vault KV v2 response missing data.data at "${secretPath}"`
			);
		}
		return data;
	}

	// 2) Fallback KV v1: strip `/data/` and look at payload.data
	const v1Path = secretPath.replace("/data/", "/");
	const urlV1 = new URL(`/v1/${v1Path}`, VAULT_ADDR);

	res = await fetchWithRetries(urlV1, {
		headers: buildHeaders(token),
	});

	if (!res.ok) {
		throw new Error(
			`Vault KV read failed for both v2 ("${secretPath}") and v1 ("${v1Path}"), last status: ${res.status} ${res.statusText}`
		);
	}

	const payload = await res.json();
	const data =
		isRecord(payload) && isRecord(payload.data) ? payload.data : null;

	if (!data) {
		throw new Error(
			`Vault KV v1 response missing data at "${v1Path}"`
		);
	}
	return data;
}

// ---------- Transit decrypt for *_CIPHERTEXT ----------

async function transitDecryptBatch(cipherEntries, token) {
	const keys = Object.keys(cipherEntries);
	if (keys.length === 0) return {};

	const url = new URL(
		`/v1/transit/decrypt/${encodeURIComponent(VAULT_TRANSIT_KEY)}`,
		VAULT_ADDR
	);

	const batch_input = keys.map((key) => ({
		ciphertext: cipherEntries[key],
	}));

	const res = await fetchWithRetries(url, {
		method: "POST",
		headers: {
			...buildHeaders(token),
			"Content-Type": "application/json",
		},
		body: JSON.stringify({ batch_input }),
	});

	if (!res.ok) {
		throw new Error(
			`Vault transit decrypt failed: ${res.status} ${res.statusText}`
		);
	}

	const payload = await res.json();
	const data = payload && payload.data;

	// transit batch decrypt returns data.batch_results[]
	if (isRecord(data) && Array.isArray(data.batch_results)) {
		const out = {};
		data.batch_results.forEach((entry, index) => {
			if (!entry || !entry.plaintext) {
				throw new Error(
					`Missing plaintext in batch result for index ${index}`
				);
			}
			const plaintext = Buffer.from(
				entry.plaintext,
				"base64"
			).toString("utf8");
			const originalKey = keys[index];
			const targetKey = originalKey.replace(/_CIPHERTEXT$/, "");
			out[targetKey] = plaintext;
		});
		return out;
	}

	// single decrypt fallback (non-batch)
	if (isRecord(data) && typeof data.plaintext === "string") {
		const plaintext = Buffer.from(data.plaintext, "base64").toString(
			"utf8"
		);
		const singleKey = keys[0].replace(/_CIPHERTEXT$/, "");
		return { [singleKey]: plaintext };
	}

	throw new Error("Unexpected Vault transit decrypt response format");
}

// ---------- main high-level loader ----------

async function loadBackendSecrets() {
	const token = readBackendToken();

	// 1) Read KV from Vault
	const kvData = await readKV(VAULT_SECRET_PATH, token);

	// 2) Split into plain vs *_CIPHERTEXT
	const plainEntries = {};
	const cipherEntries = {};

	for (const [key, value] of Object.entries(kvData)) {
		if (typeof value !== "string") continue; // ignore non-string
		if (key.endsWith("_CIPHERTEXT")) {
			cipherEntries[key] = value;
		} else {
			plainEntries[key] = value;
		}
	}

	// 3) Decrypt ciphertext entries via transit
	const decrypted = await transitDecryptBatch(cipherEntries, token);

	// 4) Merge resolved secrets (env-style map)
	const resolved = { ...plainEntries, ...decrypted };

	// 5) Optionally copy into process.env for compatibility
	for (const [key, value] of Object.entries(resolved)) {
		if (typeof value === "string") {
			process.env[key] = value;
		}
	}

	// 6) Map to the structured "secret" object used by server.js / config.js
	const secret = {
		jwtSecret: resolved.JWT_SECRET || resolved.jwt_secret,
		dbPassword: resolved.DB_PASSWORD || resolved.db_password,
		totpEncryptionKey:
			resolved.TOTP_ENCRYPTION_KEY || resolved.totp_encryption_key,
		oauth: {
			"42paris": {
				clientId:
					resolved.OAUTH_42PARIS_CLIENT_ID ||
					resolved.oauth_42paris_client_id,
				clientSecret:
					resolved.OAUTH_42PARIS_CLIENT_SECRET ||
					resolved.oauth_42paris_client_secret,
				redirectUri:
					resolved.OAUTH_42PARIS_REDIRECT_URI ||
					resolved.oauth_42paris_redirect_uri,
			},
			microsoft: {
				clientId:
					resolved.OAUTH_MICROSOFT_CLIENT_ID ||
					resolved.oauth_microsoft_client_id,
				clientSecret:
					resolved.OAUTH_MICROSOFT_CLIENT_SECRET ||
					resolved.oauth_microsoft_client_secret,
				tenantId:
					resolved.OAUTH_MICROSOFT_TENANT_ID ||
					resolved.oauth_microsoft_tenant_id,
				redirectUri:
					resolved.OAUTH_MICROSOFT_REDIRECT_URI ||
					resolved.oauth_microsoft_redirect_uri,
			},
			github: {
				clientId:
					resolved.OAUTH_GITHUB_CLIENT_ID ||
					resolved.oauth_github_client_id ||
					resolved.OAUTH_GIT_CLIENT_ID,
				clientSecret:
					resolved.OAUTH_GITHUB_CLIENT_SECRET ||
					resolved.oauth_github_client_secret ||
					resolved.OAUTH_GIT_CLIENT_SECRET,
				redirectUri:
					resolved.OAUTH_GITHUB_REDIRECT_URI ||
					resolved.oauth_github_redirect_uri ||
					resolved.OAUTH_GIT_REDIRECT_URI,
			},
			google: {
				clientId:
					resolved.OAUTH_GOOGLE_CLIENT_ID ||
					resolved.oauth_google_client_id,
				clientSecret:
					resolved.OAUTH_GOOGLE_CLIENT_SECRET ||
					resolved.oauth_google_client_secret,
				redirectUri:
					resolved.OAUTH_GOOGLE_REDIRECT_URI ||
					resolved.oauth_google_redirect_uri,
			},
		},
	};

	if (!secret.jwtSecret) {
		throw new Error('Vault secret missing "JWT_SECRET" / "jwt_secret"');
	}
	if (!secret.totpEncryptionKey) {
		throw new Error(
			'Vault secret missing "TOTP_ENCRYPTION_KEY" / "totp_encryption_key"'
		);
	}

	return secret;
}

module.exports = { loadBackendSecrets };
