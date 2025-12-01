const fs = require('fs');
const path = require('path');
const { request } = require('undici');

const MAX_AVATAR_SIZE = 2 * 1024 * 1024;
const DEFAULT_AVATAR_PATH = path.join(__dirname, '..', 'assets', 'default-avatar.svg');
const DEFAULT_AVATAR_MIME = 'image/svg+xml';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);

let cachedDefaultAvatar = null;

function getDefaultAvatar() {
	if (!cachedDefaultAvatar) {
		cachedDefaultAvatar = fs.readFileSync(DEFAULT_AVATAR_PATH);
	}
	return {
		buffer: Buffer.from(cachedDefaultAvatar),
		mime: DEFAULT_AVATAR_MIME
	};
}

async function streamToBuffer(readable) {
	const chunks = [];
	let totalLength = 0;

	for await (const chunk of readable) {
		totalLength += chunk.length;
		if (totalLength > MAX_AVATAR_SIZE) {
			throw new Error('profile.error.avatarType');
		}
		chunks.push(chunk);
	}

	return Buffer.concat(chunks);
}

function validateMime(mime) {
	if (!mime)
		throw new Error('profile.error.avatarType');

	const normalized = mime.split(';')[0]?.trim().toLowerCase();

	if (!normalized || !ALLOWED_MIME_TYPES.has(normalized)) {
		throw new Error('profile.error.avatarType');
	}
	return normalized;
}

async function collectUploadedAvatar(part) {
	if (!part)
		return null;

	if (part.type !== 'file') {
		part.file.resume();
		return null;
	}

	const mime = validateMime(part.mimetype);
	const buffer = await streamToBuffer(part.file);

	return { buffer, mime };
}

async function fetchRemoteAvatar(url) {
	if (typeof url !== 'string' || url.trim().length === 0)
		return null;

	try {
		const response = await request(url, { method: 'GET', maxRedirections: 2 });
		if (response.statusCode !== 200)
			return null;

		const mimeHeader = response.headers['content-type'];
		const mime = validateMime(Array.isArray(mimeHeader) ? mimeHeader[0] : mimeHeader);

		const buffer = await streamToBuffer(response.body);
		return { buffer, mime };
	} catch (error) {
		console.warn("Unable to download remote avatar:", error);
		return null;
	}
}

function buildAvatarUrl(user) {
	if (!user)
		return '';
	const version = user.avatar_updated_at ? new Date(user.avatar_updated_at).getTime() : Date.now();
	return `/api/auth/avatar/${user.id}?v=${version}`;
}

function resolveAvatarUrlForResponse(user) {
	if (!user)
		return '';
	const remoteUrl = typeof user.avatar_remote_url === "string" ? user.avatar_remote_url.trim() : "";
	if (remoteUrl.length > 0)
		return remoteUrl;
	return buildAvatarUrl(user);
}

module.exports = {
	buildAvatarUrl,
	collectUploadedAvatar,
	fetchRemoteAvatar,
	getDefaultAvatar,
	resolveAvatarUrlForResponse,
	MAX_AVATAR_SIZE
};
