// srcs/module/frontend/components/UserProfilePage.ts

import { t } from "../services/i18n.js";

interface PublicProfileResponse {
	user: {
		id: number;
		username: string;
		email: string;
		createdAt: string;
		lastLogin: string | null;
		avatarUrl?: string | null;
		friendsCount: number;
		stats: { total: number; wins: number; losses: number; draws: number };
		isSelf: boolean;
		relationship: "self" | "friends" | "incoming" | "outgoing" | "none";
	};
}

function resolveAvatarUrl(user: PublicProfileResponse["user"]): string {
	const fromApi = typeof user.avatarUrl === "string" ? user.avatarUrl.trim() : "";
	return fromApi.length > 0 ? fromApi : `/api/auth/avatar/${user.id}`;
}

function escapeHtml(value: string | null | undefined): string {
	if (!value)
		return "";
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function renderLoading(username: string): string {
	const safeName = escapeHtml(username);
	return `
        <section class="profile-page">
            <h2>${t("profile.title")}</h2>
            <div class="profile-summary-card">
                <div>
                    <h3>${safeName}</h3>
                    <p>${t("common.loading")}</p>
                </div>
            </div>
        </section>
    `;
}

function renderError(message: string): string {
	return `
        <section class="profile-page">
            <h2>${t("profile.title")}</h2>
            <p class="error">${message}</p>
        </section>
    `;
}

function renderUserProfile(username: string, data: PublicProfileResponse): string {
	const u = data.user;
	const avatar = resolveAvatarUrl(u);
	const safeUsername = escapeHtml(u.username);
	const safeEmail = escapeHtml(u.email);
	return `
        <section class="profile-page">
            <h2>${safeUsername}</h2>
            <div class="profile-summary-card">
                <img class="profile-summary-avatar" src="${avatar}" alt="${t("profile.avatarAlt")}" />
                <div>
                    <p><strong>${t("profile.username")}</strong> ${safeUsername}</p>
                    <p><strong>${t("profile.email")}</strong> ${safeEmail}</p>
                    <p><strong>${t("profile.createdAt")}</strong> ${new Date(u.createdAt).toLocaleDateString()}</p>
                    <p><strong>${t("profile.user.lastSeen.label") ?? "Last seen"}</strong> ${u.lastLogin ? new Date(u.lastLogin).toLocaleString() : t("profile.user.lastSeen.never")}</p>
                </div>
            </div>
            <div class="profile-statsi">
                <h3>${t("stats.title.other")}</h3>
                <ul>
                    <li>${t("stats.matchesPlayed") ?? "Played"}: ${u.stats.total}</li>
                    <li>${t("stats.wins") ?? "Wins"}: ${u.stats.wins}</li>
                    <li>${t("stats.losses") ?? "Losses"}: ${u.stats.losses}</li>
                </ul>
            </div>
        </section>
    `;
}

export async function initUserProfilePage(username: string): Promise<void> {
	const app = document.getElementById('app');
	if (!app) return;

	app.innerHTML = renderLoading(username);

	try {
		const token = window.sessionStorage.getItem('authToken');
		const res = await fetch(`/api/auth/users/${encodeURIComponent(username)}`, token ? {
			headers: { Authorization: `Bearer ${token}` }
		} : {});
		if (!res.ok) {
			if (res.status === 404) {
				app.innerHTML = renderError(t("auth.error.userNotFound") ?? "User not found");
				return;
			}
			app.innerHTML = renderError(t("auth.error.server") ?? "Server error");
			return;
		}
		const data = await res.json() as PublicProfileResponse;
		app.innerHTML = renderUserProfile(username, data);
	} catch (err) {
		console.error('[UserProfilePage] Failed to load:', err);
		app.innerHTML = renderError(t("auth.error.server") ?? "Server error");
	}
}

export function renderUserProfilePage(username: string): string {
	// Kept for backward imports; now unused by router which calls initUserProfilePage directly
	return renderLoading(username);
}
