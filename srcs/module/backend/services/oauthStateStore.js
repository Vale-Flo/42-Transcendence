const crypto = require('crypto');
const { getConfig } = require('../config/config');

class OAuthStateStore {
	constructor() {
		this.states = new Map();
	}

	create(provider, redirect, options = {}) {
		this.cleanup();
		const state = crypto.randomBytes(32).toString('hex');
		const ttlMs = getConfig().oauth.stateTtlSeconds * 1000;
		const expiresAt = Date.now() + ttlMs;

		this.states.set(state, {
			provider,
			redirect: this.normalizeRedirect(redirect),
			callbackBaseUrl: this.normalizeCallbackBase(options.callbackBaseUrl),
			pkce: this.normalizePkce(options.pkce),
			expiresAt
		});

		return state;
	}

	consume(state) {
		if (!state)
			return null;

		const entry = this.states.get(state);
		this.states.delete(state);

		if (!entry)
			return null;

		if (entry.expiresAt < Date.now())
			return null;

		return entry;
	}

	normalizeCallbackBase(raw) {
		if (typeof raw !== 'string' || raw.length === 0)
			return null;

		try {
			const parsed = new URL(raw);
			if (parsed.protocol !== 'https:')
				return null;
			return parsed.origin;
		}
		catch {
			return null;
		}
	}

	normalizeRedirect(target) {
		if (typeof target !== 'string' || target.length === 0)
			return '/';

		try {
			const url = new URL(target, 'https://127.0.0.1');
			if (url.origin !== 'https://127.0.0.1')
				return '/';

			const path = url.pathname.startsWith('/') ? url.pathname : `/${url.pathname}`;
			const search = url.search ?? '';

			return `${path}${search}`;
		}
		catch (error) {
			return '/';
		}
	}

	normalizePkce(pkce) {
		if (!pkce || typeof pkce !== 'object')
			return null;

		const codeVerifier = typeof pkce.codeVerifier === 'string' && pkce.codeVerifier.length > 0
			? pkce.codeVerifier
			: null;
		if (!codeVerifier)
			return null;

		const normalized = { codeVerifier };

		if (typeof pkce.codeChallenge === 'string' && pkce.codeChallenge.length > 0)
			normalized.codeChallenge = pkce.codeChallenge;
		if (typeof pkce.codeChallengeMethod === 'string' && pkce.codeChallengeMethod.length > 0)
			normalized.codeChallengeMethod = pkce.codeChallengeMethod;

		return normalized;
	}

	cleanup() {
		const now = Date.now();
		for (const [key, value] of this.states.entries()) {
			if (value.expiresAt < now)
				this.states.delete(key);
		}
	}
}

module.exports = new OAuthStateStore();
