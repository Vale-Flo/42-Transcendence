// srcs/module/frontend/components/HomePage.ts

import { t } from "../services/i18n.js";

export function renderHomePage() {
	try {
		const app = window.document.getElementById("app");
		if (!app)
			throw new Error("app is NULL !!");
		app.innerHTML = /*html*/ `
		<section class="home">
			<div>
				<h2 class="home-heading">${t("home.title")}</h2>
				<p class="home-subheading">${t("home.subtitle")}</p>
			</div>
			<div class="home-actions">
				<button
					id="start_btn"
					data-route="/game"
					type="button"
					class="home-play-button">
					${t("home.playNow")}
				</button>
			</div>
			<div class="features">
				<h3>${t("home.features.title")}</h3>
				<div class="features-list">
					<div class="feature-chip" role="presentation">${t("home.features.multiplayer")}</div>
					<div class="feature-chip" role="presentation">${t("home.features.profiles")}</div>
					<div class="feature-chip" role="presentation">${t("home.features.rankings")}</div>
					<div class="feature-chip" role="presentation">${t("home.features.chat")}</div>
				</div>
			</div>
		</section>
	`;
	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		} else {
			console.error("Non-Error exception caught");
		}
	}
}
