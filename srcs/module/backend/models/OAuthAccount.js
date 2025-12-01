const db = require('../database/connection');

class OAuthAccount {
	static findUserByProvider(provider, providerUserId) {
		const stmt = db.prepare(`
                        SELECT u.*
                        FROM oauth_accounts oa
                        JOIN users u ON u.id = oa.user_id
                        WHERE oa.provider = ? AND oa.provider_user_id = ?
                `);

		return stmt.get(provider, providerUserId);
	}

	static findByUserId(userId) {
		const stmt = db.prepare(`
			SELECT *
			FROM oauth_accounts
			WHERE user_id = ?
		`);

		return stmt.get(userId);
	}

	static upsertAccount({ userId, provider, providerUserId, accessToken, refreshToken, expiresAt }) {
		const stmt = db.prepare(`
                        INSERT INTO oauth_accounts (user_id, provider, provider_user_id, access_token, refresh_token, token_expires_at, created_at, updated_at)
                        VALUES (@userId, @provider, @providerUserId, @accessToken, @refreshToken, @expiresAt, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                        ON CONFLICT(provider, provider_user_id)
                        DO UPDATE SET
                                user_id = excluded.user_id,
                                access_token = excluded.access_token,
                                refresh_token = excluded.refresh_token,
                                token_expires_at = excluded.token_expires_at,
                                updated_at = CURRENT_TIMESTAMP
                `);

		stmt.run({ userId, provider, providerUserId, accessToken, refreshToken, expiresAt });
	}
}

module.exports = OAuthAccount;
