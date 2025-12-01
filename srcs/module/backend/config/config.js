// srcs/module/backend/config/config.js

/*
	Feed secrets from Vault, not from .env anymore
*/
let runtimeConfig = null;

function buildConfig(secrets) {
	runtimeConfig = {
		// Server
		server: {
			port: process.env.PORT || 3000,
			host: process.env.HOST || "0.0.0.0",
		},

		// JWT
		jwt: {
			secret: secrets.jwtSecret,
			expiresIn: process.env.JWT_EXPIRES_IN || "1h",
		},

		// WebSocket
		websocket: {
			pingInterval: 30000,
			maxReconnectAttempts: 5,
		},

		// 2FA TOTP
		totp: {
			issuer: process.env.TOTP_ISSUER || "Transcendence",
			encryptionKey: secrets.totpEncryptionKey,
			pendingTokenExpiresIn:
				process.env.TOTP_PENDING_TOKEN_EXPIRES_IN || "5minutes",
			recoveryCodes: {
				count: Number.parseInt(
					process.env.TOTP_RECOVERY_CODE_COUNT || "8",
					10
				),
				length: Number.parseInt(
					process.env.TOTP_RECOVERY_CODE_LENGTH || "10",
					10
				),
			},
		},

		// OAuth
		oauth: {
			redirectBaseUrl:
				process.env.OAUTH_REDIRECT_BASE_URL ??
				`https://127.0.0.1:${process.env.PORT ?? 8443}`,
			stateTtlSeconds: Number.parseInt(
				process.env.OAUTH_STATE_TTL ?? "300",
				10
			),
			providers: {
				google: {
					clientId: secrets.oauth.google.clientId,
					clientSecret: secrets.oauth.google.clientSecret,
					redirectUri:
						secrets.oauth.google.redirectUri ||
						process.env.OAUTH_GOOGLE_REDIRECT_URI ||
						"https://127.0.0.1:8443/oauth/google/callback",
				},
				github: {
					clientId:
						secrets.oauth.github.clientId ||
						process.env.OAUTH_GITHUB_CLIENT_ID ||
						process.env.OAUTH_GIT_CLIENT_ID,
					clientSecret:
						secrets.oauth.github.clientSecret ||
						process.env.OAUTH_GITHUB_CLIENT_SECRET ||
						process.env.OAUTH_GIT_CLIENT_SECRET,
					redirectUri:
						secrets.oauth.github.redirectUri ||
						process.env.OAUTH_GITHUB_REDIRECT_URI ||
						process.env.OAUTH_GIT_REDIRECT_URI ||
						"https://127.0.0.1:8443/oauth/github/callback",
				},
				"42paris": {
					clientId: secrets.oauth["42paris"].clientId,
					clientSecret: secrets.oauth["42paris"].clientSecret,
					redirectUri:
						secrets.oauth["42paris"].redirectUri ||
						process.env.OAUTH_42PARIS_REDIRECT_URI ||
						"https://127.0.0.1:8443/oauth/42paris/callback",
				},
				microsoft: {
					clientId: secrets.oauth.microsoft.clientId,
					clientSecret: secrets.oauth.microsoft.clientSecret,
					tenantId: secrets.oauth.microsoft.tenantId,
					redirectUri:
						secrets.oauth.microsoft.redirectUri ||
						process.env.OAUTH_MICROSOFT_REDIRECT_URI ||
						"https://127.0.0.1:8443/oauth/microsoft/callback",
				},
			},
		},

		// Game
		game: {
			fps: 60,
			maxPlayers: 2,
		},
	};

	return runtimeConfig;
}

function getConfig() {
	if (!runtimeConfig) {
		throw new Error("Configuration has not been initialized. Call buildConfig() first.");
	}
	return runtimeConfig;
}

module.exports = {
	buildConfig,
	getConfig,
};

// OLD IMPLEMENTATIONS
/*
module.exports = {
	// Serveur
	server: {
		port: process.env.PORT || 3000,
		host: process.env.HOST || '0.0.0.0'
	},

	// JWT
	jwt: {
		secret: process.env.JWT_SECRET,
		expiresIn: process.env.JWT_EXPIRES_IN || '1h'
	},

	// WebSocket
	websocket: {
		pingInterval: 30000, // 30 secondes
		maxReconnectAttempts: 5
	},

	// 2FA TOTP configuration
	totp: {
		issuer: process.env.TOTP_ISSUER,
		encryptionKey: process.env.TOTP_ENCRYPTION_KEY,
		pendingTokenExpiresIn: process.env.TOTP_PENDING_TOKEN_EXPIRES_IN || '5minutes',
		recoveryCodes: {
			count: Number.parseInt(process.env.TOTP_RECOVERY_CODE_COUNT || '8', 10),
			length: Number.parseInt(process.env.TOTP_RECOVERY_CODE_LENGTH || '10', 10)
		}
	},

	// OAUTH 2.0
	oauth: {
		redirectBaseUrl: process.env.OAUTH_REDIRECT_BASE_URL ?? `https://127.0.0.1:${process.env.PORT ?? 8443}`,
		stateTtlSeconds: Number.parseInt(process.env.OAUTH_STATE_TTL ?? '300', 10),
		providers: {
			google: {
				clientId: process.env.OAUTH_GOOGLE_CLIENT_ID,
				clientSecret: process.env.OAUTH_GOOGLE_CLIENT_SECRET,
				redirectUri: process.env.OAUTH_GOOGLE_REDIRECT_URI ?? "https://127.0.0.1:8443/oauth/google/callback"
			},
			github: {
				clientId: process.env.OAUTH_GITHUB_CLIENT_ID ?? process.env.OAUTH_GIT_CLIENT_ID,
				clientSecret: process.env.OAUTH_GITHUB_CLIENT_SECRET ?? process.env.OAUTH_GIT_CLIENT_SECRET,
				redirectUri: process.env.OAUTH_GITHUB_REDIRECT_URI ?? process.env.OAUTH_GIT_REDIRECT_URI ?? "https://127.0.0.1:8443/oauth/github/callback"
			},
			'42paris': {
				clientId: process.env.OAUTH_42PARIS_CLIENT_ID,
				clientSecret: process.env.OAUTH_42PARIS_CLIENT_SECRET,
				redirectUri: process.env.OAUTH_42PARIS_REDIRECT_URI ?? "https://127.0.0.1:8443/oauth/42paris/callback"
			}
		}
	},
	// Jeu
	game: {
		fps: 60,
		maxPlayers: 2
	}
};*/
