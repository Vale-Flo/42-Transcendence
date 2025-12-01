const crypto = require('crypto');
const { authenticator } = require('otplib');
const QRCode = require('qrcode');
const bcrypt = require('bcrypt');
const { getConfig } = require('../config/config');

// Allow a small time window to absorb minor clock drift.
authenticator.options = { window: 1 };

function deriveEncryptionKey(rawKey)
{
	if (!rawKey || typeof rawKey !== 'string') {
		throw new Error('TOTP encryption key is not defined');
	}

	// Try base64 decoding first
	try {
		const base64Decoded = Buffer.from(rawKey, 'base64');
		if (base64Decoded.length === 32)
			return base64Decoded;
	} catch {
		// Ignore decoding errors and fall back to other strategies.
	}

	// Fallback to hex representation
	if (/^[0-9a-fA-F]{64}$/.test(rawKey))
		return Buffer.from(rawKey, 'hex');

	// Final fallback: derive a 32-byte key with SHA-256 of the provided string.
	return crypto.createHash('sha256').update(rawKey, 'utf8').digest();
}

let encryptionKey;

function ensureEncryptionKey()
{
	if (!encryptionKey) {
		const { totp } = getConfig();
		encryptionKey = deriveEncryptionKey(totp.encryptionKey);
	}
	return encryptionKey;
}

function encryptSecret(secret)
{
	const key = ensureEncryptionKey();
	const iv = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
	const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
	const authTag = cipher.getAuthTag();

	const payload = {
		iv: iv.toString('base64'),
		tag: authTag.toString('base64'),
		data: encrypted.toString('base64')
	};

	return JSON.stringify(payload);
}

function decryptSecret(serialized)
{
	if (!serialized)
		throw new Error('Missing two-factor secret');

	let payload;
	try {
		payload = JSON.parse(serialized);
	} catch (error) {
		throw new Error('Invalid two-factor secret payload');
	}

	const iv = Buffer.from(payload.iv, 'base64');
	const authTag = Buffer.from(payload.tag, 'base64');
	const data = Buffer.from(payload.data, 'base64');

	const key = ensureEncryptionKey();
	const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
	decipher.setAuthTag(authTag);

	const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
	return decrypted.toString('utf8');
}

async function generateSetupData(user)
{
	const secret = authenticator.generateSecret();
	const issuer = getConfig().totp.issuer || 'Transcendence';
	const otpauthUrl = authenticator.keyuri(user.email, issuer, secret);
	const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

	return { secret, otpauthUrl, qrCodeDataUrl };
}

function verifyToken(token, secret)
{
	return authenticator.check(token, secret);
}

function generatePlainRecoveryCode(length)
{
	const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	const bytes = crypto.randomBytes(length);
	let output = '';

	for (let i = 0; i < length; i++) {
		output += alphabet[bytes[i] % alphabet.length];
	}

	return output;
}

async function generateRecoveryCodes(
	count,
	length
) {
	const {
		totp: {
			recoveryCodes: { count: defaultCount, length: defaultLength },
		},
	} = getConfig();
	const effectiveCount = Number.isFinite(count) ? count : defaultCount;
	const effectiveLength = Number.isFinite(length) ? length : defaultLength;

	const plainCodes = [];
	for (let i = 0; i < effectiveCount; i++) {
		plainCodes.push(generatePlainRecoveryCode(effectiveLength));
	}

	const hashedCodes = await Promise.all(
		plainCodes.map((code) => bcrypt.hash(code, 10))
	);

	return { plainCodes, hashedCodes };
}

async function consumeRecoveryCode(inputCode, hashedCodes)
{
	if (!Array.isArray(hashedCodes) || hashedCodes.length === 0) {
		return { matched: false };
	}

	for (let index = 0; index < hashedCodes.length; index++) {
		const hashed = hashedCodes[index];
		const isMatch = await bcrypt.compare(inputCode, hashed);
		if (isMatch) {
			const remaining = [...hashedCodes.slice(0, index), ...hashedCodes.slice(index + 1)];
			return { matched: true, remaining };
		}
	}

	return { matched: false };
}

module.exports = {
	encryptSecret,
	decryptSecret,
	generateSetupData,
	verifyToken,
	generateRecoveryCodes,
	consumeRecoveryCode
};
