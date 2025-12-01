const db = require('../database/connection');
const bcrypt = require('bcrypt');
const { getDefaultAvatar } = require('../services/avatarService');

function sanitizeRemoteAvatarUrl(url) {
	if (url === null)
		return null;
	if (typeof url !== 'string')
		return null;
	const trimmed = url.trim();
	if (trimmed.length === 0)
		return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
			return null;
		return parsed.toString();
	} catch {
		return null;
	}
}

class User
{
	static async create(username, email, password, options = {})
	{
		const passwordHash = await bcrypt.hash(password, 10);
		const avatar = options.avatar ?? getDefaultAvatar();
		const remoteAvatarUrl = sanitizeRemoteAvatarUrl(options.remoteAvatarUrl ?? null);

		const stmt = db.prepare(`
			INSERT INTO users (username, email, password_hash, avatar_blob, avatar_mime, avatar_remote_url, avatar_updated_at)
			VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		`);

		try {
			const result = stmt.run(username, email, passwordHash, avatar.buffer, avatar.mime, remoteAvatarUrl);
			const created = this.findById(result.lastInsertRowid);
			return created ?? {
				id: result.lastInsertRowid,
				username,
				email
			};
		} catch (error) {
			if (error.message.includes('UNIQUE constraint failed'))
				throw new Error('auth.error.registration.duplicate');
			throw error;
		}
	}

	static findByEmail(email)
	{
		const stmt = db.prepare(`
			SELECT * FROM users WHERE email = ?
		`);

		// .get() retourne 1 résultat (ou undefined)
		return stmt.get(email);
	}

	static findById(id)
	{
		const stmt = db.prepare(`
			SELECT id, username, email, created_at, last_login, twofa_enabled, avatar_updated_at, avatar_mime, avatar_remote_url
			FROM users
			WHERE id = ?
		`);

		return stmt.get(id);
	}

	static findByUsername(username)
	{
		const stmt = db.prepare(`
			SELECT * FROM users WHERE username = ?
		`);

		return stmt.get(username);
	}

	static getPublicProfileByUsername(username)
	{
		const stmt = db.prepare(`
			SELECT
				id,
				username,
				email,
				created_at,
				last_login,
				avatar_updated_at,
				avatar_remote_url
			FROM users
			WHERE username = ?
		`);

		return stmt.get(username);
	}

	static async verifyPassword(plainPassword, passwordHash)
	{
		return await bcrypt.compare(plainPassword, passwordHash);
	}

	static generateUniqueUsername(base) {
		const fallback = "player";
		const sanitizedBase = typeof base === "string" ? base.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase() : "";
		const trimmedBase = sanitizedBase.length >= 3 ? sanitizedBase.slice(0, 30) : "";
		const baseName = trimmedBase.length > 0 ? trimmedBase : fallback;
		let candidate = baseName;
		let suffix = 0;
		while (this.findByUsername(candidate)) {
			suffix += 1;
			candidate = `${baseName}${suffix}`;
		}
		return candidate;
	}
	static updateLastLogin(userId)
	{
		const stmt = db.prepare(`
			UPDATE users
			SET last_login = CURRENT_TIMESTAMP
			WHERE id = ?
		`);

		stmt.run(userId);
	}

	static findAll()
	{
		const stmt = db.prepare(`
			SELECT id, username, email, created_at, avatar_updated_at, avatar_remote_url
			FROM users
			ORDER BY created_at DESC
		`);

		// .all() retourne un tableau de résultats
		return stmt.all();
	}

	static findByIdWithSecret(id)
	{
		const stmt = db.prepare(`
			SELECT *
			FROM users
			WHERE id = ?
		`);

		return stmt.get(id);
	}

	static setTwoFactorSecret(userId, encryptedSecret)
	{
		const stmt = db.prepare(`
			UPDATE users
			SET twofa_secret = ?, twofa_enabled = 0, twofa_recovery_codes = NULL
			WHERE id = ?
		`);

		stmt.run(encryptedSecret, userId);
	}

	static enableTwoFactor(userId, hashedCodesJson)
	{
		const stmt = db.prepare(`
			UPDATE users
			SET twofa_enabled = 1, twofa_recovery_codes = ?
			WHERE id = ?
		`);

		stmt.run(hashedCodesJson, userId);
	}

	static disableTwoFactor(userId)
	{
		const stmt = db.prepare(`
			UPDATE users
			SET twofa_enabled = 0,
				twofa_secret = NULL,
				twofa_recovery_codes = NULL
			WHERE id = ?
		`);

		stmt.run(userId);
	}

	static updateRecoveryCodes(userId, hashedCodesJson)
	{
		const stmt = db.prepare(`
			UPDATE users
			SET twofa_recovery_codes = ?
			WHERE id = ?
		`);

		stmt.run(hashedCodesJson, userId);
	}

	static updateProfile(userId, fields)
	{
		const updates = [];
		const params = [];

		if (typeof fields.username === 'string') {
			updates.push('username = ?');
			params.push(fields.username);
		}

		if (typeof fields.email === 'string') {
			updates.push('email = ?');
			params.push(fields.email);
		}

		if (fields.avatar && Buffer.isBuffer(fields.avatar.buffer)) {
			updates.push('avatar_blob = ?');
			params.push(fields.avatar.buffer);
			updates.push('avatar_mime = ?');
			params.push(fields.avatar.mime);
			updates.push('avatar_updated_at = CURRENT_TIMESTAMP');
			updates.push('avatar_remote_url = NULL');
		}

		if (Object.prototype.hasOwnProperty.call(fields, 'avatarRemoteUrl')) {
			const sanitizedRemote = fields.avatarRemoteUrl === null
				? null
				: sanitizeRemoteAvatarUrl(fields.avatarRemoteUrl);
			updates.push('avatar_remote_url = ?');
			params.push(sanitizedRemote);
		}

		if (updates.length === 0)
			return this.findById(userId);

		const stmt = db.prepare(`
			UPDATE users
			SET ${updates.join(', ')}
			WHERE id = ?
		`);

		stmt.run(...params, userId);
		return this.findById(userId);
	}

	static getAvatar(userId)
	{
		const stmt = db.prepare(`
			SELECT avatar_blob, avatar_mime
			FROM users
			WHERE id = ?
		`);

		return stmt.get(userId);
	}
};

module.exports = User;
