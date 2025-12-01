// srcs/module/frontend/game/GamePageUI.ts

import { LocalGameManager } from "./LocalGameManager.js";
import webSocketService from "../services/WebSocketService.js";
import { router } from "../router.js";
import { t } from "../services/i18n.js";

export class GamePageUI {
	constructor() { };
	static setupOnlineActions() {
		try {
			if (!window || !window.document)
				throw new Error(!window ? "window" : "window.document" + "is NULL !");
			const gameStatus = window.document.getElementById("gameStatus");
			const createGame = window.document.getElementById("createGame");
			const startGame = window.document.getElementById("startGame");
			const resetGame = window.document.getElementById("resetGame");
			const roomsListContainer = window.document.getElementById("roomsListContainer");
			const listRooms = window.document.getElementById("listRooms");
			const roomsList = window.document.getElementById("roomsList");
			if (!gameStatus || !createGame || !startGame || !resetGame || !roomsListContainer || !listRooms || !roomsList)
				throw new Error(!gameStatus ? "gameStatus" : !createGame ? "createGame" : !startGame ? "startGme" : !resetGame ? "resetGame" : !roomsListContainer ? "roomsListContainer" : !listRooms ? "listRooms" : "roomsList" + " is NULL !");

			createGame.addEventListener('click', () => {
				if (createGame instanceof HTMLButtonElement) {
					createGame.disabled = true;
				}
				webSocketService.send('game', 'createGame');
				gameStatus.textContent = t("game.status.creating");
				GamePageUI.setOnlineControlState({ canStart: false, canCreate: false });
			});

			startGame.addEventListener('click', () => {
				webSocketService.send('game', 'start');
				gameStatus.textContent = t("game.status.inProgress");
				GamePageUI.setOnlineControlState({ canStart: false });
			});

			resetGame.addEventListener('click', () => {
				webSocketService.send('game', 'reset');
				gameStatus.textContent = t("game.status.reset");
				GamePageUI.setOnlineControlState({ canStart: false });
			});

			if (!roomsListContainer.dataset.joinHandlerAttached) {
				roomsListContainer.addEventListener("click", (e: MouseEvent) => {
					const target = e.target;
					if (!(target instanceof Element))
						return;
					const joinBtn = target.closest(".join-room-btn") as HTMLButtonElement | null;
					if (!joinBtn)
						return;
					const roomId = joinBtn.dataset.roomId;
					if (!roomId)
						throw new Error("JoinBtn.dataset.roomId is NULL !");
					joinBtn.disabled = true;
					joinBtn.textContent = t("game.status.connecting");
					joinRoomById(roomId);
				});
				roomsListContainer.dataset.joinHandlerAttached = "true";
			}

			listRooms.addEventListener('click', () => {
				console.log('Demande de liste des rooms');
				webSocketService.send('game', 'listRooms');
				roomsList.style.display = 'block';
			});
		} catch (e) {
			if (e instanceof Error) {
				console.error(e.message);
			} else {
				console.error("Non-Error exception caught")
			}
		}
	} /* setupOnlineActions() */

	static setupLocalActions(localGameManager: LocalGameManager) {
		try {
			const gameStatus = window.document.getElementById("gameStatus");
			const startLocalGame = window.document.getElementById("startLocalGame");
			const resetLocalGame = window.document.getElementById("resetLocalGame");
			if (!gameStatus || !startLocalGame || !resetLocalGame)
				throw new Error(!gameStatus ? "gameStatus" : !startLocalGame ? "startLocalGame" : "resetLocalGame");

			const newStartButton = startLocalGame.cloneNode(true) as HTMLButtonElement;
			const newResetButton = resetLocalGame.cloneNode(true) as HTMLButtonElement;

			startLocalGame.replaceWith(newStartButton);
			resetLocalGame.replaceWith(newResetButton);

			// Agregar nuevos listeners
			newStartButton.addEventListener('click', () => {
				console.log('🎮 Start button clicked');
				localGameManager.start();
				gameStatus.textContent = t("game.status.inProgress");
			});

			newResetButton.addEventListener('click', () => {
				console.log('🔄 Reset button clicked');
				localGameManager.reset();
				gameStatus.textContent = t("game.status.reset");
			});

		} catch (e) {
			if (e instanceof Error)
				console.error(e.message);
			else
				console.error("Non-Error exception caught");
		}
	} /* setupLocalActions() */

	static showLocalControls() {
		try {
			const localControls = window.document.getElementById("localControls");
			const onlineControls = window.document.getElementById("onlineControls");
			if (!localControls || !onlineControls)
				throw new Error(!localControls ? "localControls" : "onlineControls");

			localControls.style.display = "block";
			onlineControls.style.display = "none";
		} catch (e) {
			if (e instanceof Error) {
				console.error(e.message);
			} else {
				console.error("Non-Error exception caught");
			}
		}
	} /* showLocalControls() */

	static showOnlineControls() {
		try {
			const localControls = window.document.getElementById("localControls");
			const onlineControls = window.document.getElementById("onlineControls");
			if (!localControls || !onlineControls)
				throw new Error(!localControls ? "localControls" : "onlineControls");

			localControls.style.display = "none";
			onlineControls.style.display = "block";
		} catch (e) {
			if (e instanceof Error) {
				console.error(e.message);
			} else {
				console.error("Non-Error exception caught");
			}
		}
	} /* showOnlineControls() */

	static updateStatus(message: string) {
		try {
			const gameStatus = window.document.getElementById("gameStatus");
			if (!gameStatus)
				throw new Error("gameStatus is NULL !");
			gameStatus.textContent = message;
		} catch (e) {
			if (e instanceof Error) {
				console.error(e.message);
			} else {
				console.error("Non-Error exception caught");
			}
		}
	} /* updateStatus(message: string) */

	static setOnlineControlState(options: { canStart?: boolean; canCreate?: boolean }) {
		try {
			const startGame = window.document.getElementById("startGame");
			const createGame = window.document.getElementById("createGame");
			if (startGame instanceof HTMLButtonElement && typeof options.canStart === "boolean")
				startGame.disabled = !options.canStart;
			if (createGame instanceof HTMLButtonElement && typeof options.canCreate === "boolean")
				createGame.disabled = !options.canCreate;
		} catch (e) {
			if (e instanceof Error)
				console.error(e.message);
			else
				console.error("Non-Error exception caught");
		}
	}

	static resetOnlineControls() {
		try {
			const roomsList = window.document.getElementById("roomsList");
			const roomsListContainer = window.document.getElementById("roomsListContainer");
			if (roomsList)
				roomsList.style.display = "none";
			if (roomsListContainer)
				roomsListContainer.innerHTML = `<p style="color: black;">${t("game.online.loading")}</p>`;
			const notifications = window.document.getElementById("gameNotifications");
			if (notifications)
				notifications.textContent = "";
			GamePageUI.setOnlineControlState({ canStart: false, canCreate: true });
		} catch (e) {
			if (e instanceof Error)
				console.error(e.message);
			else
				console.error("Non-Error exception caught");
		}
	}
}

function joinRoomById(roomId: string): void {
	try {
		const gameStatus = window.document.getElementById("gameStatus");
		const createGame = window.document.getElementById("createGame") as HTMLButtonElement | null;
		const roomsList = window.document.getElementById("roomsList");
		if (!gameStatus || !createGame || !roomsList)
			throw new Error(!gameStatus ? "gameStatus" : !createGame ? "createGame" : "roomsList");
		console.log("Tentative de rejoindre room: ", roomId);
		webSocketService.send("game", "joinGame", { roomId });
		roomsList.style.display = "none";
		gameStatus.textContent = t("game.status.joining");
		createGame.disabled = true;
	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		} else {
			console.error("Non-Error exception caught");
		}
	}
}

/*
declare global {
	interface Window {
		GamePageUI: typeof GamePageUI;
		joinRoomById: typeof joinRoomById;
	}
}

if (typeof window !== "undefined") {
	window.GamePageUI = GamePageUI;
	window.joinRoomById = joinRoomById;
}*/
