// srcs/module/frontend/components/TournamentPage.ts

import { router } from "../router.js";
import { GamePageUI } from "../game/GamePageUI.js";
import { GameRenderer } from "../game/GameRenderer.js";
import { LocalGameManager } from "../game/LocalGameManager.js";
import { OnlineGameHandlers } from "../game/OnlineGameHandlers.js";
import webSocketService from "../services/WebSocketService.js";
import { t } from "../services/i18n.js";
import { resolveErrorMessage } from "../services/errorMessages.js";
import { setStoredUser } from "../services/currentUser.js";

type SessionState = {
	currentRoomId: string | null;
	playerNumber: number | null;
};

const gameState: SessionState = {
	currentRoomId: null,
	playerNumber: null
};

const ACTIVE_GAME_SESSION_KEY = "activeGameSession";
const ROUND_DELAY_MS = 3000;
const MATCH_RESULT_DISPLAY_MS = 7000; // 7 secondes pour afficher le résultat
const FINAL_RESULT_DISPLAY_MS = 10000; // 10 secondes pour afficher le champion

type TournamentMatchResult = {
	id: number;
	stageLabel: string;
	players: [string, string];
	score1: number;
	score2: number;
	winner: string;
};

let tournamentResults: TournamentMatchResult[] = [];
let tournamentChampion: string | null = null;

function sleep(ms: number): Promise<void> {
	return new Promise(resolve => window.setTimeout(resolve, ms));
}

async function showMatchResult(match: { id: number, players: [string, string] }, winner: string, score1: number, score2: number): Promise<void> {
	if (typeof window === "undefined")
		return;

	const overlay = window.document.getElementById("matchResultOverlay");
	const matchTitle = window.document.getElementById("matchResultTitle");
	const matchScore = window.document.getElementById("matchResultScore");
	const matchWinner = window.document.getElementById("matchResultWinner");
	const nextMatchInfo = window.document.getElementById("nextMatchInfo");

	if (!overlay || !matchTitle || !matchScore || !matchWinner || !nextMatchInfo)
		return;

	const isFinal = match.id === 3;
	const stageLabel = isFinal 
		? t("tournament.match.final")
		: `${t("tournament.match.semifinal")} ${match.id}`;

	matchTitle.textContent = `🎮 ${stageLabel}`;
	matchScore.textContent = `${match.players[0]} ${score1} - ${score2} ${match.players[1]}`;

	if (isFinal) {
		matchWinner.innerHTML = `
			<div class="tournament-champion-celebration">
				<div class="trophy-icon">🏆</div>
				<div class="champion-title">${t("tournament.match.tournamentChampion")}</div>
				<div class="champion-name">${winner}</div>
				<div class="congratulations">${t("tournament.match.congratulations")} ! 🎊</div>
			</div>
		`;
		nextMatchInfo.innerHTML = `<button id="closeOverlayBtn" class="btn-primary" style="margin-top: 1.5rem;">${t("common.back")}</button>`;
		overlay.classList.add("is-visible");
		

		const userClicked = await Promise.race([
			sleep(FINAL_RESULT_DISPLAY_MS).then(() => false),
			new Promise<boolean>((resolve) => {
				const btn = window.document.getElementById("closeOverlayBtn");
				if (btn) {
					btn.addEventListener("click", () => resolve(true), { once: true });
				}
			})
		]);
		
		overlay.classList.remove("is-visible");

		resetTournamentToInitialState();
	} else {
		matchWinner.textContent = `🎉 ${winner} ${t("tournament.match.qualifiedForFinal")}`;
		overlay.classList.add("is-visible");
		
		const displayDuration = Math.floor(MATCH_RESULT_DISPLAY_MS / 1000);
		for (let i = displayDuration; i > 0; i--) {
			nextMatchInfo.textContent = `${t("tournament.match.nextMatchIn")} ${i}s...`;
			await sleep(1000);
		}
		
		overlay.classList.remove("is-visible");
	}
}


function clearActiveGameSession(): void {
	if (typeof window === "undefined")
		return;
	window.sessionStorage.removeItem(ACTIVE_GAME_SESSION_KEY);
}

function resetTournamentControlLabels(): void {
	if (typeof window === "undefined")
		return;
	const player1Label = window.document.getElementById("player1Label");
	const player2Label = window.document.getElementById("player2Label");
	if (player1Label)
		player1Label.textContent = t("game.controls.player1");
	if (player2Label)
		player2Label.textContent = t("game.controls.player2");
}

function updateTournamentControlLabels(playerOne: string, playerTwo: string): void {
	if (typeof window === "undefined")
		return;
	const player1Label = window.document.getElementById("player1Label");
	const player2Label = window.document.getElementById("player2Label");
	if (player1Label)
		player1Label.textContent = `${playerOne} · ${t("game.controls.simple.player1")}`;
	if (player2Label)
		player2Label.textContent = `${playerTwo} · ${t("game.controls.simple.player2")}`;
}

function renderTournamentResults(championOverride?: string | null): void {
	if (typeof window === "undefined")
		return;
	if (championOverride !== undefined)
		tournamentChampion = championOverride;

	const list = window.document.getElementById("tournamentResultsList");
	if (list) {
		list.innerHTML = "";
		const sortedResults = [...tournamentResults].sort((a, b) => a.id - b.id);
		if (sortedResults.length === 0) {
			const emptyItem = window.document.createElement("li");
			emptyItem.className = "tournament-result-item is-empty";
			emptyItem.textContent = t("tournament.results.empty");
			list.appendChild(emptyItem);
		} else {
			for (const result of sortedResults) {
				const item = window.document.createElement("li");
				item.className = "tournament-result-item";
				const stage = window.document.createElement("div");
				stage.className = "tournament-result-stage";
				stage.textContent = result.stageLabel;
				const summary = window.document.createElement("div");
				summary.className = "tournament-result-summary";
				summary.textContent = `${result.players[0]} ${result.score1} - ${result.score2} ${result.players[1]}`;
				const winner = window.document.createElement("div");
				winner.className = "tournament-result-winner";
				winner.textContent = `${t("game.game.winner")} ${result.winner}`;
				item.append(stage, summary, winner);
				list.appendChild(item);
			}
		}
	}

	const championEl = window.document.getElementById("tournamentChampion");
	if (championEl) {
		if (tournamentChampion) {
			championEl.textContent = `${t("tournament.results.champion")} ${tournamentChampion}`;
			championEl.classList.add("is-visible");
		} else {
			championEl.textContent = "";
			championEl.classList.remove("is-visible");
		}
	}
}

function addTournamentResult(result: TournamentMatchResult): void {
	const existingIndex = tournamentResults.findIndex(entry => entry.id === result.id);
	if (existingIndex >= 0)
		tournamentResults[existingIndex] = result;
	else
		tournamentResults.push(result);
	renderTournamentResults();
}

function resetTournamentState(): void {
	if (typeof window === "undefined")
		return;
	tournamentResults = [];
	tournamentChampion = null;
	renderTournamentResults(null);
	resetTournamentControlLabels();
}

function resetTournamentToInitialState(): void {
	if (typeof window === "undefined")
		return;
	
	if (localGameManager?.isGameRunning) {
		localGameManager.stop();
	}
	
	resetTournamentState();
	
	const gameCanvas = window.document.getElementById("games-div");
	if (gameCanvas) {
		gameCanvas.classList.remove("is-visible");
	}

	const matchLabel = window.document.getElementById("matchLabel");
	const playersLabel = window.document.getElementById("playersLabel");
	if (matchLabel) matchLabel.textContent = "";
	if (playersLabel) playersLabel.textContent = "";

	const tournamentForm = window.document.getElementById("tournamentForm");
	if (tournamentForm) {
		tournamentForm.style.display = "";
	}

	const user2Input = window.document.getElementById('user2') as HTMLInputElement;
	const user3Input = window.document.getElementById('user3') as HTMLInputElement;
	const user4Input = window.document.getElementById('user4') as HTMLInputElement;
	if (user2Input) user2Input.value = "";
	if (user3Input) user3Input.value = "";
	if (user4Input) user4Input.value = "";
	
	const errorMsg = window.document.getElementById("error-message");
	if (errorMsg) errorMsg.textContent = "";
	
	loadUserData();
}

function cleanupGamePage(): void {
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

async function startNextMatch(token: string, tournamentId: string, manager: LocalGameManager | null) {
	console.log(`startNextMatch`);
	try {
		const response = await fetch(`/api/auth/tournament/next-match?tournamentId=${tournamentId}`, {
			method: 'GET',
			headers: { 'Authorization': `Bearer ${token}` }
		});

		const data = await response.json();

		if (!response.ok) {
			throw new Error("Tournament error");
		}

		if (!manager) {
			throw new Error("Game services are not initialized !");
		}

		const match = data.match;

		if (!match || !Array.isArray(match.players) || match.players.length < 2) {
			throw new Error("Tournament match data missing players");
		}

		console.log("Match :", match);
		console.log(`Match ${JSON.stringify(match)}`);
		console.log("Match ID:", match.id);
		console.log("Players:", match.players[0], "vs", match.players[1]);

		const gameCanvas = window.document.getElementById("games-div");
		const matchLabel = window.document.getElementById("matchLabel");
		const playersLabel = window.document.getElementById("playersLabel");

		if (!gameCanvas || !playersLabel || !matchLabel)
			throw new Error("TournamentForm lacks appropriate sections!");

		gameCanvas.classList.add("is-visible");
		playersLabel.textContent = `${match.players[0]} vs ${match.players[1]}`;

		manager.reset();
		manager.setPlayers(match.players[0], match.players[1]);
		updateTournamentControlLabels(match.players[0], match.players[1]);

		const stageLabel = match.id < 3
			? `${t("game.game.match")} ${match.id}`
			: t("game.game.final");
		matchLabel.textContent = stageLabel;

		await manager.tournamentStart();

		const score = manager.getState();

		if (!score) {
			throw new Error("Unable to read tournament game state");
		}

		console.log("score1 :", score.score1);
		console.log("score2 :", score.score2);

		const winner = score.score1 > score.score2 ? match.players[0] : match.players[1];

		addTournamentResult({
			id: match.id,
			stageLabel,
			players: [match.players[0], match.players[1]],
			score1: score.score1,
			score2: score.score2,
			winner
		});
		await showMatchResult(match, winner, score.score1, score.score2);

		const res = await fetch("/api/auth/tournament/winner", {
			method: "POST",
			headers: {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${token}`
			},
			body: JSON.stringify({ tournamentId, winner }),
		});

		const next = await res.json();

		if (!res.ok) {
			throw new Error(resolveErrorMessage(next.error, "Tournament error"));
		}

		if (!next || !next.nextMatch) {
			renderTournamentResults(winner);
			console.log(`Tournament finished, winner is : ${winner}`);
			return;
		}

		console.log("Match :", next.nextMatch);
		console.log(`Match ${JSON.stringify(next.nextMatch)}`);
		console.log("Match ID:", next.nextMatch.id);

		if (next.nextMatch.players) {
			console.log(`players ${JSON.stringify(next.nextMatch.players)}`);
			console.log("length:", next.nextMatch.players.length);
		}

		if (next.nextMatch.players && next.nextMatch.players.length === 2) {
			await startNextMatch(token, tournamentId, manager);
			return;
		}

		renderTournamentResults(winner);
		console.log(`Tournament finished, winner is: ${winner}`);

	} catch (error) {
		console.error('Error: ', error);
		return null;
	}
}

async function handleTournamentSubmit(event: SubmitEvent) {
	try {
		event.preventDefault();

		const token = sessionStorage.getItem('authToken');
		if (!token) {
			router.navigate('/login');
			console.log('No auth token');
			return;
		}

		const user1Input = window.document.getElementById('user1') as HTMLInputElement;
		const user2Input = window.document.getElementById('user2') as HTMLInputElement;
		const user3Input = window.document.getElementById('user3') as HTMLInputElement;
		const user4Input = window.document.getElementById('user4') as HTMLInputElement;
		const errorMsg = window.document.getElementById("error-message");
		const tournamentForm = window.document.getElementById("tournamentForm");

		if (!user1Input || !user2Input || !user3Input || !user4Input || !errorMsg || !tournamentForm)
			throw new Error("TournamentForm lacks appropriate sections!");

		const players = [
			user1Input.value.trim(),
			user2Input.value.trim(),
			user3Input.value.trim(),
			user4Input.value.trim()
		];

		const normalizedPlayers = players.map(name => name.toLowerCase());
		const uniquePlayers = new Set(normalizedPlayers);
		if (uniquePlayers.size !== players.length) {
			errorMsg.textContent = t("tournament.error.usernameMatch");
			return;
		}
		errorMsg.textContent = "";

		console.log("players :", players);

		const response = await fetch('/api/auth/tournament/create', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${token}`
			},
			body: JSON.stringify({ players })
		});

		const data = await response.json();

		if (!response.ok) {
			errorMsg.textContent = resolveErrorMessage(data.error, "Response error");
			return;
		}

		tournamentForm.style.display = "none";

		console.log('Players :', ...players);
		console.log("Tournament created:", data);
		console.log("Tournament data :", data.tournament);
		console.log("Tournament ID :", data.tournament.id);
		console.log('Tournament created with the following users: ', data.tournament.players[0], data.tournament.players[1], data.tournament.players[2], data.tournament.players[3]);


		const canvas = window.document.getElementById("gameCanvas") as HTMLCanvasElement | null;
		if (!canvas)
			throw new Error("gameCanvas is NULL !");
		router.registerCleanup("/game", () => {
			cleanupGamePage();
		});
		renderer = new GameRenderer(canvas);
		localGameManager = new LocalGameManager(renderer, true);
		gameState.currentRoomId = null;
		gameState.playerNumber = null;

		const manager = localGameManager;

		if (!manager)
			throw new Error("Game services are not initialized !");

		if (manager.isGameRunning)
			manager.stop();
		manager.init();
		manager.disableAI();

		resetTournamentState();
		GamePageUI.setupLocalActions(manager);
		clearActiveGameSession();

		startNextMatch(token, data.tournament.id, manager);
	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		}
		else {
			console.error('Error:', e);
			const errorMsg = window.document.getElementById('error-message');
			if (errorMsg)
				errorMsg.textContent = t("auth.error.serverConnection");
		}
	}
}

async function loadUserData() {

	const token = sessionStorage.getItem('authToken');
	if (!token) {
		console.log('No auth token');
		return;
	}

	const response = await fetch('/api/auth/profile', {
		headers: { 'Authorization': `Bearer ${token}` }
	});

	const data = await response.json();

	if (!response.ok) {
		if (response.status === 401) {
			sessionStorage.removeItem('authToken');
			setStoredUser(null);
			router.navigate('/login');
			return;
		}
		throw new Error(resolveErrorMessage(data.error, "auth.error.server"));
	}

	const user1Input = window.document.getElementById('user1') as HTMLInputElement;
	if (!user1Input)
		throw new Error("TournamentForm lacks appropriate sections !");
	user1Input.value = data.user.username;
}

let renderer: GameRenderer | null = null;
let localGameManager: LocalGameManager | null = null;
let onlineGameHandlers: OnlineGameHandlers | null = null;


export function renderTournamentPage() {
	try {
		const app = window.document.getElementById("app");
		if (!app)
			throw new Error("app is NULL !!");

		if (!webSocketService.getIsConnected) {
			GamePageUI.updateStatus(t("game.status.notConnected"));
			setTimeout(() => router.navigate("/login"), 2000);
			return;
		}

		loadUserData();

		app.innerHTML = /*html*/`
	<section class="tournament-page">
		<div class="tournament-header">
		<h2>${t("tournament.title")}</h2>
			<form id="tournamentForm" class="tournament-form">
				<div class="tournament-field">
					<label>${t("tournament.usernameLabel") + 1 + " : "}<input type="text" id="user1" class="form-input" required autocomplete="off" /></label>
				</div>
				<div class="tournament-field">
					<label>${t("tournament.usernameLabel") + 2 + " : "}<input type="text" id="user2" class="form-input" required autocomplete="off" /></label>
				</div>
				<div class="tournament-field">
					<label>${t("tournament.usernameLabel") + 3 + " : "}<input type="text" id="user3" class="form-input" required autocomplete="off" /></label>
				</div>
				<div class="tournament-field">
					<label>${t("tournament.usernameLabel") + 4 + " : "}<input type="text" id="user4" class="form-input" required autocomplete="off" /></label>
				</div>				
				<button type="submit" class="btn-primary">${t("tournament.submit")}</button>

				<p id="error-message" class="error"></p>
			</form>
		</div>
		<div class="game-instructions">
			<p id="gameStatus"></p>
		</div>
		<div id="games-div" class="tournament-stage">
			<div class="players-name">
				<p id="matchLabel"></p>
				<p id="playersLabel"></p>
			</div>
			<div class="games-keys">
				<p id="player1Label">${t("game.controls.player1")}</p>
				<p id="player2Label">${t("game.controls.player2")}</p>
			</div>
			<div class="game-container tournament-game">
				<div class="game-canvas-wrapper">
					<canvas id="gameCanvas" class="game-canvas"></canvas>
				</div>
			</div>
		</div>
		<div class="tournament-results">
			<h3>${t("tournament.results.title")}</h3>
			<ul id="tournamentResultsList" class="tournament-results-list"></ul>
			<div id="tournamentChampion" class="tournament-champion"></div>
		</div>
		
		<!-- Overlay pour afficher le résultat du match -->
		<div id="matchResultOverlay" class="match-result-overlay">
			<div class="match-result-card">
				<h2 id="matchResultTitle" class="match-result-title"></h2>
				<p id="matchResultScore" class="match-result-score"></p>
				<div id="matchResultWinner" class="match-result-winner"></div>
				<p id="nextMatchInfo" class="next-match-info"></p>
			</div>
		</div>
	</section>
	`;

		const tournamentForm = window.document.getElementById("tournamentForm");
		if (!tournamentForm)
			throw new Error("tournamentForm is NULL !!");
		tournamentForm.addEventListener('submit', handleTournamentSubmit);
		resetTournamentState();

	} catch (e) {
		if (e instanceof Error) {
			console.error(e.message);
		} else {
			console.error("Non-Error exception caught");
		}
	}
	clearActiveGameSession();
}
