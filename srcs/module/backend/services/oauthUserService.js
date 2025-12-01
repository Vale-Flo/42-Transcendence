const crypto = require("crypto");
const OAuthAccount = require("../models/OAuthAccount");
const User = require("../models/User");
const { fetchRemoteAvatar } = require("./avatarService");

function normalizeAvatarUrl(url) {
	if (typeof url !== "string")
		return null;
	const trimmed = url.trim();
	if (!trimmed)
		return null;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
			return null;
		return parsed.toString();
	} catch {
		return null;
	}
}

function ensureUniqueEmail(profile, provider) {
	const providerId = String(profile.providerId ?? "");
	if (!providerId)
		throw new Error("Missing provider identifier");

	const preferredEmail = typeof profile.email === "string" && profile.email.includes("@")
		? profile.email.trim()
		: null;

	if (preferredEmail && !User.findByEmail(preferredEmail))
		return preferredEmail;

	const baseLocalPart = `${provider}-${providerId}`.replace(/[^a-zA-Z0-9._-]/g, "");
	const domain = "oauth.local";
	let candidate = `${baseLocalPart}@${domain}`;
	let counter = 0;
	while (User.findByEmail(candidate)) {
		counter += 1;
		candidate = `${baseLocalPart}-${counter}@${domain}`;
	}
	return candidate;
}

function buildUsername(profile, provider) {
	if (profile.username)
		return profile.username;

	if (profile.displayName)
		return profile.displayName;

	if (profile.email)
		return profile.email.split("@")[0];

	return `${provider}-${profile.providerId}`;
}

async function findOrCreateUser(provider, profile, tokens) {
	if (!profile || !profile.providerId)
		throw new Error("Missing provider identifier");

	const remoteAvatarUrl = normalizeAvatarUrl(profile.avatarUrl);
	const existingUser = OAuthAccount.findUserByProvider(provider, String(profile.providerId));
	if (existingUser) {
		OAuthAccount.upsertAccount({
			userId: existingUser.id,
			provider,
			providerUserId: String(profile.providerId),
			accessToken: tokens.accessToken,
			refreshToken: tokens.refreshToken,
			expiresAt: tokens.expiresAt ?? null
		});
		const latestAvatar = await fetchRemoteAvatar(remoteAvatarUrl);
		if (latestAvatar)
			User.updateProfile(existingUser.id, { avatar: latestAvatar, avatarRemoteUrl: null });
		else if (remoteAvatarUrl)
			User.updateProfile(existingUser.id, { avatarRemoteUrl: remoteAvatarUrl });
		return existingUser;
	}

	const usernameBase = buildUsername(profile, provider);
	const username = User.generateUniqueUsername(usernameBase);
	const email = ensureUniqueEmail(profile, provider);
	const randomPassword = crypto.randomBytes(24).toString("hex");
	const avatar = await fetchRemoteAvatar(remoteAvatarUrl);
	const user = await User.create(username, email, randomPassword, {
		avatar: avatar ?? undefined,
		remoteAvatarUrl: avatar ? null : (remoteAvatarUrl ?? null)
	});

	OAuthAccount.upsertAccount({
		userId: user.id,
		provider,
		providerUserId: String(profile.providerId),
		accessToken: tokens.accessToken,
		refreshToken: tokens.refreshToken,
		expiresAt: tokens.expiresAt ?? null
	});

	return user;
}

module.exports = { findOrCreateUser };
