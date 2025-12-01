// srcs/module/frontend/services/currentUser.ts

const USER_STORAGE_KEY = "user";
const BROWSER_ENV = typeof window !== "undefined";
const USER_UPDATED_EVENT = "currentUser:updated";

export const CURRENT_USER_UPDATED_EVENT = USER_UPDATED_EVENT;

export interface StoredUser {
	id?: number | string;
	username?: string;
	email?: string;
	avatarUrl?: string | null;
}

export interface CurrentUserAvatarOptions {
	cacheBust?: boolean;
	fallbackUrl?: string;
}

function safeGetItem(storage: Storage | null | undefined, key: string): string | null {
	if (!storage)
		return null;
	try {
		return storage.getItem(key);
	} catch {
		return null;
	}
}

function readStoredUserRaw(): string | null {
	if (!BROWSER_ENV)
		return null;
	return safeGetItem(window.sessionStorage, USER_STORAGE_KEY)
		?? safeGetItem(window.localStorage, USER_STORAGE_KEY);
}

export function getStoredUser(): StoredUser | null {
	const raw = readStoredUserRaw();
	if (!raw)
		return null;
	try {
		const parsed = JSON.parse(raw) as StoredUser;
		return parsed && typeof parsed === "object" ? parsed : null;
	} catch (error) {
		console.warn("[currentUser] Unable to parse stored user:", error);
		return null;
	}
}

function resolveAvatarUrl(user: StoredUser | null): string | null {
	if (!user)
		return null;
	if (typeof user.avatarUrl === "string" && user.avatarUrl.trim().length > 0)
		return user.avatarUrl;
	if (typeof user.id === "number" && Number.isFinite(user.id))
		return `/api/auth/avatar/${user.id}`;
	if (typeof user.id === "string") {
		const parsedId = Number.parseInt(user.id, 10);
		if (Number.isFinite(parsedId))
			return `/api/auth/avatar/${parsedId}`;
	}
	return null;
}

function appendCacheBuster(url: string): string {
	const suffix = `cb=${Date.now()}`;
	return url.includes("?") ? `${url}&${suffix}` : `${url}?${suffix}`;
}

export function getCurrentUserAvatar(options: CurrentUserAvatarOptions = {}): string | null {
	const { cacheBust = false, fallbackUrl = null } = options;
	const baseUrl = resolveAvatarUrl(getStoredUser());
	if (!baseUrl)
		return fallbackUrl;
	return cacheBust ? appendCacheBuster(baseUrl) : baseUrl;
}

function emitUserUpdated(): void {
	if (!BROWSER_ENV)
		return;
	try {
		window.dispatchEvent(new CustomEvent(USER_UPDATED_EVENT));
	} catch {
		/* no-op */
	}
}

export function setStoredUser(user: StoredUser | null): void {
	if (!BROWSER_ENV)
		return;
	try {
		if (user)
			window.sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
		else
			window.sessionStorage.removeItem(USER_STORAGE_KEY);
	} catch (error) {
		console.warn("[currentUser] Unable to persist user:", error);
	}
	emitUserUpdated();
}

export async function refreshStoredUserProfile(token?: string): Promise<StoredUser | null> {
	if (!BROWSER_ENV)
		return null;
	const authToken = token ?? window.sessionStorage.getItem("authToken");
	if (!authToken)
		return null;
	try {
		const response = await fetch("/api/auth/profile", {
			headers: { Authorization: `Bearer ${authToken}` }
		});
		if (!response.ok)
			return null;
		const payload = await response.json() as { user?: StoredUser };
		if (payload?.user) {
			setStoredUser(payload.user);
			return payload.user;
		}
	} catch (error) {
		console.warn("[currentUser] Failed to refresh profile:", error);
	}
	return null;
}
