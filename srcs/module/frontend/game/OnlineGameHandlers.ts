// srcs/module/frontend/game/OnlineGameHandlers.ts

import webSocketService from "../services/WebSocketService.js";
import { t } from "../services/i18n.js";
import type { GameRenderer } from "./GameRenderer.js";
import type { gameState as RemoteGameState } from "./LocalGame.js";
type OnlineSessionState = {
	currentRoomId: string | null;
	playerNumber: number | null;
};

type LocalizedMessage = {
	message?: string;
	messageKey?: string;
	level?: "info" | "warning" | "error";
};

type GameStateMessage = {
	state: RemoteGameState;
};

type GameCreatedMessage = {
	roomId: string;
	playerNumber: number;
};

type PlayerJoinedMessage = GameCreatedMessage & {
	playersCount: number;
};

type ErrorMessage = LocalizedMessage;

type OpponentDisconnectedMessage = LocalizedMessage;

type GameStartedMessage = LocalizedMessage;

type RoomSummary = {
	roomId: string;
	playersCount: number;
	isStarted: boolean;
};

type RoomsListMessage = {
	rooms?: RoomSummary[] | null;
};

type LeftRoomMessage = {
	roomId: string;
};

type GameResetMessage = {
	playersCount: number;
};

type LeftRoomReason = "modeSwitch" | "opponentDisconnect" | "navigation" | "manual";

type Handlers = {
	gameState: (data: GameStateMessage) => void;
	gameCreated: (data: GameCreatedMessage) => void;
	playerJoined: (data: PlayerJoinedMessage) => void;
	error: (data: ErrorMessage) => void;
	opponentDisconnected: (data: OpponentDisconnectedMessage) => void;
	roomsList: (data: RoomsListMessage) => void;
	leftRoom: (data: LeftRoomMessage) => void;
	gameReset: (data: GameResetMessage) => void;
	gameStarted: (data: GameStartedMessage) => void;
	keyDown: (event: KeyboardEvent) => void;
	keyUp: (event: KeyboardEvent) => void;
};

const GAME_KEYS = new Set(["w", "s", "o", "l"]);

export class OnlineGameHandlers {
	private renderer: GameRenderer;
	private gameState: OnlineSessionState;
	private handlers: Handlers | null = null;
	private isRunning: boolean = false;
	private lastStatus: { message: string; level: "info" | "warning" | "error" } | null = null;
	private pendingLeftRoomReason: LeftRoomReason | null = null;
	private suppressNextResetStatus = false;
	private playersReady: boolean = false;
	private awaitingAutoReset: boolean = false;
	private autoResetTimer: number | null = null;

	constructor(renderer: GameRenderer, gameState: OnlineSessionState) {
		this.renderer = renderer;
		this.gameState = gameState;
		this.isRunning = false;
	}

	private scheduleAutoReset(): void {
		if (this.awaitingAutoReset || this.autoResetTimer !== null)
			return;
		this.awaitingAutoReset = true;
		this.autoResetTimer = window.setTimeout(() => {
			this.autoResetTimer = null;
			if (!this.awaitingAutoReset)
				return;
			webSocketService.send("game", "reset");
		}, 10000);
	}

	private cancelAutoReset(): void {
		if (this.autoResetTimer !== null) {
			window.clearTimeout(this.autoResetTimer);
			this.autoResetTimer = null;
		}
		this.awaitingAutoReset = false;
	}

	createHandlers(): Handlers {
		const handlers: Handlers = {
			gameState: this.createGameStateHandler(),
			gameCreated: this.createGameCreatedHandler(),
			playerJoined: this.createPlayerJoinedHandler(),
			error: this.createErrorHandler(),
			opponentDisconnected: this.createOpponentDisconnectedHandler(),
			gameStarted: this.createGameStartedHandler(),
			roomsList: this.createRoomsListHandler(),
			leftRoom: this.createLeftRoomHandler(),
			gameReset: this.createGameResetHandler(),
			keyDown: this.createKeyDownHandler(),
			keyUp: this.createKeyUpHandler()
		};

		this.handlers = handlers;
		return handlers;
	}

	private createGameStateHandler(): (data: GameStateMessage) => void {
		let gameStarted = false;

		return (data: GameStateMessage) => {
			this.renderer.render(data.state);

			const quitBtn = document.getElementById('quitGame') as HTMLButtonElement;

			if (!gameStarted && data.state.ball) {
				gameStarted = true;
				if (quitBtn) quitBtn.disabled = true;
			}

			if (data.state.gameOver && gameStarted) {
				gameStarted = false; // Reset pour le prochain round
				if (quitBtn) quitBtn.disabled = false;
				this.scheduleAutoReset();
			}
		};
	}

	private resolveMessage(data: LocalizedMessage | undefined, fallbackKey: string = "game.notifications.unexpectedError"): string {
		if (data?.messageKey) {
			const translated = t(data.messageKey);
			if (translated && translated !== data.messageKey)
				return translated;
		}

		if (data?.message)
			return data.message;

		return fallbackKey ? t(fallbackKey) : "";
	}

	private showStatusMessage(message: string, level: "info" | "warning" | "error" = "info"): void {
		const status = document.getElementById("gameStatus");
		if (!status)
			return;

		if (this.lastStatus && this.lastStatus.message === message && this.lastStatus.level === level)
			return;

		let prefix = "";
		switch (level) {
			case "error":
				prefix = t("game.status.errorPrefix");
				break;
			case "warning":
				prefix = "⚠️ ";
				break;
			default:
				prefix = "";
		}

		const display = `${prefix}${message}`.trim();
		status.textContent = display;
		status.dataset.statusLevel = level;
		this.lastStatus = { message, level };
	}

	private createGameCreatedHandler(): (data: GameCreatedMessage) => void {
		return (data: GameCreatedMessage) => {
			this.cancelAutoReset();
			this.gameState.currentRoomId = data.roomId;
			this.gameState.playerNumber = data.playerNumber;
			this.playersReady = false;

			const message = `${t("game.status.matchCreated")} ${data.playerNumber}`;
			this.showStatusMessage(message, "info");

			const startBtn = document.getElementById("startGame");
			if (startBtn instanceof HTMLButtonElement)
				startBtn.disabled = true;

			const createBtn = document.getElementById("createGame");
			if (createBtn instanceof HTMLButtonElement)
				createBtn.disabled = true;

			const roomsList = document.getElementById("roomsList");
			if (roomsList instanceof HTMLElement)
				roomsList.style.display = "none";

			console.log("Room created:", data.roomId);
		};
	}

	private createPlayerJoinedHandler(): (data: PlayerJoinedMessage) => void {
		return (data: PlayerJoinedMessage) => {
			const previousRoomId = this.gameState.currentRoomId;
			this.gameState.currentRoomId = data.roomId;
			if (!this.gameState.playerNumber || previousRoomId !== data.roomId)
				this.gameState.playerNumber = data.playerNumber;

			const message = `${data.playersCount}/2 ${t("game.status.playersConnected")} ${t("game.status.youArePlayer")} ${this.gameState.playerNumber ?? data.playerNumber}`;
			this.showStatusMessage(message, "info");

			const startBtn = document.getElementById("startGame");
			this.playersReady = data.playersCount >= 2;
			if (startBtn instanceof HTMLButtonElement)
				startBtn.disabled = !this.playersReady;

			const createBtn = document.getElementById("createGame");
			if (createBtn instanceof HTMLButtonElement)
				createBtn.disabled = true;

			const roomsList = document.getElementById("roomsList");
			if (roomsList instanceof HTMLElement && data.playersCount >= 2)
				roomsList.style.display = "none";

			console.log(`Player joined the room. Total: ${data.playersCount}`);
		};
	}

	private createErrorHandler(): (data: ErrorMessage) => void {
		return (data: ErrorMessage) => {
			const message = this.resolveMessage(data);
			console.warn("Game error:", message);
			this.showStatusMessage(message, data.level ?? "error");

			const createBtn = document.getElementById("createGame");
			if (createBtn instanceof HTMLButtonElement)
				createBtn.disabled = false;
		};
	}

	private createOpponentDisconnectedHandler(): (data: OpponentDisconnectedMessage) => void {
		return (data: OpponentDisconnectedMessage) => {
			const message = this.resolveMessage(data, "game.notifications.opponentDisconnected");
			console.info("Opponent disconnected:", message);
			this.showStatusMessage(message, data.level ?? "warning");
			this.renderer.renderIdleFrame();
			this.suppressNextResetStatus = true;

			const startBtn = document.getElementById("startGame");
			this.playersReady = false;
			if (startBtn instanceof HTMLButtonElement)
				startBtn.disabled = true;

			const createBtn = document.getElementById("createGame");
			if (createBtn instanceof HTMLButtonElement)
				createBtn.disabled = false;

			// Nettoyer l'état local (la room est déjà fermée côté backend)
			this.gameState.currentRoomId = null;
			this.gameState.playerNumber = null;
			this.cancelAutoReset();
		};
	}
	
	private createGameStartedHandler(): (data: GameStartedMessage) => void {
		return (data: GameStartedMessage) => {
			const message = this.resolveMessage(data, "game.notifications.gameStarted");
			this.showStatusMessage(message, data.level ?? "info");

			const startBtn = document.getElementById("startGame");
			if (startBtn instanceof HTMLButtonElement)
				startBtn.disabled = true;
		};
	}

	private createRoomsListHandler(): (data: RoomsListMessage) => void {
		return (data: RoomsListMessage) => {
			console.log("Rooms reçues:", data.rooms);

			const container = document.getElementById("roomsListContainer");
			if (!container)
				return;

			const rooms = Array.isArray(data.rooms) ? data.rooms : [];
			if (rooms.length === 0) {
				container.innerHTML = `<p>${t("game.online.noRooms")}</p>`;
				return;
			}

			const availableRooms = rooms.filter(room => room.playersCount < 2 && !room.isStarted);
			const joinableRooms = availableRooms.filter(room => room.roomId !== this.gameState.currentRoomId);

			if (joinableRooms.length === 0) {
				container.innerHTML = `<p>${t("game.online.noRooms")}</p>`;
				return;
			}

			container.innerHTML = /*html*/ `
				<ul style="list-style: none; padding: 0; margin: 0;">
					${joinableRooms.map(room => /*html*/ `
						<li style="margin: 10px 0; padding: 15px; border: 2px solid #e0e0e0; border-radius: 8px; background: white; color: black;">
							<strong>${t("game.online.roomLabel")}</strong> ${room.roomId.substring(5, 25)}...
							<br>
							<strong>${t("game.online.playersLabel")}</strong> ${room.playersCount}/2
							<br>
								<button
									class="btn-primary join-room-btn"
									type="button"
									data-room-id="${room.roomId}"
									style="margin-top: 10px; cursor: pointer;"
								>
								${t("game.online.join")}
							</button>
						</li>
					`).join("")}
				</ul>
				<button id="refreshRooms" class="btn-secondary" type="button">
					${t("game.online.refresh")}
				</button>
			`;

			const refreshBtn = document.getElementById("refreshRooms");
			if (refreshBtn instanceof HTMLButtonElement) {
				refreshBtn.addEventListener("click", () => {
					webSocketService.send("game", "listRooms");
				});
			}
		};
	}

	private createLeftRoomHandler(): (data: LeftRoomMessage) => void {
		return () => {
			const reason = this.pendingLeftRoomReason;
			this.pendingLeftRoomReason = null;

			this.gameState.currentRoomId = null;
			this.gameState.playerNumber = null;
			const shouldResetCanvas = reason !== "modeSwitch" && reason !== "navigation";
			this.cancelAutoReset();

			const roomsList = document.getElementById("roomsList");
			if (roomsList instanceof HTMLElement)
				roomsList.style.display = "none";

			const roomsListContainer = document.getElementById("roomsListContainer");
			if (roomsListContainer instanceof HTMLElement)
				roomsListContainer.innerHTML = `<p style="color: black;">${t("game.online.loading")}</p>`;

			const startBtn = document.getElementById("startGame");
			this.playersReady = false;
			if (startBtn instanceof HTMLButtonElement)
				startBtn.disabled = true;

			const createBtn = document.getElementById("createGame");
			if (createBtn instanceof HTMLButtonElement)
				createBtn.disabled = false;

			if (shouldResetCanvas) {
				this.renderer.renderIdleFrame();
			}

			if (reason === "modeSwitch" || reason === "navigation" || reason === "opponentDisconnect") {
				return;
			}

			if (reason === "manual") {
				this.showStatusMessage(t("game.status.leftRoom"), "info");
			}

		};
	}

	private createGameResetHandler(): (data: GameResetMessage) => void {
		return (data: GameResetMessage) => {
			if (!this.suppressNextResetStatus)
				this.showStatusMessage(t("game.status.reset"), "info");
			const startBtn = document.getElementById("startGame");
			this.playersReady = data.playersCount >= 2;
			this.cancelAutoReset();
			if (startBtn instanceof HTMLButtonElement)
				startBtn.disabled = !this.playersReady;

			const createBtn = document.getElementById("createGame");
			if (createBtn instanceof HTMLButtonElement)
				createBtn.disabled = true;
			this.renderer.renderIdleFrame();
			this.suppressNextResetStatus = false;
		};
	}

	private createKeyDownHandler(): (event: KeyboardEvent) => void {
		return (event: KeyboardEvent) => {
			const key = event.key.toLowerCase();
			if (GAME_KEYS.has(key)) {
				webSocketService.send("game", "keydown", { key });
			}
		};
	}

	private createKeyUpHandler(): (event: KeyboardEvent) => void {
		return (event: KeyboardEvent) => {
			const key = event.key.toLowerCase();
			if (GAME_KEYS.has(key)) {
				webSocketService.send("game", "keyup", { key });
			}
		};
	}

	register(): void {
		if (this.isRunning)
			return;
		if (!this.handlers)
			this.createHandlers();

		if (!this.handlers)
			return;

		const handlers = this.handlers;
		this.lastStatus = null;

		webSocketService.on<GameStateMessage>("game", "gameState", handlers.gameState);
		webSocketService.on<GameCreatedMessage>("game", "gameCreated", handlers.gameCreated);
		webSocketService.on<PlayerJoinedMessage>("game", "playerJoined", handlers.playerJoined);
		webSocketService.on<ErrorMessage>("game", "error", handlers.error);
		webSocketService.on<OpponentDisconnectedMessage>("game", "opponentDisconnected", handlers.opponentDisconnected);
		webSocketService.on<RoomsListMessage>("game", "roomsList", handlers.roomsList);
		webSocketService.on<GameStartedMessage>("game", "gameStarted", handlers.gameStarted);
		webSocketService.on<LeftRoomMessage>("game", "leftRoom", handlers.leftRoom);
		webSocketService.on<GameResetMessage>("game", "gameReset", handlers.gameReset);

		window.document.addEventListener("keydown", handlers.keyDown);
		window.document.addEventListener("keyup", handlers.keyUp);
		this.isRunning = true;
	}

	unregister(): void {
		if (!this.isRunning)
			return;
		if (!this.handlers)
			return;

		const handlers = this.handlers;

		document.removeEventListener("keydown", handlers.keyDown);
		document.removeEventListener("keyup", handlers.keyUp);

		webSocketService.off("game", "gameState", handlers.gameState);
		webSocketService.off("game", "gameCreated", handlers.gameCreated);
		webSocketService.off("game", "playerJoined", handlers.playerJoined);
		webSocketService.off("game", "error", handlers.error);
		webSocketService.off("game", "opponentDisconnected", handlers.opponentDisconnected);
		webSocketService.off("game", "roomsList", handlers.roomsList);
		webSocketService.off("game", "gameStarted", handlers.gameStarted);
		webSocketService.off("game", "leftRoom", handlers.leftRoom);
		webSocketService.off("game", "gameReset", handlers.gameReset);
		this.isRunning = false;
		this.lastStatus = null;
	}
	get checkRunning(): boolean {
		return (this.isRunning);
	}
	getHandlers(): Handlers | null {
		return this.handlers;
	}

	markPendingLeave(reason: LeftRoomReason = "manual"): void {
		this.pendingLeftRoomReason = reason;
	}
}
/*
type WindowWithHandlers = Window & {
	OnlineGameHandlers?: typeof OnlineGameHandlers;
};

if (typeof window !== "undefined") {
	(window as WindowWithHandlers).OnlineGameHandlers = OnlineGameHandlers;
}*/
