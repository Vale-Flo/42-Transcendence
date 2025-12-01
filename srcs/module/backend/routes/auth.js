const User = require('../models/User');
const OAuthAccount = require('../models/OAuthAccount');
const Friendship = require('../models/Friendship');
const Match = require('../models/Match');
const { collectUploadedAvatar, getDefaultAvatar, resolveAvatarUrlForResponse } = require('../services/avatarService');
const {
	generateToken,
	generatePendingToken,
	verifyToken,
	verifyPendingToken
} = require('../middleware/auth');
const twoFactorService = require('../services/twoFactorService');
const oauthProviders = require('../services/oauthProviders');
const oauthStateStore = require('../services/oauthStateStore');
const { findOrCreateUser: findOrCreateOAuthUser } = require('../services/oauthUserService');
const tournaments = new Map();

class OAuthFlowError extends Error {
	constructor(message, options = {}) {
		super(message);
		this.name = 'OAuthFlowError';
		this.statusCode = options.statusCode ?? 400;
		this.redirectPath = options.redirectPath ?? '/';
	}
}

function makeErrorPayload(key, extra = {}) {
	return { error: key, ...extra };
}

function replyWithError(reply, statusCode, key, extra = {}) {
	return reply.code(statusCode).send(makeErrorPayload(key, extra));
}

function makeMessagePayload(key, extra = {}) {
	return { message: key, ...extra };
}

function resolveRequestBaseUrl(request) {
	const firstHeaderValue = (value) => {
		if (typeof value !== 'string' || value.length === 0)
			return null;
		return value.split(',')[0].trim();
	};

	const forwardedProto = firstHeaderValue(request.headers['x-forwarded-proto']);
	const forwardedHost = firstHeaderValue(request.headers['x-forwarded-host']);
	const hostHeader = firstHeaderValue(request.headers.host);
	const protocol = forwardedProto || request.protocol || 'http';
	let host = forwardedHost || hostHeader;

	if (!host) {
		const hostname = typeof request.hostname === 'string' && request.hostname.length > 0 ? request.hostname : null;
		if (!hostname)
			return null;
		host = hostname;
	}

	if (!protocol)
		return null;

	return `${protocol}://${host}`;
}

function normalizeInput(value) {
	if (typeof value === 'string')
		return value.trim();
	if (Array.isArray(value) && value.length > 0)
		return normalizeInput(value[0]);
	return '';
}

async function parseUserPayload(request, options = {}) {
	const acceptAvatar = Boolean(options.acceptAvatar);
	if (typeof request.isMultipart === 'function' && request.isMultipart() && typeof request.parts === 'function') {
		const fields = {};
		let avatarPart = null;
		for await (const part of request.parts()) {
			if (part.type === 'file') {
				if (acceptAvatar && part.fieldname === 'avatar' && !avatarPart)
					avatarPart = part;
				else
					part.file.resume();
			} else if (part.type === 'field') {
				fields[part.fieldname] = part.value;
			}
		}
		return { fields, avatarPart };
	}
	return { fields: request.body ?? {}, avatarPart: null };
}

function buildUserPayload(user, overrides = {}) {
	if (!user)
		return null;
	return {
		id: user.id,
		username: user.username,
		email: user.email,
		createdAt: user.created_at,
		lastLogin: user.last_login,
		avatarUrl: resolveAvatarUrlForResponse(user),
		...overrides
	};
}

async function completeOAuthAuthentication(provider, code, consumedState) {
	const redirectPath = consumedState?.redirect ?? "/";
	const callbackBaseUrl = consumedState?.callbackBaseUrl;
	const pkce = consumedState?.pkce ?? null;

	if (!oauthProviders.SUPPORTED_PROVIDERS.includes(provider))
		throw new OAuthFlowError("auth.error.oauth.unsupportedProvider", { redirectPath });
	if (!code)
		throw new OAuthFlowError("auth.error.oauth.missingCode", { redirectPath });

	try {
		const tokens = await oauthProviders.exchangeCodeForToken(provider, code, { redirectBaseUrl: callbackBaseUrl, pkce });
		const profile = await oauthProviders.fetchUserProfile(provider, tokens, { redirectBaseUrl: callbackBaseUrl });
		const user = await findOrCreateOAuthUser(provider, profile, tokens);
		const safeUser = User.findById(user.id) ?? user;
		if (isOAuthUser(safeUser.id) && safeUser.twofa_enabled) {
			User.disableTwoFactor(safeUser.id);
			safeUser.twofa_enabled = 0;
		}
		User.updateLastLogin(safeUser.id);
		const token = generateToken(safeUser, { mfa: ["oauth", `oauth:${provider}`] });
		return { token, redirectPath };
	} catch (error) {
		console.error("OAuth callback error: ", error);
		if (error instanceof OAuthFlowError)
			throw error;
		const message = error instanceof Error && typeof error.message === "string" && error.message.startsWith("auth.")
			? error.message
			: "auth.error.oauth.callbackFailed";
		throw new OAuthFlowError(message, { statusCode: error?.statusCode ?? 500, redirectPath });
	}
}

function isOAuthUser(userId) {
	if (userId === undefined || userId === null)
		return false;
	return Boolean(OAuthAccount.findByUserId(userId));
}

async function handleRegister(request, reply) {
	try {
		const { fields, avatarPart } = await parseUserPayload(request, { acceptAvatar: true });
		const username = normalizeInput(fields.username);
		const email = normalizeInput(fields.email);
		const password = typeof fields.password === 'string' ? fields.password : '';

		if (!username || !email || !password) {
			return replyWithError(reply, 400, 'auth.error.registration.missingFields');
		}

		if (username.length < 3) {
			return replyWithError(reply, 400, 'auth.error.usernameInvalid');
		}

		if (password.length < 6) {
			return replyWithError(reply, 400, 'auth.error.passwordLength');
		}

		let avatarData = null;
		if (avatarPart) {
			try {
				avatarData = await collectUploadedAvatar(avatarPart);
			} catch (error) {
				const errorKey = error instanceof Error && typeof error.message === "string" ? error.message : 'profile.error.avatarInvalid';
				return replyWithError(reply, 400, errorKey);
			}
		}

		try {
			const user = await User.create(username, email, password, { avatar: avatarData ?? undefined });
			const token = generateToken(user, { mfa: ['pwd'] });
			return {
				...makeMessagePayload('auth.success.registered'),
				user: buildUserPayload(user, {
					twoFactorEnabled: false,
					authProvider: 'local'
				}),
				token
			};
		} catch (error) {
			throw error;
		}

	} catch (error) {
		console.error('Erreur inscription:', error);
		const errorKey = error instanceof Error && typeof error.message === "string" && error.message.startsWith("auth.")
			? error.message
			: 'auth.error.server';
		return replyWithError(reply, 400, errorKey);
	}
}

function buildOAuthCallbackRedirect(params) {
	const query = new URLSearchParams();
	if (params.token)
		query.set("token", params.token);
	if (params.redirect)
		query.set("redirect", params.redirect);
	if (params.error)
		query.set("error", params.error);
	if (params.details)
		query.set("details", params.details);
	const search = query.toString();
	return search.length > 0 ? `/oauth/callback?${search}` : "/oauth/callback";
}

async function handleOAuthProviders(request, reply) {
	return { providers: oauthProviders.listProviders() }
}

async function handleOAuthStart(request, reply) {
	try {
		const provider = request.params.provider;
		if (!oauthProviders.SUPPORTED_PROVIDERS.includes(provider))
			return replyWithError(reply, 404, "auth.error.oauth.unknownProvider");
		if (!oauthProviders.isProviderConfigured(provider))
			return replyWithError(reply, 503, "auth.error.oauth.providerUnavailable");
		const definition = oauthProviders.getProvider(provider);
		if (!definition)
			return replyWithError(reply, 503, "auth.error.oauth.providerUnavailable");
		const redirectParam = typeof request.query?.redirect === "string" ? request.query.redirect : undefined;
		const callbackBaseUrl = resolveRequestBaseUrl(request);
		let pkce = null;
		if (definition.pkce?.required) {
			try {
				const method = definition.pkce.method || 'S256';
				pkce = oauthProviders.createPkceChallenge(method);
			} catch (error) {
				console.error("Unable to generate PKCE code verifier:", error);
				return replyWithError(reply, 500, "auth.error.oauth.initializationFailed");
			}
		}
		const state = oauthStateStore.create(provider, redirectParam, { callbackBaseUrl, pkce });
		const authorizationUrl = oauthProviders.buildAuthorizationUrl(provider, state, {
			redirectBaseUrl: callbackBaseUrl,
			pkce,
			forceReauth: true
		});
		return reply.redirect(authorizationUrl);
	} catch (error) {
		console.error("OAuth failed to initialize: ", error);
		return replyWithError(reply, 500, "auth.error.oauth.initializationFailed");
	}
}

async function handleOAuthCallback(request, reply) {
	const provider = request.params.provider;
	const query = request.query ?? {};
	const stateParam = typeof query.state === "string" ? query.state : undefined;
	const code = typeof query.code === "string" ? query.code : undefined;
	const consumedState = stateParam ? oauthStateStore.consume(stateParam) : null;
	const redirectPath = consumedState?.redirect ?? "/";
	if (!oauthProviders.SUPPORTED_PROVIDERS.includes(provider)) {
		const redirectUrl = buildOAuthCallbackRedirect({ error: "auth.error.oauth.unsupportedProvider", redirect: redirectPath });
		return reply.redirect(redirectUrl);
	}
	if (query.error) {
		console.warn("OAuth provider returned error", {
			provider,
			error: query.error,
			description: query.error_description,
			state: query.state
		});
		const description = typeof query.error_description === "string" && query.error_description.length > 0 ? query.error_description : String(query.error);
		const redirectUrl = buildOAuthCallbackRedirect({
			error: "auth.error.oauth.providerError",
			redirect: redirectPath,
			details: description
		});
		return reply.redirect(redirectUrl);
	}

	if (!consumedState || consumedState.provider !== provider) {
		const redirectUrl = buildOAuthCallbackRedirect({ error: "auth.error.oauth.stateInvalid", redirect: "/" });
		return reply.redirect(redirectUrl);
	}
	try {
		const { token, redirectPath: finalRedirect } = await completeOAuthAuthentication(provider, code, consumedState);
		const redirectUrl = buildOAuthCallbackRedirect({ token, redirect: finalRedirect });
		return reply.redirect(redirectUrl);
	} catch (error) {
		const message = error instanceof OAuthFlowError ? error.message : "auth.error.oauth.callbackFailed";
		const finalRedirect = error instanceof OAuthFlowError ? error.redirectPath : redirectPath;
		const redirectUrl = buildOAuthCallbackRedirect({ error: message, redirect: finalRedirect });
		return reply.redirect(redirectUrl);
	}
}

async function handleOAuthComplete(request, reply) {
	try {
		const { state, code } = request.body ?? {};

		if (typeof state !== "string" || state.length === 0)
			return replyWithError(reply, 400, "auth.error.oauth.stateMissing", { redirect: "/" });
		if (typeof code !== "string" || code.length === 0)
			return replyWithError(reply, 400, "auth.error.oauth.missingCode", { redirect: "/" });

		const consumedState = oauthStateStore.consume(state);
		const redirectPath = consumedState?.redirect ?? "/";
		const provider = consumedState?.provider;

		if (!provider)
			return replyWithError(reply, 400, "auth.error.oauth.stateInvalid", { redirect: redirectPath });

		try {
			const { token, redirectPath: finalRedirect } = await completeOAuthAuthentication(provider, code, consumedState);
			return reply.send({ token, redirect: finalRedirect, provider });
		} catch (error) {
			if (error instanceof OAuthFlowError)
				return replyWithError(reply, error.statusCode, error.message, { redirect: error.redirectPath, provider });
			throw error;
		}
	} catch (error) {
		console.error("OAuth complete error:", error);
		return replyWithError(reply, 500, "auth.error.oauth.callbackFailed", { redirect: "/" });
	}
}

async function handleLogin(request, reply) {
	try {
		const { email, password } = request.body;

		if (!email || !password) {
			return replyWithError(reply, 400, 'auth.error.login.missingCredentials');
		}

		const user = User.findByEmail(email);

		if (!user) {
			return replyWithError(reply, 401, 'auth.error.login.invalidCredentials');
		}

		const isValid = await User.verifyPassword(password, user.password_hash);

		if (!isValid) {
			return replyWithError(reply, 401, 'auth.error.login.invalidCredentials');
		}

		const oauthAccount = isOAuthUser(user.id);

		if (user.twofa_enabled) {
			if (oauthAccount) {
				User.disableTwoFactor(user.id);
				user.twofa_enabled = 0;
			} else {
				const pendingToken = generatePendingToken(user);
				return {
					...makeMessagePayload('auth.message.login.mfaRequired'),
					mfaRequired: true,
					pendingToken,
					user: {
						id: user.id,
						username: user.username,
						email: user.email,
						avatarUrl: resolveAvatarUrlForResponse(user),
						authProvider: oauthAccount ? 'oauth' : 'local'
					}
				};
			}
		}

		User.updateLastLogin(user.id);

		const token = generateToken(user, { mfa: ['pwd'] });

		return {
			...makeMessagePayload('auth.success.login'),
			user: buildUserPayload(user, {
				twoFactorEnabled: Boolean(user.twofa_enabled),
				authProvider: oauthAccount ? 'oauth' : 'local'
			}),
			token
		};

	} catch (error) {
		console.error('Connection error:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleGetProfile(request, reply) {
	try {
		// request.user contient les infos du token (ajouté par verifyToken)
		const user = User.findById(request.user.userId);

		if (!user) {
			return replyWithError(reply, 404, 'auth.error.userNotFound');
		}

		const twoFactorEnabled = Boolean(user.twofa_enabled);
		const oauthAccount = isOAuthUser(user.id);

		return {
			user: buildUserPayload(user, {
				twoFactorEnabled: twoFactorEnabled && !oauthAccount,
				authProvider: oauthAccount ? 'oauth' : 'local'
			})
		};

	} catch (error) {
		console.error('Erreur profil:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleUpdateProfile(request, reply) {
	try {
		const userId = request.user.userId;
		const currentUser = User.findById(userId);

		if (!currentUser)
			return replyWithError(reply, 404, 'auth.error.userNotFound');

		if (isOAuthUser(currentUser.id))
			return replyWithError(reply, 403, 'profile.error.oauthLocked');

		const { fields, avatarPart } = await parseUserPayload(request, { acceptAvatar: true });
		let username = normalizeInput(fields.username);
		let email = normalizeInput(fields.email);

		const updates = {};
		if (username && username !== currentUser.username)
			updates.username = username;
		if (email && email !== currentUser.email)
			updates.email = email;

		if (!updates.username && username === '')
			username = currentUser.username;
		if (!updates.email && email === '')
			email = currentUser.email;

		if (!updates.username && !updates.email && !avatarPart)
			return replyWithError(reply, 400, 'profile.error.noChanges');

		if (updates.username && updates.username.length < 3)
			return replyWithError(reply, 400, 'profile.error.usernameInvalid');

		if (updates.email && !updates.email.includes('@'))
			return replyWithError(reply, 400, 'profile.error.emailInvalid');

		if (updates.username) {
			const conflict = User.findByUsername(updates.username);
			if (conflict && conflict.id !== currentUser.id)
				return replyWithError(reply, 409, 'profile.error.usernameTaken');
		}

		if (updates.email) {
			const conflict = User.findByEmail(updates.email);
			if (conflict && conflict.id !== currentUser.id)
				return replyWithError(reply, 409, 'profile.error.emailTaken');
		}

		let newAvatar = null;
		if (avatarPart) {
			try {
				newAvatar = await collectUploadedAvatar(avatarPart);
				updates.avatar = newAvatar;
			} catch (error) {
				const errorKey = error instanceof Error && typeof error.message === "string" ? error.message : 'profile.error.avatarInvalid';
				return replyWithError(reply, 400, errorKey);
			}
		}

		try {
			const updatedUser = User.updateProfile(currentUser.id, updates);
			return {
				...makeMessagePayload('profile.modify.success'),
				user: buildUserPayload(updatedUser, {
					twoFactorEnabled: Boolean(updatedUser.twofa_enabled),
					authProvider: 'local'
				})
			};
		} catch (error) {
			const message = error instanceof Error && typeof error.message === "string" ? error.message : '';
			if (message.includes('users.username'))
				return replyWithError(reply, 409, 'profile.error.usernameTaken');
			if (message.includes('users.email'))
				return replyWithError(reply, 409, 'profile.error.emailTaken');
			throw error;
		}

	} catch (error) {
		console.error('Unable to update profile:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleGetUserProfileByUsername(request, reply) {
	try {
		const usernameParam = request.params?.username;
		const username = typeof usernameParam === "string" ? usernameParam.trim() : "";
		if (username.length === 0)
			return replyWithError(reply, 400, "auth.error.userNotFound");

		const publicProfile = User.getPublicProfileByUsername(username);
		if (!publicProfile)
			return replyWithError(reply, 404, "auth.error.userNotFound");

		const viewerId = request.user?.userId ?? null;
		const stats = Match.getStatsForUser(publicProfile.id);
		const friendsCount = Friendship.countFriends(publicProfile.id);
		const isSelf = viewerId === publicProfile.id;
		const relationship = viewerId ? Friendship.getRelationshipStatus(viewerId, publicProfile.id) : "none";

		return {
			user: {
				id: publicProfile.id,
				username: publicProfile.username,
				email: publicProfile.email,
				createdAt: publicProfile.created_at,
				lastLogin: publicProfile.last_login,
				avatarUrl: resolveAvatarUrlForResponse(publicProfile),
				friendsCount,
				stats,
				isSelf,
				relationship
			}
		};
	} catch (error) {
		console.error("User profile error:", error);
		return replyWithError(reply, 500, "auth.error.server");
	}
}

async function handleGetUsers(request, reply) {
	try {
		const users = User.findAll();
		return {
			users: users.map((user) => ({
				...user,
				avatarUrl: resolveAvatarUrlForResponse(user)
			}))
		};
	} catch (error) {
		console.error('User list error:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleGetAvatar(request, reply) {
	try {
		const idParam = request.params?.userId;
		const userId = Number.parseInt(idParam, 10);
		if (!Number.isInteger(userId))
			return reply.code(404).send();

		const avatarRecord = User.getAvatar(userId);
		const fallback = getDefaultAvatar();
		const buffer = avatarRecord?.avatar_blob ?? fallback.buffer;
		const mime = avatarRecord?.avatar_mime ?? fallback.mime;

		reply.header('Cache-Control', 'public, max-age=86400, immutable');
		reply.header('Content-Type', mime);
		return reply.send(buffer);
	} catch (error) {
		console.error('Erreur récupération avatar:', error);
		return reply.code(500).send();
	}
}

async function handleGetTwoFactorStatus(request, reply) {
	try {
		const user = User.findById(request.user.userId);

		if (!user) {
			return replyWithError(reply, 404, 'auth.error.userNotFound');
		}

		const oauthAccount = isOAuthUser(user.id);
		const enabled = Boolean(user.twofa_enabled) && !oauthAccount;

		return oauthAccount
			? { enabled: false, available: false }
			: { enabled, available: true };
	} catch (error) {
		console.error('Erreur statut 2FA:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleTwoFactorSetup(request, reply) {
	try {
		const user = User.findByIdWithSecret(request.user.userId);

		if (!user) {
			return replyWithError(reply, 404, 'auth.error.userNotFound');
		}

		if (isOAuthUser(user.id)) {
			return replyWithError(reply, 403, 'auth.error.2fa.oauthNotAllowed');
		}

		if (user.twofa_enabled) {
			return replyWithError(reply, 400, 'auth.error.2fa.alreadyEnabled');
		}

		const setupData = await twoFactorService.generateSetupData(user);
		const encryptedSecret = twoFactorService.encryptSecret(setupData.secret);
		User.setTwoFactorSecret(user.id, encryptedSecret);

		return {
			otpauthUrl: setupData.otpauthUrl,
			qrCodeDataUrl: setupData.qrCodeDataUrl,
			manualCode: setupData.secret
		};
	} catch (error) {
		console.error('Erreur génération setup 2FA:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleTwoFactorVerify(request, reply) {
	try {
		const { token } = request.body;

		if (!token) {
			return replyWithError(reply, 400, 'auth.error.2fa.tokenRequired');
		}

		const user = User.findByIdWithSecret(request.user.userId);

		if (!user) {
			return replyWithError(reply, 404, 'auth.error.userNotFound');
		}

		if (isOAuthUser(user.id)) {
			return replyWithError(reply, 403, 'auth.error.2fa.oauthNotAllowed');
		}

		if (!user.twofa_secret)
			return replyWithError(reply, 400, 'auth.error.2fa.noSecret');

		const secret = twoFactorService.decryptSecret(user.twofa_secret);

		if (!twoFactorService.verifyToken(String(token).trim(), secret)) {
			return replyWithError(reply, 401, 'auth.error.2fa.invalidToken');
		}

		const { plainCodes, hashedCodes } = await twoFactorService.generateRecoveryCodes();
		User.enableTwoFactor(user.id, JSON.stringify(hashedCodes));

		return {
			...makeMessagePayload('auth.success.2fa.enabled'),
			recoveryCodes: plainCodes
		};
	} catch (error) {
		console.error('Erreur activation 2FA:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleTwoFactorDisable(request, reply) {
	try {
		const { password, token, recoveryCode } = request.body;
		const user = User.findByIdWithSecret(request.user.userId);

		if (!user)
			return replyWithError(reply, 404, 'auth.error.userNotFound');

		if (isOAuthUser(user.id)) {
			return replyWithError(reply, 403, 'auth.error.2fa.oauthNotAllowed');
		}

		if (!user.twofa_enabled)
			return replyWithError(reply, 400, 'auth.error.2fa.notActive');

		if (!password)
			return replyWithError(reply, 400, 'auth.error.passwordRequired');

		const passwordOk = await User.verifyPassword(password, user.password_hash);

		if (!passwordOk)
			return replyWithError(reply, 401, 'auth.error.invalidPassword');

		let secondFactorValidated = false;

		if (token) {
			const secret = twoFactorService.decryptSecret(user.twofa_secret);
			secondFactorValidated = twoFactorService.verifyToken(String(token).trim(), secret);
		} else if (recoveryCode) {
			const hashedCodes = JSON.parse(user.twofa_recovery_codes || '[]');
			const result = await twoFactorService.consumeRecoveryCode(String(recoveryCode).trim(), hashedCodes);
			if (result.matched) {
				secondFactorValidated = true;
				User.updateRecoveryCodes(user.id, JSON.stringify(result.remaining));
			}
		} else {
			return replyWithError(reply, 400, 'auth.error.2fa.tokenOrRecoveryRequired');
		}

		if (!secondFactorValidated) {
			return replyWithError(reply, 401, 'auth.error.2fa.validationFailed');
		}

		User.disableTwoFactor(user.id);

		return makeMessagePayload('auth.success.2fa.disabled');
	} catch (error) {
		console.error('Erreur désactivation 2FA:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}

async function handleTwoFactorLogin(request, reply) {
	try {
		const { token, code, recoveryCode } = request.body;

		if (!token)
			return replyWithError(reply, 400, 'auth.error.2fa.pendingTokenRequired');

		if (!code && !recoveryCode)
			return replyWithError(reply, 400, 'auth.error.2fa.tokenOrRecoveryRequired');

		let pendingPayload;
		try {
			pendingPayload = verifyPendingToken(token);
		} catch (error) {
			return replyWithError(reply, 401, 'auth.error.2fa.pendingTokenInvalid');
		}

		const user = User.findByIdWithSecret(pendingPayload.userId);

		if (!user || !user.twofa_enabled || !user.twofa_secret)
			return replyWithError(reply, 400, 'auth.error.2fa.unavailable');

		if (isOAuthUser(user.id)) {
			return replyWithError(reply, 403, 'auth.error.2fa.oauthNotAllowed');
		}

		let authenticated = false;
		let authMethod = 'otp';

		if (code) {
			const secret = twoFactorService.decryptSecret(user.twofa_secret);
			authenticated = twoFactorService.verifyToken(String(code).trim(), secret);
		} else if (recoveryCode) {
			const hashedCodes = JSON.parse(user.twofa_recovery_codes || '[]');
			const result = await twoFactorService.consumeRecoveryCode(String(recoveryCode).trim(), hashedCodes);
			if (result.matched) {
				authenticated = true;
				authMethod = 'recovery';
				User.updateRecoveryCodes(user.id, JSON.stringify(result.remaining));
			}
		}

		if (!authenticated) {
			return replyWithError(reply, 401, 'auth.error.2fa.invalidSecondFactor');
		}

		User.updateLastLogin(user.id);

		const fullToken = generateToken(user, { mfa: ['pwd', authMethod === 'otp' ? 'otp' : 'recovery'] });

		return {
			...makeMessagePayload('auth.success.login'),
			user: {
				id: user.id,
				username: user.username,
				email: user.email
			},
			token: fullToken
		};
	} catch (error) {
		console.error('Erreur validation 2FA:', error);
		return replyWithError(reply, 500, 'auth.error.server');
	}
}


async function handleGetUserStats(request, reply) {
	try {
		const { userId } = request.user;

		const stats = Match.getUserStats(userId);
		const modeStats = Match.getStatsByGameMode(userId);
		const recentActivity = Match.getRecentActivity(userId, 7);

		return {
			success: true,
			stats,
			modeStats,
			recentActivity
		};
	} catch (error) {
		console.error('Error fetching user stats:', error);
		return reply.code(500).send({ error: 'Internal server error' });
	}
}

async function handleGetMatchHistory(request, reply) {
	try {
		const { userId } = request.user;
		const { limit = 20, offset = 0 } = request.query;

		const history = Match.getUserMatchHistory(
			userId,
			parseInt(limit),
			parseInt(offset)
		);

		return {
			success: true,
			matches: history,
			total: history.length
		};
	} catch (error) {
		console.error('Error fetching match history:', error);
		return reply.code(500).send({ error: 'Internal server error' });
	}
}

async function handleGetMatchDetail(request, reply) {
	try {
		const { userId } = request.user;
		const { id } = request.params;

		if (!id || isNaN(parseInt(id))) {
			return reply.code(400).send({ error: 'Invalid match ID' });
		}

		const match = Match.getMatchById(parseInt(id));

		if (!match) {
			return reply.code(404).send({ error: 'Match not found' });
		}

		if (match.player1_id !== userId && match.player2_id !== userId) {
			return reply.code(403).send({ error: 'Access denied' });
		}

		return { success: true, match };
	} catch (error) {
		console.error('❌ Error fetching match details:', error);
		return reply.code(500).send({ error: 'Failed to fetch match details' });
	}
}

async function handleSaveLocalMatch(request, reply) {
	try {
		const { userId } = request.user;
		const { player1_score, player2_score, game_mode, duration_seconds } = request.body;

		// Validación básica
		if (typeof player1_score !== 'number' || typeof player2_score !== 'number') {
			return reply.code(400).send({ error: 'Invalid scores' });
		}

		if (!['local', 'ai'].includes(game_mode)) {
			return reply.code(400).send({ error: 'Invalid game mode. Must be "local" or "ai"' });
		}

		// Determinar ganador
		let winner_id = null;
		if (player1_score > player2_score) {
			winner_id = userId; // El usuario ganó
		}
		// Si es modo AI y perdió, winner_id queda null
		// Si es modo local, ambos jugadores son el mismo usuario

		// Crear registro en la base de datos
		const matchId = Match.create({
			player1_id: userId,
			player2_id: userId, // Para local/AI, ambos son el mismo usuario
			player1_score,
			player2_score,
			winner_id,
			game_mode,
			duration_seconds
		});

		console.log(`✅ Match saved: ID=${matchId}, Mode=${game_mode}, Score=${player1_score}-${player2_score}`);

		return { success: true, matchId };
	} catch (error) {
		console.error('❌ Error saving local match:', error);
		return reply.code(500).send({ error: 'Failed to save match' });
	}
}

function shuffleArray(array) {
	const shuffled = [...array];
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
	}
	return (shuffled);
}

async function handleTournamentCreate(request, reply) {
	try {
		const { userId } = request.user;
		const { players } = request.body;

		if (!players || players.length !== 4) {
			return replyWithError(reply, 400, "Invalid number of players");
		}

		const tournamentId = `tournament_${Date.now()}_${userId}`;
		const shuffledPlayers = shuffleArray(players);

		const matches = [
			{ id: 1, players: [shuffledPlayers[0], shuffledPlayers[1]], winner: null },
			{ id: 2, players: [shuffledPlayers[2], shuffledPlayers[3]], winner: null },
			{ id: 3, players: [], winner: null }
		];

		const tournament = {
			id: tournamentId,
			players,
			matches,
			currentMatch: 1
		};

		tournaments.set(tournamentId, tournament);

		return { tournament };

	} catch (error) {
		console.error('Tournament error:', error);
		return replyWithError(reply, 500, 'Tournament error');
	}
}

async function handleNextTournamentMatch(request, reply) {
	try {
		const tournament = tournaments.get(request.query.tournamentId);

		if (!tournament) {
			return replyWithError(reply, 400, 'Tournament error');
		}
		const match = tournament.matches[tournament.currentMatch - 1];

		return { match };

	} catch (error) {
		console.error('Tournament error:', error);
		return replyWithError(reply, 500, 'Tournament error');
	}
}

async function handleTournamentMatchWinner(request, reply) {
	try {
		const { tournamentId, winner } = request.body;
		const tournament = tournaments.get(tournamentId);

		if (!tournament) {
			return replyWithError(reply, 400, "Tournament not found");
		}

		const match = tournament.matches[tournament.currentMatch - 1];

		match.winner = winner;
		tournament.currentMatch++;

		if (!tournament.matches[2].players) {
			tournament.matches[2].players = [];
		}

		if (match.id === 1) {
			tournament.matches[2].players[0] = winner;
		}
		if (match.id === 2) {
			tournament.matches[2].players[1] = winner;
		}

		tournaments.set(tournament.id, tournament);

		let nextMatch;
		if (tournament.currentMatch <= 3) {
			nextMatch = tournament.matches[tournament.currentMatch - 1];
		} else {
			nextMatch = null;
		}

		return { nextMatch };
	} catch (error) {
		console.error('Tournament error:', error);
		return replyWithError(reply, 500, 'Tournament error');
	}
}

async function authRoutes(fastify, options) {
	// Inscription
	fastify.post('/register', handleRegister);

	// Connexion
	fastify.post('/login', handleLogin);

	// Profil (protégé par JWT)
	fastify.get('/profile', { preHandler: verifyToken }, handleGetProfile);
	fastify.patch('/profile', { preHandler: verifyToken }, handleUpdateProfile);
	fastify.get('/avatar/:userId', handleGetAvatar);

	// Profil public d'un utilisateur
	fastify.get('/users/:username', { preHandler: verifyToken }, handleGetUserProfileByUsername);

	// Liste des utilisateurs (pour tests)
	fastify.get('/users', handleGetUsers);

	// NEW STATS ROUTES
	fastify.get('/stats', { preHandler: verifyToken }, handleGetUserStats);
	fastify.get('/match-history', { preHandler: verifyToken }, handleGetMatchHistory);
	fastify.get('/match/:id', { preHandler: verifyToken }, handleGetMatchDetail);
	fastify.post('/save-match', { preHandler: verifyToken }, handleSaveLocalMatch);

	// 2FA management
	fastify.get('/2fa/status', { preHandler: verifyToken }, handleGetTwoFactorStatus);
	fastify.post('/2fa/setup', { preHandler: verifyToken }, handleTwoFactorSetup);
	fastify.post('/2fa/verify', { preHandler: verifyToken }, handleTwoFactorVerify);
	fastify.post('/2fa/disable', { preHandler: verifyToken }, handleTwoFactorDisable);
	fastify.post('/2fa/login', handleTwoFactorLogin);

	// OAuth 2.0 remote authentication
	fastify.get("/oauth/providers", handleOAuthProviders);
	fastify.get("/oauth/:provider", handleOAuthStart);
	fastify.get("/oauth/:provider/callback", handleOAuthCallback);
	fastify.post("/oauth/complete", handleOAuthComplete);

	// Tournament
	fastify.post("/tournament/create", { preHandler: verifyToken }, handleTournamentCreate);
	fastify.get("/tournament/next-match", { preHandler: verifyToken }, handleNextTournamentMatch);
	fastify.post("/tournament/winner", { preHandler: verifyToken }, handleTournamentMatchWinner);
}

module.exports = authRoutes;
