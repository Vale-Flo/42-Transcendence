import { router } from "../router.js";
import webSocketService from "../services/WebSocketService.js";
import { t } from "../services/i18n.js";
import { resolveErrorMessage } from "../services/errorMessages.js";
import { refreshStoredUserProfile, setStoredUser } from "../services/currentUser.js";

function sanitizeRedirect(target: string | null): string {
	if (!target || !target.startsWith("/"))
		return "/";
	return target;
}

async function completeOAuthLogin(token: string, redirect: string, errorElement: HTMLElement | null): Promise<void> {
	try {
		sessionStorage.setItem("authToken", token);

		await refreshStoredUserProfile(token);

		await webSocketService.connect();
		router.navigate(redirect);
	} catch (error) {
		console.error("OAuth callback failed", error);
		sessionStorage.removeItem("authToken");
		setStoredUser(null);
		if (errorElement) {
			const details = error instanceof Error ? error.message : String(error);
			errorElement.textContent = `${t("auth.oauth.failed")}` + (details ? ` ${t("auth.oauth.errorPrefix")} ${details}` : "");
		}
	}
}

export function renderOAuthCallbackPage():void {
	const app = document.getElementById("app");
	if (!app)
		return;

	app.innerHTML = `
                <section class="oauth-callback">
                        <h2>${t("auth.login.title")}</h2>
                        <p id="oauthStatus">${t("auth.oauth.redirecting")}</p>
                        <p id="oauthCallbackError" class="error"></p>
                </section>
        `;

	const params = new URLSearchParams(window.location.search);
	const statusElement = document.getElementById("oauthStatus");
	const token = params.get("token");
	const errorKey = params.get("error");
	const code = params.get("code");
	const state = params.get("state");
	const redirectTarget = sanitizeRedirect(params.get("redirect"));
	const errorElement = document.getElementById("oauthCallbackError");
	const errorDetails = params.get("details");

	if (token && !errorKey) {
		window.history.replaceState({}, "", "/oauth/callback");
		void completeOAuthLogin(token, redirectTarget, errorElement);
		return;
	}

	if (errorKey) {
		if (statusElement)
			statusElement.textContent = t("auth.oauth.failed");
		window.history.replaceState({}, "", "/oauth/callback");
		if (errorElement) {
			const message = resolveErrorMessage(errorKey, "auth.oauth.failed");
			const details = errorDetails ? `${t("auth.oauth.errorPrefix")} ${errorDetails}` : "";
			errorElement.textContent = `${message} ${details}`.trim();
		}
		return;
	}

	if (code && state) {
		if (statusElement)
			statusElement.textContent = t("auth.oauth.redirecting");

		void (async () => {
			try {
				const response = await fetch("/api/auth/oauth/complete", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ code, state })
				});

				const payload = await response.json();
				if (!response.ok || !payload || typeof payload !== "object" || typeof payload.token !== "string") {
					const message = resolveErrorMessage(payload?.error, "auth.oauth.failed");
					const details = typeof payload?.details === "string" && payload.details.length > 0
						? `${t("auth.oauth.errorPrefix")} ${payload.details}`
						: "";
					if (errorElement)
						errorElement.textContent = `${message} ${details}`.trim();
					if (statusElement)
						statusElement.textContent = t("auth.oauth.failed");
					window.history.replaceState({}, "", "/oauth/callback");
					return;
				}

				const target = sanitizeRedirect((payload.redirect as string | undefined) ?? redirectTarget);
				window.history.replaceState({}, "", "/oauth/callback");
				void completeOAuthLogin(payload.token, target, errorElement);
			} catch (err) {
				console.error("OAuth completion failed", err);
				window.history.replaceState({}, "", "/oauth/callback");
				if (errorElement) {
					const details = err instanceof Error ? err.message : String(err);
					const detailText = details ? `${t("auth.oauth.errorPrefix")} ${details}` : "";
					errorElement.textContent = `${t("auth.oauth.failed")} ${detailText}`.trim();
				}
				if (statusElement)
					statusElement.textContent = t("auth.oauth.failed");
			}
		})();
		return;
	}

	window.history.replaceState({}, "", "/oauth/callback");
	if (statusElement)
		statusElement.textContent = t("auth.oauth.failed");
	if (errorElement)
		errorElement.textContent = t("auth.oauth.failed");
}
