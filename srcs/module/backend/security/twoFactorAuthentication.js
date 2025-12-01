import * as QRCode from "qrcode";
//import * as bcrypt from "bcrypt";
import { config } from "../config/config.js";
import { authenticator } from "otplib";
import * as crypto from "node:crypto";
import * as argon2 from "argon2";
/* RFC 9106 ARGON2 FOR KEY DERIVATION : MODERN AND SECURE */
const ARGON2_TIME_COST = 3;
const ARGON2_MEMORY_COST = 65536;
const ARGON2_PARALLELISM = 2;
const KEY_DERIVATION_SALT = config.totp.salt;
const ENCRYPTION_ALGORITHM = "aes-256-gcm"; // impossible to crack
const IV_LENGTH_BYTES = 12; // recommended value for GCM
const KEY_LENGTH_BYTES = 32; // 256 bits for AES-256
authenticator.options = { window: [1, 1] };
let encryptionKey;
async function deriveEncryptionKey(rawKey) {
    if (!rawKey || rawKey === "" || typeof rawKey !== "string")
        throw new Error("2FA encryption key not found");
    try {
        return argon2.hash(rawKey, {
            salt: Buffer.from(KEY_DERIVATION_SALT, "utf-8"),
            timeCost: ARGON2_TIME_COST,
            memoryCost: ARGON2_MEMORY_COST,
            parallelism: ARGON2_PARALLELISM,
            type: argon2.argon2id,
            raw: true,
        });
    }
    catch (e) {
        console.error("2FA Module (key derivation) failed", e);
        const message = e instanceof Error ? e.message : String(e);
        throw new Error(message);
    }
}
export async function initializeSecurityModule() {
    encryptionKey = await deriveEncryptionKey(config.totp.encryptionKey);
}
function encryptSecret(secret) {
    if (!encryptionKey)
        throw new Error("Security Module initialization failed");
    try {
        const iv = crypto.randomBytes(IV_LENGTH_BYTES);
        const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, encryptionKey, iv);
        const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
        const authTag = cipher.getAuthTag(); // encryption = getAuthTag
        const payload = {
            iv: iv.toString("base64"),
            tag: authTag.toString("base64"),
            data: encrypted.toString("base64")
        };
        return (JSON.stringify(payload));
    }
    catch (e) {
        console.error("Encryption failed: ", e);
        const message = e instanceof Error ? e.message : String(e);
        throw new Error(message);
    }
}
function decryptSecret(encryptedPayload) {
    if (!encryptionKey)
        throw new Error("Security Module initialization failed");
    try {
        const payload = JSON.parse(encryptedPayload);
        const iv = Buffer.from(payload.iv, "base64");
        const authTag = Buffer.from(payload.tag, "base64");
        const encrypted = Buffer.from(payload.data, "base64");
        const decipher = crypto.createDecipheriv(ENCRYPTION_ALGORITHM, encryptionKey, iv);
        decipher.setAuthTag(authTag); // setAuthTag = decryption
        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
        return (decrypted.toString("utf-8"));
    }
    catch (e) {
        console.error("Decryption failed", e);
        const message = e instanceof Error ? e.message : String(e);
        throw new Error(message);
    }
}
async function generateSetupData(username) {
    const secret = authenticator.generateSecret();
    const issuer = config.totp.issuer ?? "Transcendence 2FA Service";
    const otpAuthURL = authenticator.keyuri(username, issuer, secret);
    const qrCodeDataURL = await QRCode.toDataURL(otpAuthURL);
    return { secret, otpAuthURL, qrCodeDataURL };
}
function verifyToken(token, secret) {
    return (authenticator.check(token, secret));
}
function generatePlainRecoveryCode(length) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.randomBytes(length);
    if (!bytes)
        throw new Error("crypto module failed to generate random bytes");
    let output = "";
    let i = 0;
    while (i < length) {
        const byte = bytes[i];
        if (byte === undefined)
            throw new Error("out of bound access of array (this one should be impossible)");
        const index = byte % alphabet.length;
        output += alphabet.charAt(index);
        i++;
    }
    return (output);
}
async function generateRecoveryCode(count = config.totp.recoveryCode.count, length = config.totp.recoveryCode.length) {
    const plainCode = [];
    let i = 0;
    while (i < count) {
        plainCode.push(generatePlainRecoveryCode(length));
        i++;
    }
    const hashedCode = await Promise.all(plainCode.map((code) => argon2.hash(code)));
    return { plainCode, hashedCode };
}
async function consumeRecoveryCode(inputCode, hashedCode) {
    if (!Array.isArray(hashedCode) || hashedCode.length === 0) {
        return { matched: false };
    }
    let i = 0;
    while (i < hashedCode.length) {
        const hashed = hashedCode[i];
        if (typeof hashed === "undefined") {
            i++;
            continue;
        }
        const isMatch = await argon2.verify(hashed, inputCode);
        if (isMatch) {
            const remaining = [...hashedCode.slice(0, i), ...hashedCode.slice(i + 1)];
            return { matched: true, remaining };
        }
        i++;
    }
    return { matched: false };
}
module.exports = {
    encryptSecret,
    decryptSecret,
    generateSetupData,
    verifyToken,
    generateRecoveryCode,
    consumeRecoveryCode
};
