// srcs/module/frontend/components/LoginPage.ts

import { router } from "../router.js";
import webSocketService from "../services/WebSocketService.js";
import { t } from "../services/i18n.js";
import { resolveErrorMessage } from "../services/errorMessages.js";
import { refreshStoredUserProfile, setStoredUser } from "../services/currentUser.js";

let pendingMfaToken: string | null = null;
type OAuthProviderName = "google" | "github" | "42paris";

interface OAuthProviderDescriptor {
	name: string;
	configured: boolean;
}

const OAUTH_BUTTON_SELECTOR = '[data-oauth-provider]';

function isKnownProvider(name: string | null): name is OAuthProviderName {
	return name === "google" || name === "github" || name === "42paris";
}

function getRedirectTarget(): string {
	const params = new URLSearchParams(window.location.search);
	const redirectParam = params.get("redirect");

	if (redirectParam && redirectParam.startsWith("/"))
		return redirectParam;

	return "/";
}

function attachOAuthButton(button: HTMLButtonElement, provider: OAuthProviderName): void {
	button.hidden = false;
	button.disabled = false;
	button.addEventListener("click", () => {
		button.disabled = true;
		const redirectTarget = getRedirectTarget();
		const query = new URLSearchParams({ redirect: redirectTarget });
		window.location.href = `/api/auth/oauth/${provider}?${query.toString()}`;
	});
}

async function loadOAuthProviders(): Promise<void> {
	const errorElement = document.getElementById("oauthError");
	const section = document.getElementById("oauthLoginSection");
	const buttonsContainer = document.getElementById("oauthButtons");

	if (!section || !buttonsContainer)
		return;

	try {
		const response = await fetch("/api/auth/oauth/providers");
		if (!response.ok)
			throw new Error("Failed to fetch providers");

		const data = await response.json() as { providers?: OAuthProviderDescriptor[] };
		const providers = Array.isArray(data.providers) ? data.providers : [];

		const configured = new Set<OAuthProviderName>(
			providers
				.filter((entry) => entry && entry.configured && isKnownProvider(entry.name))
				.map((entry) => entry.name as OAuthProviderName)
		);

		let visibleCount = 0;

		const buttons = buttonsContainer.querySelectorAll<HTMLButtonElement>(OAUTH_BUTTON_SELECTOR);
		buttons.forEach((button) => {
			const providerAttribute = button.getAttribute("data-oauth-provider");
			if (!isKnownProvider(providerAttribute))
				return;

			const provider = providerAttribute;

			button.hidden = true;
			button.disabled = true;

			if (configured.has(provider)) {
				attachOAuthButton(button, provider);
				visibleCount += 1;
			}
		});

		if (errorElement)
			errorElement.textContent = visibleCount > 0 ? "" : t("auth.oauth.providersUnavailable");

		section.style.display = "block";
	} catch (error) {
		console.error("Unable to load OAuth providers", error);
		if (errorElement)
			errorElement.textContent = t("auth.oauth.providersUnavailable");
		section.style.display = "block";
	}
}
function setFormDisabled(disabled: boolean) {
	const emailInput = document.getElementById("email") as HTMLInputElement | null;
	const passwordInput = document.getElementById("password") as HTMLInputElement | null;
	const submitButton = document.getElementById("loginSubmit") as HTMLButtonElement | null;

	if (emailInput)
		emailInput.disabled = disabled;
	if (passwordInput)
		passwordInput.disabled = disabled;
	if (submitButton)
		submitButton.disabled = disabled;
}

function resetTwoFactorState() {
	pendingMfaToken = null;
	setFormDisabled(false);

	const twoFactorSection = document.getElementById("twoFactorSection");
	const codeInput = document.getElementById("twoFactorCode") as HTMLInputElement | null;
	const recoveryInput = document.getElementById("recoveryCode") as HTMLInputElement | null;

	if (twoFactorSection)
		twoFactorSection.style.display = 'none';
	if (codeInput)
		codeInput.value = "";
	if (recoveryInput)
		recoveryInput.value = "";
}

async function finalizeLogin(data: { token: string; user: { id: number; username: string; email: string; avatarUrl?: string | null } }) {
	sessionStorage.setItem("authToken", data.token);
	setStoredUser(data.user);
	await refreshStoredUserProfile(data.token);
	console.log("Connected: ", data.user);

	await webSocketService.connect();
	console.log("WebSocket initialized");

	router.navigate("/");
}

async function handleLoginSubmit(event: SubmitEvent) {
	try {
		event.preventDefault();

		const emailInput = document.getElementById("email") as HTMLInputElement | null;
		const passwordInput = document.getElementById("password") as HTMLInputElement | null;
		const errorMsg = window.document.getElementById("error-message");
		if (!emailInput || !passwordInput || !errorMsg)
			throw new Error("LoginForm lacks appropriate sections !");

		resetTwoFactorState();

		const email = emailInput?.value;
		const password = passwordInput?.value;

		const response = await fetch("/api/auth/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email, password })
		});

		const data = await response.json();
		if (!response.ok) {
			errorMsg.textContent = resolveErrorMessage(data.error, "auth.login.error");
			return;
		}

		if (data.mfaRequired && data.pendingToken) {
			const twoFactorSection = document.getElementById("twoFactorSection");
			const twoFactorMessage = document.getElementById("twoFactorMessage");
			pendingMfaToken = data.pendingToken as string;
			setFormDisabled(true);

			if (twoFactorSection)
				twoFactorSection.style.display = "block";
			if (twoFactorMessage)
				twoFactorMessage.textContent = t("auth.login.2fa.pending");

			errorMsg.textContent = "";
			return;
		}

		await finalizeLogin(data);

	} catch (e) {
		resetTwoFactorState();
		if (e instanceof Error)
			console.error(e.message);
		else {
			console.error("Error: ", e);
			const errorMsg = window.document.getElementById("error-message");
			if (errorMsg)
				errorMsg.textContent = t("auth.login.serverError");
		}
	}
}

async function handleTwoFactorSubmit(event: Event) {
	try {
		event.preventDefault();
		const errorMsg = window.document.getElementById("error-message");
		const codeInput = document.getElementById("twoFactorCode") as HTMLInputElement | null;
		const recoveryInput = document.getElementById("recoveryCode") as HTMLInputElement | null;
		const submitButton = document.getElementById("twoFactorSubmit") as HTMLButtonElement | null;

		if (!pendingMfaToken) {
			if (errorMsg)
				errorMsg.textContent = t("auth.login.error");
			return;
		}

		if (!errorMsg || !codeInput || !recoveryInput || !submitButton)
			throw new Error("Two factor section missing elements");

		const code = codeInput.value.trim();
		const recoveryCode = recoveryInput.value.trim();

		if (!code && !recoveryCode) {
			errorMsg.textContent = t("auth.login.2fa.missing");
			return;
		}

		submitButton.disabled = true;

		const response = await fetch("/api/auth/2fa/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				token: pendingMfaToken,
				code: code ?? undefined,
				recoveryCode: recoveryCode ?? undefined
			})
		});

		const data = await response.json();

		if (!response.ok) {
			errorMsg.textContent = resolveErrorMessage(data.error, "auth.login.2fa.error");
			submitButton.disabled = false;
			return;
		}

		resetTwoFactorState();
		await finalizeLogin(data);
	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		} else {
			console.error("Error: ", e);
		}
		const errorMsg = window.document.getElementById("error-message");
		if (errorMsg)
			errorMsg.textContent = t("auth.login.serverError");
	} finally {
		const submitButton = document.getElementById("twoFactorSubmit") as HTMLButtonElement | null;
		if (submitButton)
			submitButton.disabled = false;
	}
}

function handleTwoFactorCancel(event: Event) {
	event.preventDefault();
	resetTwoFactorState();
	const errorMsg = window.document.getElementById("error-message");
	if (errorMsg)
		errorMsg.textContent = "";
}

function handleRegisterLinkClick(event: MouseEvent) {
	event.preventDefault();
	router.navigate("/register");
}

export function renderLoginPage() {
	try {
		const token = window.sessionStorage.getItem("authToken");
		if (token) {
			router.navigate("/");
			return;
		}

		const app = window.document.getElementById("app");
		if (!app)
			throw new Error("app is NULL !");

		app.innerHTML =	/*html*/ `
			<section class="login-page">
				<form id="loginForm" class="flex flex-col">
					<h2 class="text-center">${t("auth.login.title")}</h2>
					<hr class="w-full">
					<div class="flex flex-col py-4 gap-4">
						<div class="form-group text-center">
							<label>${t("auth.emailLabel")}</label>
							<input type="email" id="email" class="form-input" required autocomplete="username">
						</div>

						<div class="form-group text-center">
							<label>${t("auth.passwordLabel")}</label>
							<input type="password" id="password" class="form-input" required autocomplete="current-password">
						</div>
					</div>

					<div class="text-center my-2">
					<button type="submit" id="loginSubmit" class="btn-primary">${t("auth.login.submit")}</button>
					</div>

					<div id="twoFactorSection" style="display:none;">
						<p id="twoFactorMessage">${t("auth.login.2fa.prompt")}</p>
						<div>
							<label>${t("auth.login.2fa.codeLabel")}</label>
							<input type="text" id="twoFactorCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" minlength="6" maxlength="8">
						</div>
						<p>${t("auth.login.2fa.or")}</p>
						<div>
							<label>${t("auth.login.2fa.recoveryLabel")}</label>
							<input type="text" id="recoveryCode" autocomplete="one-time-code">
						</div>
						<div class="twofactor-actions">
							<button type="button" id="twoFactorSubmit">${t("auth.login.2fa.submit")}</button>
							<button type="button" id="twoFactorCancel">${t("auth.login.2fa.cancel")}</button>
						</div>
					</div>
					<p id="error-message" class="error"></p>
				</form>
				<div id="oauthLoginSection" class="oauth-login flex flex-col" style="display:none;">
					<div class="flex flex-col items-center py-4">
						<p>${t("auth.oauth.title")}</p>
						<div id="oauthButtons" class="oauth-buttons">
						<button type="button" class="oauth-button" data-oauth-provider="google" hidden>${t("auth.oauth.button.google")}</button>
						<button type="button" class="oauth-button" data-oauth-provider="github" hidden>${t("auth.oauth.button.github")}</button>
						<button type="button" class="oauth-button" data-oauth-provider="42paris" hidden>${t("auth.oauth.button.42paris")}</button>
						</div>
						<p id="oauthError" class="error"></p>
					<p>${t("auth.login.noAccount")} <a href="#" id="linkRegister" class="link-button">${t("auth.login.goRegister")}</a></p>
					</div>
				</div>
			</section>
`;
		const loginForm = window.document.getElementById('loginForm');
		const linkRegister = window.document.getElementById('linkRegister');
		const twoFactorSubmit = window.document.getElementById('twoFactorSubmit');
		const twoFactorCancel = window.document.getElementById('twoFactorCancel');
		if (!loginForm || !linkRegister)
			throw new Error(!loginForm ? "loginForm" : "linkRegister" + " is NULL !");
		loginForm.addEventListener('submit', handleLoginSubmit);
		linkRegister.addEventListener('click', handleRegisterLinkClick);
		if (twoFactorSubmit)
			twoFactorSubmit.addEventListener('click', handleTwoFactorSubmit);
		if (twoFactorCancel)
			twoFactorCancel.addEventListener('click', handleTwoFactorCancel);

		loadOAuthProviders().catch((error) => {
			console.error("Unable to initialise OAuth providers", error);
			const errorElement = document.getElementById("oauthError");
			if (errorElement)
				errorElement.textContent = t("auth.oauth.providersUnavailable");
		});
	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		} else {
			console.error("Non-Error exception caught");
		}
	}
}
