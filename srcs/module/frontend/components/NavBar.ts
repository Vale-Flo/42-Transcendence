import { t } from "../services/i18n.js";

export function Navbar(): string {
	return /*html*/`
		<nav class="navbar">
			<div class="navbar-inner">
				<div class="navbar-left">
					<div class="navbar-mobile-toggle">
						<button id="dd_mobile_btn" type="button" class="navbar-mobile-toggle-button" aria-expanded="false">
							<span class="sr-only">Open main menu</span>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" class="navbar-mobile-icon" data-open-icon>
								<path d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" class="navbar-mobile-icon" data-close-icon>
								<path d="M6 18 18 6M6 6l12 12" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						</button>
						<div id="dd_mobile_menu" class="navbar-mobile-menu" aria-labelledby="dd_mobile_btn">
							<div class="navbar-mobile-links">
								<a href="/" class="navbar-mobile-link" data-route data-i18n="nav.home">Home</a>
								<a href="/game" class="navbar-mobile-link" data-route data-i18n="nav.play">Play</a>
								<a href="/stats" class="navbar-mobile-link" data-route data-i18n="nav.stats">Statistics</a>
								<a href="/chat" class="navbar-mobile-link" data-route data-i18n="nav.chat">Chats</a>
								<a href="/tournament" class="navbar-mobile-link" data-route data-i18n="nav.tournament">Tournament</a>
							</div>
						</div>
					</div>

					<div class="navbar-logo">
						<img src="../public/assets/joystick.png" alt="logo" />
					</div>

					<div class="navbar-links">
						<a href="/" class="navbar-link" data-route data-i18n="nav.home">Home</a>
						<a href="/game" class="navbar-link" data-route data-i18n="nav.play">Play</a>
						<a href="/stats" class="navbar-link" data-route data-i18n="nav.stats">Statistics</a>
						<a href="/chat" class="navbar-link" data-route data-i18n="nav.chat">Chats</a>
						<a href="/tournament" class="navbar-link" data-route data-i18n="nav.tournament">Tournament</a>
					</div>
				</div>

				<div class="navbar-actions">
					<div class="navbar-language">
						<div id="languageSwitcher" class="language-switcher">
							<label for="language-select" data-i18n="common.languageLabel"></label>
						</div>
					</div>

					<div class="navbar-profile">
						<button id="dd_profile_btn" type="button" class="navbar-profile-button" aria-expanded="false">
							<img id="navbarProfileAvatar" src="/public/assets/unisex_avatar.png" data-fallback="/public/assets/unisex_avatar.png" alt="pic" class="navbar-profile-avatar" />
						</button>
						<div id="dd_profile_menu" class="navbar-dropdown navbar-profile-menu" aria-labelledby="dd_profile_btn">
							<div class="navbar-dropdown-body">
								<a href="/about" class="navbar-dropdown-link" data-route data-i18n="nav.about">${t("nav.about")}</a>
								<a href="/login" class="navbar-dropdown-link" data-route data-i18n="nav.login">${t("nav.login")}</a>
								<a href="/register" class="navbar-dropdown-link" data-route data-i18n="nav.register">${t("nav.register")}</a>
								<a href="/profile" class="navbar-dropdown-link" data-route data-i18n="nav.profile">${t("nav.profile")}</a>
								<button type="button" id="navbarLogout" class="navbar-dropdown-link" data-i18n="profile.logout">${t("profile.logout")}</button>
							</div>
						</div>
					</div>
				</div>
			</div>
		</nav>
	`;
}
