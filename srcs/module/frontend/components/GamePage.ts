// srcs/module/frontend/components/GamePage.ts

import { router } from "../router.js";
import { GamePageUI } from "../game/GamePageUI.js";
import { GameRenderer } from "../game/GameRenderer.js";
import { LocalGameManager } from "../game/LocalGameManager.js";
import { OnlineGameHandlers } from "../game/OnlineGameHandlers.js";
import webSocketService from "../services/WebSocketService.js";
import { t } from "../services/i18n.js";

type SessionState = {
	currentRoomId: string | null;
	playerNumber: number | null;
};

const gameState: SessionState = {
	currentRoomId: null,
	playerNumber: null
};

interface PendingGameInvitationPayload {
	roomId: string;
	playerNumber?: number | null;
}

const ACTIVE_GAME_SESSION_KEY = "activeGameSession";

function consumePendingGameInvitation(): PendingGameInvitationPayload | null {
	if (typeof window === "undefined")
		return null;

	const raw = window.sessionStorage.getItem("pendingGameInvitation");
	if (!raw)
		return null;

	window.sessionStorage.removeItem("pendingGameInvitation");

	try {
		const parsed = JSON.parse(raw) as Partial<PendingGameInvitationPayload>;
		if (!parsed || typeof parsed.roomId !== "string" || parsed.roomId.length === 0)
			return null;

	return {
		roomId: parsed.roomId,
		playerNumber: typeof parsed.playerNumber === "number" ? parsed.playerNumber : null
	};
	} catch (error) {
		console.error("[GamePage] Failed to parse pendingGameInvitation payload:", error);
		return null;
	}
}

function storeActiveGameSession(session: PendingGameInvitationPayload): void {
	if (typeof window === "undefined")
		return;
	try {
		window.sessionStorage.setItem(ACTIVE_GAME_SESSION_KEY, JSON.stringify(session));
	} catch (error) {
		console.error("[GamePage] Failed to persist active game session:", error);
	}
}

function getActiveGameSession(): PendingGameInvitationPayload | null {
	if (typeof window === "undefined")
		return null;
	const raw = window.sessionStorage.getItem(ACTIVE_GAME_SESSION_KEY);
	if (!raw)
		return null;
	try {
		const parsed = JSON.parse(raw) as Partial<PendingGameInvitationPayload>;
		if (!parsed || typeof parsed.roomId !== "string" || parsed.roomId.length === 0)
			return null;
		return {
			roomId: parsed.roomId,
			playerNumber: typeof parsed.playerNumber === "number" ? parsed.playerNumber : null
		};
	} catch (error) {
		console.error("[GamePage] Failed to parse active game session payload:", error);
		return null;
	}
}

function clearActiveGameSession(): void {
	if (typeof window === "undefined")
		return;
	window.sessionStorage.removeItem(ACTIVE_GAME_SESSION_KEY);
}

function cleanupGamePage(): void
{
	if (localGameManager?.isGameRunning) {
		localGameManager.stop();
	}
	if (onlineGameHandlers?.checkRunning) {
		onlineGameHandlers.unregister();
	}
	if (gameState.currentRoomId) {
		console.log(`[GamePage] Leaving room ${gameState.currentRoomId}`);
		onlineGameHandlers?.markPendingLeave("navigation");
		webSocketService.send("game", "leaveGame", {
			roomId: gameState.currentRoomId
		});
		gameState.currentRoomId = null;
		gameState.playerNumber = null;
	}
	clearActiveGameSession();
	GamePageUI.resetOnlineControls();
}

let renderer: GameRenderer | null = null;
let localGameManager: LocalGameManager | null = null;
let onlineGameHandlers: OnlineGameHandlers | null = null;

export function renderGamePage(): void {
	try {
		const app = window.document.getElementById("app");
		if (!app)
			throw new Error("app is NULL !!");

		app.innerHTML = /*html*/ `
			<section class="game">
				<div class="game-header">
					<!--
					<button id="btnBack" class="btn-back cursor-pointer rounded p-2 m-1 bg-gray-800 text-white" type="button">${t("common.back")}</button>
					-->
					<h2 class="game-title">${t("game.title")}</h2>

					<!-- Sélection du mode de jeu -->
					<div class="game-mode-selector">
						<button type="button" id="btnModeLocal1v1" class="btn-primary">${t("game.mode.local1v1")}</button>
						<button type="button" id="btnModeLocalAI" class="btn-secondary">${t("game.mode.localAI")}</button>
						<button type="button" id="btnModeOnline" class="btn-secondary">${t("game.mode.online")}</button>
					</div>

					<div class="game-instructions">
						<p id="gameStatus">${t("game.status.selectMode")}</p>
					</div>

					<!-- Contrôles pour le mode LOCAL -->
					<div id="localControls" style="display:none;">
						<div class="game-controls">
							<button id="startLocalGame" class="btn-primary">${t("game.local.start")}</button>
							<button id="resetLocalGame" class="btn-secondary">${t("game.local.reset")}</button>
						</div>
					</div>

					<!-- Contrôles pour le mode EN LIGNE -->
					<div id="onlineControls" style="display:none;">
						<!-- Contrôles du jeu -->
						<div class="game-controls">
							<button type="button" id="createGame" class="btn-primary">${t("game.online.create")}</button>
							<button type="button" id="listRooms" class="btn-secondary">${t("game.online.list")}</button>
							<button type="button" id="startGame" class="btn-primary" disabled>${t("game.online.start")}</button>
							<button type="button" id="resetGame" class="btn-secondary">${t("game.online.reset")}</button>
						</div>

						<!-- Liste des rooms disponibles -->
						<div id="roomsList" class="rooms-list" style="display:none;">
							<h3 class="rooms-list-title">${t("game.online.available")}</h3>
							<div id="roomsListContainer" class="rooms-list-content">
								<p>${t("game.online.loading")}</p>
							</div>
						</div>
					</div>

					<!--
					<div class="games-keys">
						<p>${t("game.controls.player1")}</p>
						<p id="player2Label">${t("game.controls.player2")}</p>
					</div>
					-->
				<div class="game-container">
					<div class="game-canvas-wrapper">
						<div class="game-legend">
							<!-- create a square with any character in it, put a special font style -->
							<p id="p1_ctrls">${t("game.controls.player1")}</p>
							<!-- create a square with any character in it, put a special font style -->
							<p id="p2_ctrls">${t("game.controls.player2")}</p>
						</div>
						<canvas id="gameCanvas" class="game-canvas"></canvas>
					</div>
				</div>
				<p class="game-notice">${t("game.notice")}</p>
			</section>
	`;
	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		} else {
			console.error("Non-Error exception caught");
		}
		return;
	}

	const canvas = window.document.getElementById("gameCanvas") as HTMLCanvasElement | null;
	if (!canvas)
		throw new Error("gameCanvas is NULL !");
	router.registerCleanup("/game", () => {
		cleanupGamePage();
	});
	renderer = new GameRenderer(canvas);
	localGameManager = new LocalGameManager(renderer);
	onlineGameHandlers = new OnlineGameHandlers(renderer, gameState);
	gameState.currentRoomId = null;
	gameState.playerNumber = null;

	initPongGame();
}

function initPongGame(): void {
	try {
	const manager = localGameManager;
	const handlers = onlineGameHandlers;
	if (!manager || !handlers)
		throw new Error("Game services are not initialized !");

	const pendingInvitation = consumePendingGameInvitation();
	const activeSession = getActiveGameSession();
	const hasAuthToken = Boolean(window.sessionStorage.getItem("authToken"));

	// État global de la page
	let currentMode: "online" | "local1v1" | "localAI" | null = null;

		const switchToOnlineMode = () => {
			if (currentMode === "online") {
				console.info("Already in online mode")
				return;
			}
			console.info("Switched to online mode")
			if (manager.isGameRunning)
				manager.stop();

			manager.init();
			manager.disableAI();
			if (!webSocketService.getIsConnected) {
				GamePageUI.updateStatus(t("game.status.notConnected"));
				setTimeout(() => router.navigate("/login"), 2000);
				return;
			}

			GamePageUI.showOnlineControls();
			if (!handlers.checkRunning)
				handlers.register();

			if (!gameState.currentRoomId)
				GamePageUI.resetOnlineControls();
			GamePageUI.updateStatus(t("game.status.onlineReady"));
			currentMode = "online";
		};

		// Configuration du mode local 1v1
		const switchToLocal1v1 = () => {
            if (currentMode === "local1v1") return;

            if (handlers.checkRunning) handlers.unregister();
            if (gameState.currentRoomId) {
                handlers.markPendingLeave("modeSwitch");
                webSocketService.send("game", "leaveGame", { roomId: gameState.currentRoomId });
                gameState.currentRoomId = null;
                gameState.playerNumber = null;
            }

            GamePageUI.resetOnlineControls();
            GamePageUI.showLocalControls();

			if (manager.isGameRunning)
				manager.stop();
            manager.init();
            manager.disableAI();

            const player2Label = document.getElementById("player2Label");
            if (player2Label) player2Label.textContent = t("game.controls.player2");

            GamePageUI.setupLocalActions(manager);
            GamePageUI.updateStatus(t("game.status.local1v1Ready"));
            currentMode = "local1v1";
			clearActiveGameSession();
        };

		/* AI by Valeria */
        const switchToLocalAI = () => {
            if (currentMode === "localAI") return;

            if (handlers.checkRunning) handlers.unregister();
            if (gameState.currentRoomId) {
                handlers.markPendingLeave("modeSwitch");
                webSocketService.send("game", "leaveGame", { roomId: gameState.currentRoomId });
                gameState.currentRoomId = null;
                gameState.playerNumber = null;
            }

            GamePageUI.resetOnlineControls();
            GamePageUI.showLocalControls();

			if (manager.isGameRunning)
				manager.stop();
			// manager.enableAI("medium");
            manager.init();
            manager.enableAI("medium");

            const player2Label = document.getElementById("player2Label");
            if (player2Label) player2Label.textContent = t("game.controls.ai");

            // GamePageUI.setupLocalActions(manager);
            GamePageUI.updateStatus(t("game.status.localAIReady"));
            currentMode = "localAI";
			clearActiveGameSession();
        };
		const btnModeLocal1v1 = document.getElementById("btnModeLocal1v1");
        const btnModeLocalAI = document.getElementById("btnModeLocalAI");
        const btnModeOnline = document.getElementById("btnModeOnline");

		const p1 = document.getElementById("p1_ctrls");
		const p2 = document.getElementById("p2_ctrls");

        if (!btnModeLocal1v1 || !btnModeLocalAI || !btnModeOnline) {
            throw new Error("Missing mode buttons!");
        }

		if (!p1 || !p2) {
            throw new Error("Error display controls!");
        }

        //     btnModeLocal1v1.className = "btn-primary";
        //     btnModeLocalAI.className = "btn-secondary";
        //     btnModeOnline.className = "btn-secondary";

		btnModeLocal1v1.addEventListener("click", () => {
            console.log("Activation du mode local 1v1");
			btnModeLocal1v1.classList.remove("btn-secondary");
            btnModeLocal1v1.classList.add("btn-primary");
			btnModeLocalAI.classList.remove("btn-primary");
            btnModeLocalAI.classList.add("btn-secondary");
			btnModeOnline.classList.remove("btn-primary");
            btnModeOnline.classList.add("btn-secondary");
			p1.style.display = "block";
			p2.style.display = "block";
            switchToLocal1v1();
        });

        //     btnModeLocal1v1.className = "btn-secondary";
        //     btnModeLocalAI.className = "btn-primary";
        //     btnModeOnline.className = "btn-secondary";

		btnModeLocalAI.addEventListener("click", () => {
            console.log("Activation du mode local vs IA");
            btnModeLocal1v1.classList.remove("btn-primary");
            btnModeLocal1v1.classList.add("btn-secondary");
			btnModeLocalAI.classList.remove("btn-secondary");
            btnModeLocalAI.classList.add("btn-primary");
			btnModeOnline.classList.remove("btn-primary");
            btnModeOnline.classList.add("btn-secondary");
			p1.style.display = "block";
			p2.style.display = "none";
            switchToLocalAI();
        });


        //     btnModeLocal1v1.className = "btn-secondary";
        //     btnModeLocalAI.className = "btn-secondary";
        //     btnModeOnline.className = "btn-primary";

		btnModeOnline.addEventListener("click", () => {
            console.log("Activation du mode en ligne");
			btnModeLocal1v1.classList.remove("btn-primary");
            btnModeLocal1v1.classList.add("btn-secondary");
			btnModeLocalAI.classList.remove("btn-primary");
            btnModeLocalAI.classList.add("btn-secondary");
			btnModeOnline.classList.remove("btn-secondary");
            btnModeOnline.classList.add("btn-primary");
			p1.style.display = "block";
			p2.style.display = "none";
            switchToOnlineMode();
        });

        // Iniciar en modo 1v1 por defecto
        handlers.createHandlers();
        GamePageUI.setupOnlineActions();

	if (pendingInvitation && hasAuthToken) {
		btnModeLocal1v1.classList.remove("btn-primary");
		btnModeLocal1v1.classList.add("btn-secondary");
		btnModeLocalAI.classList.remove("btn-primary");
		btnModeLocalAI.classList.add("btn-secondary");
		btnModeOnline.classList.remove("btn-secondary");
		btnModeOnline.classList.add("btn-primary");

		switchToOnlineMode();

			gameState.currentRoomId = pendingInvitation.roomId;
			gameState.playerNumber = pendingInvitation.playerNumber ?? null;

		const handlerFns = handlers.getHandlers();
		if (handlerFns) {
			handlerFns.gameCreated({
				roomId: pendingInvitation.roomId,
				playerNumber: pendingInvitation.playerNumber ?? 1
			});
			handlerFns.playerJoined({
				roomId: pendingInvitation.roomId,
				playerNumber: pendingInvitation.playerNumber ?? 1,
				playersCount: 2
			});
		}

		GamePageUI.setOnlineControlState({ canCreate: false });

		storeActiveGameSession({
			roomId: pendingInvitation.roomId,
			playerNumber: pendingInvitation.playerNumber ?? 1
		});
	} else if (activeSession && hasAuthToken) {
		btnModeLocal1v1.classList.remove("btn-primary");
		btnModeLocal1v1.classList.add("btn-secondary");
		btnModeLocalAI.classList.remove("btn-primary");
		btnModeLocalAI.classList.add("btn-secondary");
		btnModeOnline.classList.remove("btn-secondary");
		btnModeOnline.classList.add("btn-primary");

		switchToOnlineMode();

		gameState.currentRoomId = activeSession.roomId;
		gameState.playerNumber = activeSession.playerNumber ?? null;

		const handlerFns = handlers.getHandlers();
		if (handlerFns) {
			handlerFns.gameCreated({
				roomId: activeSession.roomId,
				playerNumber: activeSession.playerNumber ?? 1
			});
			handlerFns.playerJoined({
				roomId: activeSession.roomId,
				playerNumber: activeSession.playerNumber ?? 1,
				playersCount: 2
			});
		}

		GamePageUI.setOnlineControlState({ canCreate: false });
	} else {
		btnModeLocal1v1.classList.remove("btn-secondary");
		btnModeLocal1v1.classList.add("btn-primary");
		btnModeLocalAI.classList.remove("btn-primary");
		btnModeLocalAI.classList.add("btn-secondary");
		btnModeOnline.classList.remove("btn-primary");
		btnModeOnline.classList.add("btn-secondary");
		switchToLocal1v1();
		clearActiveGameSession();
	}
		/* End of AI by Valeria */

	} catch (e) {
		if (e instanceof Error)
			console.error(e.message);
		else
			console.error("Non-Error exception caught");
	}
}
