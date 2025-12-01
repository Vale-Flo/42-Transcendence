// srcs/module/frontend/components/ProfilePage.ts

import { router } from "../router.js";
import webSocketService from "../services/WebSocketService.js";
import { getLocale, t } from "../services/i18n.js";
import { resolveErrorMessage } from "../services/errorMessages.js";
import { setStoredUser } from "../services/currentUser.js";
type RelationshipStatus = "self" | "friends" | "incoming" | "outgoing" | "none";

interface PublicProfileResponse {
	user: {
		id: number;
		username: string;
		email: string;
		createdAt: string;
		lastLogin: string | null;
		friendsCount: number;
		stats: {
			total: number;
			wins: number;
			losses: number;
			draws: number;
		};
		isSelf: boolean;
		relationship: RelationshipStatus;
	};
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

function formatDateOnly(value: string | null | undefined): string {
	if (!value)
		return "—";
	try {
		return new Date(value).toLocaleDateString(getLocale(), { dateStyle: "medium" });
	} catch {
		return value;
	}
}

function formatDateTime(value: string | null | undefined): string {
	if (!value)
		return t("profile.user.lastSeen.never");
	try {
		return new Date(value).toLocaleString(getLocale(), {
			dateStyle: "medium",
			timeStyle: "short"
		});
	} catch {
		return value;
	}
}

const RELATIONSHIP_TRANSLATIONS: Record<RelationshipStatus, string> = {
	self: "profile.user.relationship.self",
	friends: "profile.user.relationship.friends",
	incoming: "profile.user.relationship.incoming",
	outgoing: "profile.user.relationship.outgoing",
	none: "profile.user.relationship.none"
};

function getRelationshipMessage(status: RelationshipStatus): string {
	return t(RELATIONSHIP_TRANSLATIONS[status] ?? RELATIONSHIP_TRANSLATIONS.none);
}
interface ProfileUser {
	id: number;
	username: string;
	email: string;
	createdAt: string;
	lastLogin?: string;
	twoFactorEnabled: boolean;
	authProvider: "local" | "oauth";
	avatarUrl: string;
}

interface ProfileCallbacks {
	onTwoFactorStatus?: (enabled: boolean) => void;
	onProfileLoaded?: (user: ProfileUser) => void;
}

async function loadProfileData(token: string, callbacks?: ProfileCallbacks) {
	try {
		const response = await fetch('/api/auth/profile', {
			method: 'GET',
			headers: { 'Authorization': `Bearer ${token}` }
		});

		const data = await response.json();

		if (!response.ok) {
			if (response.status === 401) {
				sessionStorage.removeItem('authToken');
				setStoredUser(null);
				router.navigate('/login');
				return;
			}
			throw new Error(resolveErrorMessage(data.error, "auth.error.server"));
		}

		const profileContent = window.document.getElementById("profile-content");
		if (!profileContent)
			throw new Error("profile-content is NULL");
		const user = data.user as ProfileUser;
		const activeLocale = getLocale();
		profileContent.innerHTML = /*html*/`
			<div class="profile-summary-card">
				<img id="profileSummaryAvatar" class="profile-summary-avatar" src="${user.avatarUrl}" alt="${t("profile.avatarAlt")}" />
				<div>
					<p><strong>${t("profile.username")}</strong> ${user.username}</p>
					<p><strong>${t("profile.email")}</strong> ${user.email}</p>
					<p><strong>${t("profile.createdAt")}</strong> ${new Date(user.createdAt).toLocaleDateString(activeLocale)}</p>
				</div>
			</div>
		`;

		if (callbacks?.onTwoFactorStatus)
			callbacks.onTwoFactorStatus(Boolean(user.twoFactorEnabled));
		if (callbacks?.onProfileLoaded)
			callbacks.onProfileLoaded(user);

	} catch (error) {
		if (error instanceof Error) {
			console.error(error.message);
		} else {
			console.error("Non-Error exception caught");
		}
	}
}

export function handleLogout() {
	sessionStorage.removeItem('authToken');
	setStoredUser(null);
	webSocketService.disconnect();
	router.navigate('/login');
}

export async function renderProfilePage() {
	try {
		const app = document.getElementById('app');
		const token = sessionStorage.getItem('authToken');
		if (!app)
			throw new Error("app is NULL !");

		if (!token) {
			router.navigate('/login');
			return;
		}

		app.innerHTML = /*html*/ `
		<!-- new ui with old features 
			<section class="profile-page text-center">
				<h2>${t("profile.title")}</h2>
				<div id="profile-content">${t("profile.loading")}</div>
				<section class="twofactor-section">
					<h3>${t("profile.2fa.title")}</h3>
					<p id="twoFactorStatus">${t("profile.2fa.status.disabled")}</p>
					<div class="twofactor-actions">
						<button id="btnEnable2fa" class="rounded px-2 py-1 mt-4 bg-gray-700 text-white cursor-pointer hover:bg-gray-700/90">${t("profile.2fa.enable")}</button>
						<button id="btnDisable2fa" class="rounded px-2 py-1 mt-4 bg-gray-700 text-white cursor-pointer hover:bg-gray-700/90" style="display:none;">${t("profile.2fa.disable")}</button>
					</div>
					<p id="twoFactorFeedback" class="info"></p>
					<div id="twoFactorSetup" style="display:none;">
						<p>${t("profile.2fa.setup.instructions")}</p>
						<img id="twoFactorQr" alt="${t("profile.2fa.setup.qrAlt")}" style="max-width:240px;">
						<p><strong>${t("profile.2fa.setup.manual")}</strong> <span id="twoFactorManual"></span></p>
						<label>${t("profile.2fa.setup.codeLabel")}</label>
						<input type="text" id="twoFactorSetupCode" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code">
						<button id="btnConfirm2fa" class="rounded px-2 py-1 mt-4 bg-gray-700 text-white cursor-pointer hover:bg-gray-700/90">${t("profile.2fa.setup.submit")}</button>
					</div>
					<div id="twoFactorRecovery" style="display:none;">
						<p>${t("profile.2fa.recovery.instructions")}</p>
						<ul id="twoFactorRecoveryList"></ul>
						<p class="warning">${t("profile.2fa.recovery.notice")}</p>
					</div>
				</section>
			</section>
		-->
		<!-- old ui with new features -->
		<section class="profile-page">
			<h2>${t("profile.title")}</h2>
			<div id="profile-content">${t("profile.loading")}</div>
			<section class="modify-account">
				<h3>${t("profile.modify.account.title")}</h3>
				<form id="profileUpdateForm" class="profile-update-form">
					<div class="profile-field-group">
						<div class="profile-field-header">
							<strong>${t("profile.modify.usernameLabel")}</strong>
							<button type="button" id="btnToggleUsername" class="profile-toggle">${t("profile.modify.usernameButton")}</button>
						</div>
							<div class="profile-field-input" id="usernameEdit" hidden>
								<input type="text" id="profileUsername" autocomplete="off"/>
						</div>
					</div>

					<div class="profile-field-group">
						<div class="profile-field-header">
							<strong>${t("profile.modify.emailLabel")}</strong>
							<button type="button" id="btnToggleEmail" class="profile-toggle">${t("profile.modify.emailButton")}</button>
						</div>
							<div class="profile-field-input" id="emailEdit" hidden>
								<input type="email" id="profileEmail" autocomplete="off"/>
						</div>
					</div>

					<div class="profile-field-group">
						<div class="profile-field-header">
							<strong>${t("profile.avatarLabel")}</strong>
							<button type="button" id="btnToggleAvatar" class="profile-toggle">${t("profile.modify.avatarButton")}</button>
						</div>
						<div class="profile-field-input" id="avatarEdit" hidden>
							<div class="profile-avatar-field">
								<input type="file" id="profileAvatarInput" accept="image/*"/>
							</div>
						</div>
						<img id="profileAvatarPreview" class="profile-avatar-preview" alt="${t("profile.avatarAlt")}" />
					</div>

					<button type="submit" class="btn-primary">${t("profile.modify.submit")}</button>
					<p id="profileUpdateFeedback" class="info"></p>
					<p id="profileUpdateInfo" class="info"></p>
				</form>
			</section>
			<section class="twofactor-section">
				<h3>${t("profile.2fa.title")}</h3>
				<p id="twoFactorStatus">${t("profile.2fa.status.disabled")}</p>
				<div class="twofactor-actions">
					<button id="btnEnable2fa" class="btn-primary">${t("profile.2fa.enable")}</button>
					<button id="btnDisable2fa" class="btn-secondary" style="display:none;">${t("profile.2fa.disable")}</button>
				</div>
				<p id="twoFactorFeedback" class="info"></p>
				<div id="twoFactorSetup" style="display:none;">
					<p>${t("profile.2fa.setup.instructions")}</p>
					<img id="twoFactorQr" alt="${t("profile.2fa.setup.qrAlt")}" style="max-width:240px;">
					<p><strong>${t("profile.2fa.setup.manual")}</strong> <span id="twoFactorManual"></span></p>
				<label>${t("profile.2fa.setup.codeLabel")}<input type="text" id="twoFactorSetupCode" class="twofactor-code-input" inputmode="numeric" pattern="[0-9]*" autocomplete="off" /></label>
				<button id="btnConfirm2fa" class="btn-primary">${t("profile.2fa.setup.submit")}</button>
				</div>
				<div id="twoFactorRecovery" style="display:none;">
					<p>${t("profile.2fa.recovery.instructions")}</p>
					<ul id="twoFactorRecoveryList"></ul>
					<p class="warning">${t("profile.2fa.recovery.notice")}</p>
				</div>
			</section>
			<button id="btnLogout" class="btn-secondary">${t("profile.logout")}</button>
		</section>
	`;

		const twoFactorStatus = document.getElementById("twoFactorStatus");
		const twoFactorFeedback = document.getElementById("twoFactorFeedback");
		const twoFactorSetup = document.getElementById("twoFactorSetup");
		const twoFactorQr = document.getElementById("twoFactorQr") as HTMLImageElement | null;
		const twoFactorManual = document.getElementById("twoFactorManual");
		const twoFactorSetupCode = document.getElementById("twoFactorSetupCode") as HTMLInputElement | null;
		const twoFactorRecovery = document.getElementById("twoFactorRecovery");
		const twoFactorRecoveryList = document.getElementById("twoFactorRecoveryList");
		const btnEnable2fa = document.getElementById("btnEnable2fa") as HTMLButtonElement | null;
		const btnDisable2fa = document.getElementById("btnDisable2fa") as HTMLButtonElement | null;
		const btnConfirm2fa = document.getElementById("btnConfirm2fa") as HTMLButtonElement | null;
		const btnLogout = document.getElementById("btnLogout") as HTMLButtonElement | null;

		const profileUpdateForm = document.getElementById("profileUpdateForm") as HTMLFormElement | null;
		const profileUsernameInput = document.getElementById("profileUsername") as HTMLInputElement | null;
		const profileEmailInput = document.getElementById("profileEmail") as HTMLInputElement | null;
		const profileAvatarInput = document.getElementById("profileAvatarInput") as HTMLInputElement | null;
		const profileAvatarPreview = document.getElementById("profileAvatarPreview") as HTMLImageElement | null;
		const usernameEditSection = document.getElementById("usernameEdit");
		const emailEditSection = document.getElementById("emailEdit");
		const avatarEditSection = document.getElementById("avatarEdit");
		const btnToggleUsername = document.getElementById("btnToggleUsername") as HTMLButtonElement | null;
		const btnToggleEmail = document.getElementById("btnToggleEmail") as HTMLButtonElement | null;
		const btnToggleAvatar = document.getElementById("btnToggleAvatar") as HTMLButtonElement | null;
		const profileUpdateFeedback = document.getElementById("profileUpdateFeedback");
		const profileUpdateInfo = document.getElementById("profileUpdateInfo");
		const modifyAccountSection = document.querySelector('.modify-account') as HTMLElement | null;
		const twofactorSection = document.querySelector('.twofactor-section') as HTMLElement | null;

		if (!btnLogout || !twoFactorStatus || !btnEnable2fa || !btnDisable2fa || !twoFactorFeedback || !twoFactorSetup || !twoFactorManual || !btnConfirm2fa || !twoFactorSetupCode || !twoFactorRecovery || !twoFactorRecoveryList || !profileUpdateForm || !profileUsernameInput || !profileEmailInput || !profileAvatarInput || !profileAvatarPreview || !profileUpdateFeedback || !profileUpdateInfo || !usernameEditSection || !emailEditSection || !avatarEditSection || !btnToggleUsername || !btnToggleEmail || !btnToggleAvatar || !modifyAccountSection || !twofactorSection)
			throw new Error("Profile page elements missing");
		let currentProfile: ProfileUser | null = null;

		function setupToggle(button: HTMLElement, section: HTMLElement) {
			section.hidden = true;
			section.setAttribute('aria-hidden', 'true');
			button.setAttribute('aria-expanded', 'false');
			button.addEventListener('click', () => {
				const shouldShow = section.hidden;
				section.hidden = !shouldShow;
				section.setAttribute('aria-hidden', section.hidden ? 'true' : 'false');
				button.setAttribute('aria-expanded', shouldShow ? 'true' : 'false');
			});
		}

		setupToggle(btnToggleUsername, usernameEditSection);
		setupToggle(btnToggleEmail, emailEditSection);
		setupToggle(btnToggleAvatar, avatarEditSection);

		function cacheBust(url: string): string {
			if (!url)
				return url;
			return url.includes('?') ? `${url}&v=${Date.now()}` : `${url}?v=${Date.now()}`;
		}

		function populateProfileForm(user: ProfileUser, forceRefresh = false) {
			currentProfile = user;
			profileUsernameInput!.value = user.username;
			profileEmailInput!.value = user.email;
			const avatarSrc = forceRefresh ? cacheBust(user.avatarUrl) : user.avatarUrl;
			if (profileAvatarPreview)
				profileAvatarPreview.src = avatarSrc;
			const summaryAvatar = document.getElementById("profileSummaryAvatar") as HTMLImageElement | null;
			if (summaryAvatar)
				summaryAvatar.src = avatarSrc;
			if (profileAvatarInput)
				profileAvatarInput.value = "";
			const isOAuth = user.authProvider === "oauth";
			const controls = Array.from(profileUpdateForm!.elements) as (HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement | HTMLSelectElement)[];
			controls.forEach((element) => {
				element.disabled = isOAuth;
			});
			if (profileUpdateInfo)
				profileUpdateInfo.textContent = isOAuth ? t("profile.modify.oauthLocked") : t("profile.modify.avatarHint");
			if (!isOAuth && profileUpdateFeedback)
				profileUpdateFeedback.textContent = "";
			if (modifyAccountSection)
				modifyAccountSection.style.display = isOAuth ? 'none' : '';
			if (twofactorSection)
				twofactorSection.style.display = isOAuth ? 'none' : '';
			btnEnable2fa!.disabled = isOAuth;
			btnDisable2fa!.disabled = isOAuth;
			btnToggleUsername!.disabled = isOAuth;
			btnToggleEmail!.disabled = isOAuth;
			btnToggleAvatar!.disabled = isOAuth;
		}

		function handleAvatarInputChange() {
			if (!profileAvatarPreview || !profileAvatarInput)
				return;
			const file = profileAvatarInput.files?.[0];
			if (!file) {
				if (currentProfile)
					profileAvatarPreview.src = currentProfile.avatarUrl;
				return;
			}
			const reader = new FileReader();
			reader.onload = () => {
				if (typeof reader.result === "string")
					profileAvatarPreview.src = reader.result;
			};
			reader.readAsDataURL(file);
		}

		async function handleProfileUpdateSubmit(event: SubmitEvent) {
			event.preventDefault();
			if (!profileUsernameInput || !profileEmailInput || !profileUpdateFeedback)
				return;
			const formData = new FormData();
			const username = profileUsernameInput!.value.trim();
			const email = profileEmailInput!.value.trim();
			const avatarFile = profileAvatarInput?.files?.[0];

			if (!username || !email) {
				profileUpdateFeedback.textContent = t("profile.modify.validation");
				return;
			}

			formData.append("username", username);
			formData.append("email", email);
			if (avatarFile)
				formData.append("avatar", avatarFile);

			try {
				const response = await fetch("/api/auth/profile", {
					method: "PATCH",
					headers: {
						"Authorization": `Bearer ${token}`
					},
					body: formData
				});
				const data = await response.json();
				if (!response.ok) {
					profileUpdateFeedback.textContent = resolveErrorMessage(data.error ?? data, "profile.modify.error");
					return;
				}
				const updatedUser = data.user as ProfileUser;
				profileUpdateFeedback.textContent = t("profile.modify.successMessage");
				populateProfileForm(updatedUser, true);
				const storedUserRaw = window.sessionStorage.getItem("user");
				let storedUser: Record<string, unknown> = {};
				if (storedUserRaw) {
					try {
						storedUser = JSON.parse(storedUserRaw);
					} catch {
						storedUser = {};
					}
				}
				storedUser.id = updatedUser.id;
				storedUser.username = updatedUser.username;
				storedUser.email = updatedUser.email;
				storedUser.avatarUrl = updatedUser.avatarUrl;
				setStoredUser(storedUser);
			} catch (error) {
				console.error(error);
				profileUpdateFeedback.textContent = t("profile.modify.error");
			}
		}

		function clearFeedback() {
			if (twoFactorFeedback)
				twoFactorFeedback.textContent = '';
		}

		function updateTwoFactorStatus(enabled: boolean) {
			if (twoFactorStatus)
				twoFactorStatus.textContent = enabled ? t("profile.2fa.status.enabled") : t("profile.2fa.status.disabled");
			if (btnEnable2fa)
				btnEnable2fa.style.display = enabled ? 'none' : 'inline-block';
			if (btnDisable2fa)
				btnDisable2fa.style.display = enabled ? 'inline-block' : 'none';
			if (!enabled) {
				if (twoFactorSetup)
					twoFactorSetup.style.display = 'none';
				if (twoFactorRecovery)
					twoFactorRecovery.style.display = 'none';
				if (twoFactorRecoveryList)
					twoFactorRecoveryList.innerHTML = '';
				if (twoFactorQr)
					twoFactorQr.src = '';
				if (twoFactorManual)
					twoFactorManual.textContent = '';
				if (twoFactorSetupCode)
					twoFactorSetupCode.value = '';
			}
		}

		async function startTwoFactorSetup() {
			clearFeedback();
			try {
				const response = await fetch('/api/auth/2fa/setup', {
					method: 'POST',
					headers: {
						'Authorization': `Bearer ${token}`
					}
				});

				const data = await response.json();

				if (!response.ok) {
					if (twoFactorFeedback)
						twoFactorFeedback.textContent = resolveErrorMessage(data.error, "profile.2fa.error.setup");
					return;
				}

				if (twoFactorQr)
					twoFactorQr.src = data.qrCodeDataUrl;
				if (twoFactorManual)
					twoFactorManual.textContent = data.manualCode;
				if (twoFactorSetupCode)
					twoFactorSetupCode.value = '';
				if (twoFactorSetup)
					twoFactorSetup.style.display = 'block';
				if (twoFactorRecovery)
					twoFactorRecovery.style.display = 'none';
				if (twoFactorRecoveryList)
					twoFactorRecoveryList.innerHTML = '';
				if (twoFactorFeedback)
					twoFactorFeedback.textContent = '';
			} catch (error) {
				console.error(error);
				if (twoFactorFeedback)
					twoFactorFeedback.textContent = t("profile.2fa.error.setup");
			}
		}


		async function confirmTwoFactorSetup() {
			clearFeedback();
			if (!twoFactorSetupCode)
				throw new Error("2FA module missing")
			const code = twoFactorSetupCode.value.trim();
			if (!code) {
				if (twoFactorFeedback)
					twoFactorFeedback.textContent = t("profile.2fa.error.verify");
				return;
			}

			try {
				const response = await fetch('/api/auth/2fa/verify', {
					method: 'POST',
					headers: {
						'Authorization': `Bearer ${token}`,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({ token: code })
				});

				const data = await response.json();

				if (!response.ok) {
					if (twoFactorFeedback)
						twoFactorFeedback.textContent = resolveErrorMessage(data.error, "profile.2fa.error.verify");
					return;
				}
				if (twoFactorRecoveryList)
					twoFactorRecoveryList.innerHTML = '';
				if (Array.isArray(data.recoveryCodes)) {
					data.recoveryCodes.forEach((entry: string) => {
						const li = document.createElement('li');
						li.textContent = entry;
						if (twoFactorRecoveryList)
							twoFactorRecoveryList.appendChild(li);
					});
				}
				if (twoFactorRecovery)
					twoFactorRecovery.style.display = 'block';
				if (twoFactorSetup)
					twoFactorSetup.style.display = 'none';
				if (twoFactorQr)
					twoFactorQr.src = '';
				if (twoFactorManual)
					twoFactorManual.textContent = '';
				if (twoFactorSetupCode)
					twoFactorSetupCode.value = '';
				updateTwoFactorStatus(true);
				if (twoFactorFeedback)
					twoFactorFeedback.textContent = t("profile.2fa.success.enabled");
			} catch (error) {
				console.error(error);
				if (twoFactorFeedback)
					twoFactorFeedback.textContent = t("profile.2fa.error.verify");
			}
		}

		async function disableTwoFactor() {
			clearFeedback();

			const password = window.prompt(t("profile.2fa.disable.passwordPrompt"));
			if (password === null || password.trim() === '')
				return;

			let tokenInput = window.prompt(t("profile.2fa.disable.tokenPrompt"));
			let recoveryCode: string | null = null;

			if (!tokenInput || tokenInput.trim() === '') {
				recoveryCode = window.prompt(t("profile.2fa.disable.recoveryPrompt"));
				if (recoveryCode === null || recoveryCode.trim() === '')
					return;
			}

			try {
				const response = await fetch('/api/auth/2fa/disable', {
					method: 'POST',
					headers: {
						'Authorization': `Bearer ${token}`,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						password: password.trim(),
						token: tokenInput && tokenInput.trim() !== '' ? tokenInput.trim() : undefined,
						recoveryCode: recoveryCode && recoveryCode.trim() !== '' ? recoveryCode.trim() : undefined
					})
				});

				const data = await response.json();

				if (!response.ok) {
					if (twoFactorFeedback)
						twoFactorFeedback.textContent = resolveErrorMessage(data.error, "profile.2fa.error.disable");
					return;
				}

				updateTwoFactorStatus(false);
				if (twoFactorFeedback)
					twoFactorFeedback.textContent = t("profile.2fa.success.disabled");
			} catch (error) {
				console.error(error);
				if (twoFactorFeedback)
					twoFactorFeedback.textContent = t("profile.2fa.error.disable");
			}
		}

		await loadProfileData(token, {
			onTwoFactorStatus: updateTwoFactorStatus,
			onProfileLoaded: (user) => populateProfileForm(user)
		});

		btnEnable2fa!.addEventListener('click', startTwoFactorSetup);
		btnConfirm2fa!.addEventListener('click', confirmTwoFactorSetup);
		btnDisable2fa!.addEventListener('click', disableTwoFactor);
		btnLogout.addEventListener('click', handleLogout);
		profileAvatarInput.addEventListener("change", handleAvatarInputChange);
		profileUpdateForm.addEventListener("submit", handleProfileUpdateSubmit);
	} catch (error) {
		if (error instanceof Error) {
			console.error(error.message);
		} else {
			console.error("Non-Error exception caught");
		}
	}
}
export function renderUserProfilePage(username: string): string {
	const safeName = escapeHtml(username);
	return `
	<section class="user-profile">
		<div class="user-profile__header">
			<h2 class="user-profile__title">${t("profile.user.title")} <span id="userProfileHeadingName" class="user-profile__heading-name">${safeName}</span></h2>
		</div>
		<div id="userProfileContent" class="user-profile__content">
			<p>${t("profile.user.loading")}</p>
		</div>
	</section>
	`;
}

export async function initUserProfilePage(username: string): Promise<void> {
	const app = document.getElementById('app');
	if (!app)
		return;

	const trimmedUsername = username?.trim() ?? "";
	app.innerHTML = renderUserProfilePage(trimmedUsername.length > 0 ? trimmedUsername : "—");

	const backButton = document.getElementById("userProfileBack");
	if (backButton instanceof HTMLButtonElement) {
		backButton.addEventListener("click", () => {
			router.navigate("/chat");
		});
	}

	const headingName = document.getElementById("userProfileHeadingName");
	const content = document.getElementById("userProfileContent");
	if (!content)
		return;

	if (trimmedUsername.length === 0) {
		content.innerHTML = `<p class="error">${t("profile.user.notFound")}</p>`;
		return;
	}

	const token = sessionStorage.getItem("authToken");
	if (!token) {
		content.innerHTML = `<p class="error">${t("profile.user.error.auth")}</p>`;
		setTimeout(() => router.navigate("/login"), 1200);
		return;
	}

	try {
		const response = await fetch(`/api/auth/users/${encodeURIComponent(trimmedUsername)}`, {
			headers: {
				"Authorization": `Bearer ${token}`
			}
		});

		if (response.status === 404) {
			content.innerHTML = `<p class="error">${t("profile.user.notFound")}</p>`;
			return;
		}

		if (!response.ok) {
			content.innerHTML = `<p class="error">${t("profile.user.error.generic")}</p>`;
			return;
		}

		const data = await response.json() as PublicProfileResponse;
		const user = data.user;

		if (headingName)
			headingName.textContent = user.username;

		const statsMarkup = user.stats.total > 0
			? `
				<ul class="user-profile__stats-list">
					<li><span>${t("profile.user.stats.total")}</span><strong>${user.stats.total}</strong></li>
					<li><span>${t("profile.user.stats.wins")}</span><strong>${user.stats.wins}</strong></li>
					<li><span>${t("profile.user.stats.losses")}</span><strong>${user.stats.losses}</strong></li>
					<li><span>${t("profile.user.stats.draws")}</span><strong>${user.stats.draws}</strong></li>
				</ul>
			`
			: `<p>${t("profile.user.stats.none")}</p>`;

		content.innerHTML = `
			<article class="user-profile__card">
				<header class="user-profile__card-header">
					<h3>${escapeHtml(user.username)}</h3>
				</header>
				<dl class="user-profile__details">
					<div>
						<dt>${t("profile.username")}</dt>
						<dd>${escapeHtml(user.username)}</dd>
					</div>
					<div>
						<dt>${t("profile.user.email")}</dt>
						<dd>${escapeHtml(user.email)}</dd>
					</div>
					<div>
						<dt>${t("profile.user.memberSince")}</dt>
						<dd>${formatDateOnly(user.createdAt)}</dd>
					</div>
					<div>
						<dt>${t("profile.user.lastSeen")}</dt>
						<dd>${formatDateTime(user.lastLogin)}</dd>
					</div>
					<div>
						<dt>${t("profile.user.friends")}</dt>
						<dd>${user.friendsCount}</dd>
					</div>
				</dl>
				<p class="user-profile__relationship">${getRelationshipMessage(user.relationship)}</p>
			</article>
			<section class="user-profile__stats">
				<h3>${t("profile.user.stats.title")}</h3>
				${statsMarkup}
			</section>
		`;
	} catch (error) {
		console.error("[ProfilePage] Failed to load user profile:", error);
		content.innerHTML = `<p class="error">${t("profile.user.error.generic")}</p>`;
	}
}
