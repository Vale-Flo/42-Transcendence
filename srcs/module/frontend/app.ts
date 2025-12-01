// srcs/module/frontend/app.ts

import { router, type RouteHandler, type RouteParams } from "./router.js";
import { renderAboutPage } from "./components/AboutPage.js";
import { renderHomePage } from "./components/HomePage.js";
import { renderTournamentPage } from "./components/TournamentPage.js";
import { renderRegisterPage } from "./components/RegisterPage.js";
import { renderLoginPage } from "./components/LoginPage.js";
import { renderProfilePage, handleLogout } from "./components/ProfilePage.js";
import { initUserProfilePage } from "./components/UserProfilePage.js";
import { renderGamePage } from "./components/GamePage.js";
import { renderChatPage } from "./components/ChatPage.js";
import { renderOAuthCallbackPage } from "./components/OAuthCallbackPage.js";
import { renderStatsPage } from "./components/StatsPage.js";
import { renderMatchDetailPage } from './components/MatchDetailPage.js';
import { initLanguageSwitcher } from "./components/LanguageSwitcher.js";
import { applyTranslations, onLocaleChange } from "./services/i18n.js";
import webSocketService from "./services/WebSocketService.js";
import { GameInvitationService } from "./services/GameInvitationService.js";
import { showInvitationReceivedNotification } from "./components/ChatPage.js";
import { Navbar } from "./components/NavBar.js";
import { CURRENT_USER_UPDATED_EVENT, getCurrentUserAvatar, setStoredUser } from "./services/currentUser.js";

type RouteConfig = Record<string, RouteHandler>;

interface AppState {
	user: Record<string, unknown> | null;
	isAuthenticated: boolean;
	gameStats: {
		gamesPlayed: number;
		wins: number;
		losses: number;
	};
}

const routeConfig: RouteConfig = {
	"/": (_params?: RouteParams) => { renderHomePage(); },
	"/game": (_params?: RouteParams) => { renderGamePage(); },
	"/tournament": (_params?: RouteParams) => { renderTournamentPage(); },
	"/about": (_params?: RouteParams) => { renderAboutPage(); },
	"/login": (_params?: RouteParams) => { renderLoginPage(); },
	"/register": (_params?: RouteParams) => { renderRegisterPage(); },
	"/profile": (_params?: RouteParams) => { renderProfilePage(); },
	"/chat": (_params?: RouteParams) => { renderChatPage(); },
	"/oauth/callback": (_params?: RouteParams) => { renderOAuthCallbackPage(); },
	"/stats": (_params?: RouteParams) => { renderStatsPage(); },
	"/user-profile/:username": (_params?: RouteParams) => {
		const paramUsername = _params?.username?.trim();
		const storedUsername = sessionStorage.getItem('viewingProfileUsername') || "";
		const username = paramUsername && paramUsername.length > 0
			? paramUsername
			: storedUsername || "Unknown";
		if (username)
			sessionStorage.setItem('viewingProfileUsername', username);
		void initUserProfilePage(username);
	}
};

function makeComponent(component: () => string, elementId: string): void {
	const element = document.getElementById(elementId);
	if (!element) {
		console.warn(`Element with ID "${elementId}" not found.`);
		return;
	}
	element.innerHTML = component();
}

function setupDropdown(buttonId: string, menuId: string): void {
	const button = document.getElementById(buttonId);
	const menu = document.getElementById(menuId);
	if (!button || !menu) {
		console.warn(`Dropdown: missing element: ${buttonId}, ${menuId}`);
		return;
	}

	menu.style.display = "none";
	menu.classList.add("navbar-dropdown-panel");
	const setExpanded = (value: boolean) => {
		button.setAttribute("aria-expanded", value.toString());
		menu.classList.toggle("is-open", value);
	};

	button.addEventListener("click", event => {
		event.stopPropagation();
		const isOpen = menu.style.display === "block";
		if (isOpen) {
			menu.style.display = "none";
			setExpanded(false);
		} else {
			menu.style.display = "block";
			const buttonRect = button.getBoundingClientRect();
			menu.style.top = `${buttonRect.height + 10}px`;
			setExpanded(true);
		}
	});

	document.addEventListener("click", event => {
		const target = event.target as HTMLElement | null;
		if (!target)
			return;
		const clickedInsideButton = target.closest(`#${buttonId}`);
		const clickedInsideMenu = target.closest(`#${menuId}`);
		if (!clickedInsideButton && !clickedInsideMenu && menu.style.display === "block") {
			menu.style.display = "none";
			setExpanded(false);
		}
	});
}

function setupNavbarLogout(): void {
	const logoutButton = document.getElementById("navbarLogout") as HTMLButtonElement | null;
	if (!logoutButton)
		return;
	logoutButton.addEventListener("click", event => {
		event.preventDefault();
		handleLogout();
	});
}

const DEFAULT_NAVBAR_AVATAR = "/public/assets/unisex_avatar.png";

function updateNavbarAvatar(options: { cacheBust?: boolean } = {}): void {
	const avatarImg = document.getElementById("navbarProfileAvatar") as HTMLImageElement | null;
	if (!avatarImg)
		return;
	const fallback = avatarImg.dataset.fallback ?? DEFAULT_NAVBAR_AVATAR;
	const src = getCurrentUserAvatar({
		cacheBust: options.cacheBust ?? false,
		fallbackUrl: fallback
	}) ?? fallback;
	if (avatarImg.src !== src)
		avatarImg.src = src;
}

webSocketService.on("system", "authError", () => {
	window.sessionStorage.removeItem("authToken");
	setStoredUser(null);
	if (window.location.pathname !== "/login") {
		router.navigate("/login");
	}
});

webSocketService.on("system", "sessionConflict", () => {
	console.warn("[app] Session conflict detected, logging user out.");
	window.sessionStorage.removeItem("authToken");
	setStoredUser(null);
	if (window.location.pathname !== "/login") {
		router.navigate("/login");
	}
});

for (const [path, handler] of Object.entries(routeConfig)) {
	router.addRoute(path, handler);
}

router.onChange(() => {
	updateNavigation();
	applyTranslations();
});

const appState: AppState = {
	user: null,
	isAuthenticated: false,
	gameStats: {
		gamesPlayed: 0,
		wins: 0,
		losses: 0
	}
};

function handleNavigationClick(event: MouseEvent): void {
	const target = event.target as HTMLElement | null;
	const routeTarget = target?.closest<HTMLElement>("[data-route]");

	if (!routeTarget)
		return;

	if (routeTarget.tagName === "A" &&
		(event.ctrlKey || event.metaKey || event.button === 1))
		return;

	event.preventDefault();
	const attrRoute = routeTarget.getAttribute("data-route");
	const hrefRoute = routeTarget.getAttribute("href");
	const path = attrRoute && attrRoute.trim().length > 0 ? attrRoute : hrefRoute;
	if (!path || path.trim().length === 0)
		return;

	if (path === router.getCurrentRoute())
		return;

	const matchDetailMatch = path.match(/^\/stats\/match\/(\d+)$/);
	if (matchDetailMatch) {
		const matchId = matchDetailMatch[1];
		window.history.pushState({}, '', path);
		if (!matchId) {
			console.error("matchId is NULL");
			return;
		}
		renderMatchDetailPage(matchId);
		updateNavigation();
		return;
	}

	router.navigate(path);
}

function isAuthenticated(): boolean {
	return Boolean(window.sessionStorage.getItem("authToken"));
}

function setNavEntryVisibility(link: HTMLElement, visible: boolean): void {
	const container = link.closest("li") ?? link;
	container.style.display = visible ? "" : "none";
}

function updateNavigation(): void {
	updateNavbarAvatar();
	const navLinks = document.querySelectorAll<HTMLElement>("[data-route]");
	const currentPath = window.location.pathname;
	const authenticated = isAuthenticated();
	const logoutButton = document.getElementById("navbarLogout") as HTMLButtonElement | null;

	navLinks.forEach(link => {
		const attrRoute = link.getAttribute("data-route");
		const hrefRoute = link.getAttribute("href");
		const path = attrRoute && attrRoute.trim().length > 0 ? attrRoute : hrefRoute;

		if (path === "/login" || path === "/register") {
			setNavEntryVisibility(link, !authenticated);
		} else if (path === "/profile") {
			setNavEntryVisibility(link, authenticated);
		} else {
			setNavEntryVisibility(link, true);
		}

		if (path === currentPath)
			link.classList.add("active");
		else
			link.classList.remove("active");
	});

	if (logoutButton)
		logoutButton.style.display = authenticated ? "" : "none";
}

document.addEventListener("DOMContentLoaded", () => {
	makeComponent(Navbar, "navbar");
	setupNavbarLogout();
	setupDropdown("dd_profile_btn", "dd_profile_menu");
	setupDropdown("dd_mobile_btn", "dd_mobile_menu");
	updateNavbarAvatar();

	const token = window.sessionStorage.getItem("authToken");
	const searchParams = new URLSearchParams(window.location.search);

	if (window.location.pathname !== "/oauth/callback" && searchParams.has("state") && (searchParams.has("code") || searchParams.has("error"))) {
		const nextSearch = searchParams.toString();
		const target = nextSearch.length > 0 ? `/oauth/callback?${nextSearch}` : "/oauth/callback";
		window.history.replaceState({}, "", target);
	}

	applyTranslations();
	initLanguageSwitcher();
	window.addEventListener(CURRENT_USER_UPDATED_EVENT, () => updateNavbarAvatar({ cacheBust: true }));
	setupGameInvitationListeners();

    if (token) {
        // Validate token first to avoid WS "invalid signature" noise when stale
        fetch('/api/auth/profile', { headers: { Authorization: `Bearer ${token}` } })
            .then(async (res) => {
                if (!res.ok) throw new Error(`auth ${res.status}`);
                const payload = await res.json();
                if (payload?.user) {
                    setStoredUser(payload.user);
                }
                return webSocketService.connect();
            })
            .then(() => {
                console.log("WebSocket reconncted");
                appState.isAuthenticated = true;
                const user = window.sessionStorage.getItem("user");
                appState.user = user ? JSON.parse(user) as Record<string, unknown> : appState.user;
            })
            .catch(err => {
                console.warn("Startup auth validation failed:", err);
                window.sessionStorage.removeItem("authToken");
                setStoredUser(null);
                if (window.location.pathname !== "/login") {
                    router.navigate("/login");
                }
            });
    }

	document.addEventListener("click", handleNavigationClick);
	const currentPath = window.location.pathname;
	const matchDetailMatch = currentPath.match(/^\/stats\/match\/(\d+)$/);
	if (matchDetailMatch) {
		const matchId = matchDetailMatch[1];
		if (!matchId) {
			console.error("matchId is NULL");
			return;
		}
		renderMatchDetailPage(matchId);
		updateNavigation();
	} else {
		router.start();
	}
	updateNavigation();

	onLocaleChange(() => {
		applyTranslations();
		updateNavigation();
		const currentRoute = router.getCurrentRoute();
		router.navigate(currentRoute);
	});
});

function setupGameInvitationListeners(): void {
	const gameInvitationService = GameInvitationService.getInstance();

	// Listener pour les invitations reçues -> affiche la notification popup
	gameInvitationService.onInvitationReceived((data) => {
		showInvitationReceivedNotification(data.invitation);
	});

	// Listener pour les acceptations -> gere la redirection vers /game
	gameInvitationService.onInvitationAccepted((data) => {
		if (data.invitation.room_id) {
			const userStr = sessionStorage.getItem('user');
			const currentUserId = userStr ? JSON.parse(userStr).id : null;

			// Inviter = Player 1, Invitee = Player 2
			const playerNumber = currentUserId === data.invitation.inviter_id ? 1 : 2;
			sessionStorage.setItem('pendingGameInvitation', JSON.stringify({
				roomId: data.invitation.room_id,
				playerNumber: playerNumber
			}));

			setTimeout(() => {
				router.navigate('/game');
			}, 500);
		}
	});

	// Enregistrer les handlers WebSocket
	gameInvitationService.setupListeners();
}

window.addEventListener("popstate", updateNavigation);

window.addEventListener("popstate", () => {
	const currentPath = window.location.pathname;

	// Handle match detail routes on browser back/forward
	const matchDetailMatch = currentPath.match(/^\/stats\/match\/(\d+)$/);
	if (matchDetailMatch) {
		const matchId = matchDetailMatch[1];
		if (!matchId) {
			console.error("matchId is NULL");
			return;
		}
		renderMatchDetailPage(matchId);
		updateNavigation();
		return;
	}

	updateNavigation();
});
