// srcs/module/frontend/components/RegisterPage.ts

import { router } from "../router.js";
import webSocketService from "../services/WebSocketService.js";
import { t } from "../services/i18n.js";
import { resolveErrorMessage } from "../services/errorMessages.js";
import { setStoredUser } from "../services/currentUser.js";

async function handleRegisterSubmit(event: SubmitEvent) {
	try {
		event.preventDefault();

		const usernameInput = window.document.getElementById('username') as HTMLInputElement;
		const emailInput = window.document.getElementById('email') as HTMLInputElement;
		const passwordInput = window.document.getElementById('password') as HTMLInputElement;
		const confirmPasswordInput = window.document.getElementById('confirmPassword') as HTMLInputElement;
		const avatarInput = window.document.getElementById('avatar') as HTMLInputElement | null;
		const errorMsg = window.document.getElementById("error-message");
		if (!usernameInput || !emailInput || !passwordInput || !confirmPasswordInput || !errorMsg)
			throw new Error("RgisterForm lacks appropriate sections !");
		const username = usernameInput?.value?.trim() ?? "";
		const email = emailInput?.value;
		const password = passwordInput?.value;
		const confirmPassword = confirmPasswordInput?.value;

		// Validation côté client
		if (username.length < 3) {
			errorMsg.textContent = t("auth.error.usernameInvalid");
			return;
		}

		if (password !== confirmPassword) {
			errorMsg.textContent = t("auth.error.passwordMismatch");
			return;
		}

		if (password.length < 6) {
			errorMsg.textContent = t("auth.error.passwordLength");
			return;
		}

		if (password.length > 30) {
			errorMsg.textContent = t("auto.error.passwordLength2");
			return;
		}

		const formData = new FormData();
		formData.append('username', username);
		formData.append('email', email);
		formData.append('password', password);
		if (avatarInput?.files?.[0])
			formData.append('avatar', avatarInput.files[0]);

		const response = await fetch('/api/auth/register', {
			method: 'POST',
			body: formData
		});

		const data = await response.json();

		if (!response.ok) {
			errorMsg.textContent = resolveErrorMessage(data.error, "auth.register.error");
			return;
		}

		// Stocke le token et user
		sessionStorage.setItem('authToken', data.token);
		setStoredUser(data.user);

		console.log('Registered:', data.user);

		// Connexion WebSocket
		await webSocketService.connect();
		console.log('WebSocket initialized');

		router.navigate('/');

	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		}
		else {
			console.error('Error:', e);
			const errorMsg = window.document.getElementById('error message');
			if (errorMsg)
				errorMsg.textContent = t("auth.error.serverConnection");
		}
	}
}

function handleLoginLinkClick(event: MouseEvent) {
	event.preventDefault();
	router.navigate('/login');
}

export function renderRegisterPage() {
	try {
		const token = window.sessionStorage.getItem('authToken');
		if (token) {
			router.navigate('/');
			return;
		}

		const app = window.document.getElementById("app");
		if (!app)
			throw new Error("app is NULL !!");

		app.innerHTML = /*html*/`
		<section class="register-page">
			<div class="register-card">
				<div class="register-header">
					<h2>${t("auth.register.title")}</h2>
				</div>

				<form id="registerForm" class="register-form">
					<div class="register-field">
						<label for="username">${t("auth.usernameLabel")}</label>
						<input type="text" id="username" class="form-input" required autocomplete="off" minlength="3" />
					</div>

					<div class="register-field">
						<label for="email">${t("auth.emailLabel")}</label>
						<input type="email" id="email" class="form-input" required autocomplete="off" />
					</div>

					<div class="register-field">
						<label for="password">${t("auth.passwordLabel")}</label>
						<input type="password" id="password" class="form-input" required autocomplete="off" />
					</div>

					<div class="register-field">
						<label for="confirmPassword">${t("auth.passwordConfirmLabel")}</label>
						<input type="password" id="confirmPassword" class="form-input" required autocomplete="off" />
					</div>

					<div class="register-field register-avatar">
						<label for="avatar">${t("auth.avatarLabel")}</label>
						<input type="file" id="avatar" class="form-input" accept="image/*" />
						<p class="register-hint">${t("auth.avatarOptional")}</p>
					</div>

					<div class="register-actions">
						<button type="submit" class="btn-primary register-submit">${t("auth.register.submit")}</button>
					</div>

					<p id="error-message" class="error register-error"></p>
				</form>

				<p class="register-login-link">${t("auth.register.hasAccount")} <a href="#" id="linkLogin" class="link-button">${t("auth.register.goLogin")}</a></p>
			</div>
		</section>
	`;

		const registerForm = window.document.getElementById("registerForm");
		const linkLogin = window.document.getElementById("linkLogin");
		if (!registerForm || !linkLogin)
			throw new Error(!registerForm ? "registerForm" : "linkLogin" + " is NULL !!");
		registerForm.addEventListener('submit', handleRegisterSubmit);
		linkLogin.addEventListener('click', handleLoginLinkClick);
	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		} else {
			console.error("Non-Error exception caught");
		}
	}
}
