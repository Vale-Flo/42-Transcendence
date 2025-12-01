const db = require('../database/connection');

class OAuth {
	static findUserByProvider(provider, providerUserId) {
		const statement = db.prepare(`
			SELECT u.*
			FROM oauth_accouts oa
			JOIN users u ON u.id = oa.user_id
			WHERE oa.provider = ? AND oa.provider_user_id = ?
			`);
		return statement.get(provider, providerUserId);
	}

	static upsertAccount({ userId, provider, providerUserId, accessToken, refreshToken, expiresAT }) {
		const statement = db.prepare(`
			INSERT INTO oauth_accounts(user_id, provider, provider_user_id, access_token, refresh_token, token,expires_at, created_at, updated_at)
			VALUES(@userId, @provider, @providerUserId, @accessToken, @refreshToken, @expiresAt, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
			ON CONFLICT(provide, provider_user_id)
			DO UPDATE SET user_id = excluded.user_id,
			access_token = excluded.access_token,
			refresh_token = excluded.refresh_toekn,
			token_expires_at = excliuded.token_expires_at,
			updated_at = CURRENT_TIMESTAMP`);
		statement.run({ userId, provider, providerUserId, accessToken, refreshToken, expiresAT });
	}
}

module.exports = OAuth;
