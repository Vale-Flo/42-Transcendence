// srcs/module/frontend/components/AboutPage.ts

import { t } from "../services/i18n.js";

export function renderAboutPage() {
	try {
		const app = window.document.getElementById("app");
		if (!app)
			throw new Error("app is NULL !!");
		app.innerHTML = `
		<section class="about-page">
			<div class="about-card about-hero">
				<p class="about-eyebrow">${t("about.title")}</p>
				<h2>${t("about.project.heading")}</h2>
				<p>${t("about.project.description")}</p>
			</div>
			<div class="about-grid">
				<div class="about-card">
					<h3>${t("about.tech.heading")}</h3>
					<ul class="about-tech-list">
						<li>${t("about.tech.canvas")}</li>
						<li>${t("about.tech.javascript")}</li>
						<li>${t("about.tech.css")}</li>
						<li>${t("about.tech.spa")}</li>
					</ul>
				</div>

				<div class="about-card about-features">
					<h3>${t("about.features.heading")}</h3>
					<div class="about-features-grid">
						<div class="about-feature">
							<h4>${t("about.features.cards.game.title")}</h4>
							<p>${t("about.features.cards.game.description")}</p>
						</div>
						<div class="about-feature">
							<h4>${t("about.features.cards.multiplayer.title")}</h4>
							<p>${t("about.features.cards.multiplayer.description")}</p>
						</div>
						<div class="about-feature">
							<h4>${t("about.features.cards.stats.title")}</h4>
							<p>${t("about.features.cards.stats.description")}</p>
						</div>
						<div class="about-feature">
							<h4>${t("about.features.cards.leaderboards.title")}</h4>
							<p>${t("about.features.cards.leaderboards.description")}</p>
						</div>
					</div>
				</div>

				<div class="about-card">
					<h3>${t("about.contact.heading")}</h3>
					<p>${t("about.contact.description")}</p>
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
