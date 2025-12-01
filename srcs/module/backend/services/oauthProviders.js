const crypto = require('crypto');
const { getConfig } = require('../config/config');

const SUPPORTED_PROVIDERS = ['42paris', 'github', 'google'];

function base64UrlEncode(buffer) {
	return buffer.toString('base64')
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/g, '');
}

function base64UrlDecode(value) {
	if (typeof value !== 'string' || value.length === 0)
		return null;
	const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
	const paddingNeeded = (4 - (normalized.length % 4)) % 4;
	const padded = normalized + '='.repeat(paddingNeeded);
	try {
		return Buffer.from(padded, 'base64');
	}
	catch {
		return null;
	}
}

function decodeJwtPayload(token) {
	if (typeof token !== 'string')
		return null;
	const segments = token.split('.');
	if (segments.length < 2)
		return null;
	const payloadSegment = segments[1];
	const decoded = base64UrlDecode(payloadSegment);
	if (!decoded)
		return null;
	try {
		return JSON.parse(decoded.toString('utf8'));
	}
	catch {
		return null;
	}
}
/*
function generateCodeVerifier(minLength = 43, maxLength = 128) {
	if (minLength < 43 || maxLength > 128 || minLength > maxLength)
		throw new Error('Invalid PKCE verifier length bounds');

	let verifier = '';
	while (verifier.length < minLength)
		verifier += base64UrlEncode(crypto.randomBytes(32));

	if (verifier.length > maxLength)
		verifier = verifier.slice(0, maxLength);

	return verifier;
}

function createPkceChallenge(method = 'S256') {
	if (method !== 'S256')
		throw new Error(`Unsupported PKCE code challenge method '${method}'`);

	//const codeVerifier = generateCodeVerifier();
	const hash = crypto.createHash('sha256').update(codeVerifier).digest();
	const codeChallenge = base64UrlEncode(hash);

	return {
		codeVerifier,
		codeChallenge,
		codeChallengeMethod: 'S256'
	};
}*/

function buildCallbackUrl(provider, baseOverride) {
	const { oauth } = getConfig();
	const baseCandidate = typeof baseOverride === 'string' && baseOverride.length > 0
		? baseOverride
		: oauth.redirectBaseUrl;
	if (!baseCandidate)
		throw new Error('OAuth redirect base URL is not configured');
	let baseUrl;
	try {
		baseUrl = new URL(baseCandidate);
	}
	catch (error) {
		throw new Error(`Invalid OAuth redirect base URL '${baseCandidate}': ${error instanceof Error ? error.message : String(error)}`);
	}
	const callbackPath = `/oauth/${provider}/callback`;
	const callback = new URL(callbackPath, baseUrl);
	return callback.toString();
}

function getCredentials(provider) {
	return getConfig().oauth.providers?.[provider] || {};
}

function isProviderConfigured(provider) {
	const credentials = getCredentials(provider);
	return Boolean(credentials.clientId && credentials.clientSecret);
}

async function fetchJson(url, options) {
	const response = await fetch(url, options);
	if (!response.ok) {
		const body = await response.text();
		throw new Error(`Failed to fetch ${url}: ${response.status} ${body}`);
	}
	return response.json();
}

function resolveCallbackUrl(provider, options, credentials) {
	const explicitUri = credentials?.redirectUri;
	if (explicitUri) {
		try {
			const parsed = new URL(explicitUri);
			if (parsed.protocol !== 'https:')
				throw new Error(`Invalid OAuth redirect URI, It must use https '${explicitUri}'`);
			return parsed.toString();
		}
		catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			throw new Error(`Invalid OAuth redirect URI '${explicitUri}': ${reason}`);
		}
	}
	return buildCallbackUrl(provider, options?.redirectBaseUrl);
}

function providerFactory(provider, options = {}) {
	const credentials = getCredentials(provider);
	if (!credentials.clientId || !credentials.clientSecret)
		return null;

	const callbackUrl = resolveCallbackUrl(provider, options, credentials);
	const tokenAuth = credentials.tokenAuth || 'body';
	const forceReauth = Boolean(options.forceReauth);

	switch (provider) {
		case 'google':
			{
				const authorizeParams = {
					access_type: 'offline',
					include_granted_scopes: 'false',
					prompt: forceReauth ? 'select_account consent' : 'select_account'
				};
				if (forceReauth)
					authorizeParams.max_age = '0';

			return {
				name: 'google',
				authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
				tokenUrl: 'https://oauth2.googleapis.com/token',
				scope: 'openid email profile',
				clientId: credentials.clientId,
				clientSecret: credentials.clientSecret,
				callbackUrl,
				tokenAuth,
				authorizeParams,
				async getProfile(tokens) {
					const data = await fetchJson('https://www.googleapis.com/oauth2/v3/userinfo', {
						headers: {
							Authorization: `Bearer ${tokens.accessToken}`
						}
					});

					return {
						provider: 'google',
						providerId: data.sub,
						email: data.email ?? null,
						username: data.preferred_username || (data.email ? data.email.split('@')[0] : data.name),
						displayName: data.name || data.email || data.sub,
						avatarUrl: data.picture || null
					};
				}
			};
			}
		case 'github':
			{
				const authorizeParams = {
					allow_signup: 'true'
				};

				if (forceReauth)
					authorizeParams.prompt = 'consent';

			return {
				name: 'github',
				authorizeUrl: 'https://github.com/login/oauth/authorize',
				tokenUrl: 'https://github.com/login/oauth/access_token',
				scope: 'read:user user:email',
				clientId: credentials.clientId,
				clientSecret: credentials.clientSecret,
				callbackUrl,
				tokenAuth,
				authorizeParams,
				async getProfile(tokens) {
					const headers = {
						Authorization: `Bearer ${tokens.accessToken}`,
						Accept: 'application/vnd.github+json',
						'User-Agent': '42-transcendence-app'
					};

					const user = await fetchJson('https://api.github.com/user', { headers });
					let email = user.email || null;

					if (!email) {
						try {
							const emails = await fetchJson('https://api.github.com/user/emails', { headers });
							if (Array.isArray(emails)) {
								const primary = emails.find(entry => entry.primary && entry.verified)
									|| emails.find(entry => entry.verified);
								if (primary)
									email = primary.email;
							}
						}
						catch (error) {
							// optional email fetch failure shouldn't abort authentication
							console.warn('Unable to fetch GitHub emails:', error);
						}
					}

					return {
						provider: 'github',
						providerId: String(user.id),
						email,
						username: user.login,
						displayName: user.name || user.login,
						avatarUrl: user.avatar_url || null
					};
				}
			};
			}
		case '42paris':
			{
				const authorizeParams = {};
				if (forceReauth) {
					authorizeParams.prompt = 'login';
					authorizeParams.max_age = '0';
				}

			return {
				name: '42paris',
				authorizeUrl: 'https://api.intra.42.fr/oauth/authorize',
				tokenUrl: 'https://api.intra.42.fr/oauth/token',
				scope: 'public',
				clientId: credentials.clientId,
				clientSecret: credentials.clientSecret,
				callbackUrl,
				tokenAuth: 'basic',
				authorizeParams,
				async getProfile(tokens) {
					const data = await fetchJson('https://api.intra.42.fr/v2/me', {
						headers: {
							Authorization: `Bearer ${tokens.accessToken}`
						}
					});

					return {
						provider: '42paris',
						providerId: String(data.id || data.login),
						email: data.email || null,
						username: data.login || data.usual_full_name,
						displayName: data.usual_full_name || data.login || String(data.id),
						avatarUrl: data.image?.link || null
					};
				}
			};
			}
		default:
			return null;
	}
}

function getProvider(provider) {
	return providerFactory(provider);
}

function buildAuthorizationUrl(provider, state, options = {}) {
	const definition = providerFactory(provider, options);
	if (!definition)
		throw new Error(`OAuth provider ${provider} is not configured`);

	const params = new URLSearchParams({
		response_type: 'code',
		client_id: definition.clientId,
		redirect_uri: definition.callbackUrl,
		scope: definition.scope,
		state
	});

	if (options.pkce?.codeChallenge) {
		params.set('code_challenge', options.pkce.codeChallenge);
		params.set('code_challenge_method', options.pkce.codeChallengeMethod || 'S256');
	}

	if (definition.authorizeParams) {
		for (const [key, value] of Object.entries(definition.authorizeParams)) {
			if (value !== undefined && value !== null)
				params.set(key, value);
		}
	}

	const authorizeUrl = `${definition.authorizeUrl}?${params.toString()}`;
	if (process.env.NODE_ENV !== 'production')
		console.debug(`OAuth authorization URL for ${provider}:`, authorizeUrl);

	return authorizeUrl;
}

async function exchangeCodeForToken(provider, code, options = {}) {
	const definition = providerFactory(provider, options);
	if (!definition)
		throw new Error(`OAuth provider ${provider} is not configured`);

	const body = new URLSearchParams({
		client_id: definition.clientId,
		client_secret: definition.clientSecret,
		code,
		redirect_uri: definition.callbackUrl,
		grant_type: 'authorization_code'
	});

	if (options.pkce?.codeVerifier)
		body.set('code_verifier', options.pkce.codeVerifier);

	const response = await fetch(definition.tokenUrl, {
		method: 'POST',
		headers: (() => {
			const headers = {
				'Content-Type': 'application/x-www-form-urlencoded',
				Accept: 'application/json'
			};
			if (definition.tokenAuth === 'basic') {
				const credentials = Buffer.from(`${definition.clientId}:${definition.clientSecret}`, 'utf8').toString('base64');
				headers.Authorization = `Basic ${credentials}`;
			}
			return headers;
		})(),
		body: body.toString()
	});

	const data = await response.json();

	if (!response.ok || data.error) {
		const description = data.error_description || data.error || 'Unknown error';
		throw new Error(`Token exchange failed: ${description}`);
	}

	if (!data.access_token)
		throw new Error('Token exchange did not return an access token');

	const expiresIn = typeof data.expires_in === 'number'
		? data.expires_in
		: Number.parseInt(data.expires_in || '0', 10);

	const token = {
		provider,
		accessToken: data.access_token,
		refreshToken: data.refresh_token || null,
		scope: data.scope || definition.scope,
		tokenType: data.token_type || 'Bearer',
		idToken: data.id_token || null,
		expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : null
	};

	if (token.expiresIn)
		token.expiresAt = new Date(Date.now() + (token.expiresIn * 1000)).toISOString();
	else
		token.expiresAt = null;

	return token;
}

async function fetchUserProfile(provider, tokens, options = {}) {
	const definition = providerFactory(provider, options);
	if (!definition)
		throw new Error(`OAuth provider ${provider} is not configured`);

	if (typeof definition.getProfile !== 'function')
		throw new Error(`OAuth provider ${provider} does not implement profile fetching`);

	return definition.getProfile(tokens);
}

function listProviders() {
	return SUPPORTED_PROVIDERS.map(name => ({
		name,
		configured: isProviderConfigured(name)
	}));
}

module.exports = {
	SUPPORTED_PROVIDERS,
	getProvider,
	isProviderConfigured,
	buildAuthorizationUrl,
	/*createPkceChallenge,*/
	exchangeCodeForToken,
	fetchUserProfile,
	listProviders
};
