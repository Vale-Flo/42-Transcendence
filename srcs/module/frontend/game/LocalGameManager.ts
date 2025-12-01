// srcs/module/frontend/game/LocalGameManager.ts
import { GameRenderer } from "./GameRenderer.js";
import { LocalGame } from "./LocalGame.js";
import { t } from "../services/i18n.js";

type KeyState = {
	up: boolean;
	down: boolean;
}

interface KeyStates {
	player1: KeyState;
	player2: KeyState;
}

export class LocalGameManager {
	private renderer: GameRenderer;
	private game: LocalGame | null = null;
	private gameLoop: number | null = null;
	private keyStates: KeyStates;
	private isRunning: boolean = false;
	private isTournament: boolean = false;
	private isPreparingStart: boolean = false;
	private startSequenceToken: symbol | null = null;
	private readonly preStartDelayMs: number = 3000;
	private readonly countdownIntervalMs: number = 1000;
	private player1: string = t("game.alias.player1");
	private player2: string = t("game.alias.player2");
	private handleKeyDown = (e: KeyboardEvent): void => {
		const key = e.key.toLowerCase();
		if (e.repeat) return;               // ignore auto-repeat if you want
		if (key === "w") this.keyStates.player1.up = true;
		if (key === "s") this.keyStates.player1.down = true;
		if (key === "o") this.keyStates.player2.up = true;
		if (key === "l") this.keyStates.player2.down = true;
	};

	private handleKeyUp = (e: KeyboardEvent): void => {
		const key = e.key.toLowerCase();
		if (key === "w") this.keyStates.player1.up = false;
		if (key === "s") this.keyStates.player1.down = false;
		if (key === "o") this.keyStates.player2.up = false;
		if (key === "l") this.keyStates.player2.down = false;
	};

	constructor(renderer: GameRenderer, isTournament?: boolean) {
		if (isTournament) {
			this.isTournament = isTournament;
		}
		this.renderer = renderer;
		this.keyStates = {
			player1: { up: false, down: false },
			player2: { up: false, down: false }
		};
		this.handleKeyDown = this.handleKeyDown.bind(this);
		this.handleKeyUp = this.handleKeyUp.bind(this);
		this.update = this.update.bind(this);
	}

	init() {
		console.log("Local game session initialization");
		this.game = new LocalGame(this.isTournament);
		this.setPlayers(this.player1, this.player2);
		this.renderer.render(this.game.getState());
	}

	start() {
		void this.startInternal(false).catch(error => {
			console.error("Unable to start local game:", error);
		});
	}

	sleep(ms: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, ms));
	}

	private async runPreStartSequence(sequenceToken: symbol): Promise<boolean> {
		if (!this.game)
			return false;

		this.renderer.render(this.game.getState());
		await this.sleep(this.preStartDelayMs);
		if (!this.game || this.startSequenceToken !== sequenceToken)
			return false;

		this.game.startCountdown();
		while (this.game.getCountdown() > 0) {
			this.renderer.render(this.game.getState());
			await this.sleep(this.countdownIntervalMs);
			if (!this.game || this.startSequenceToken !== sequenceToken)
				return false;
			this.game.decreaseCountdown();
		}
		this.renderer.render(this.game.getState());
		return true;
	}

	private beginGameLoop(onComplete?: () => void): void {
		this.gameLoop = window.setInterval(() => {
			this.update();
			if (!this.game)
				return;
			const state = this.game.getState();
			if (state.gameOver) {
				this.finishGameLoop();
				if (onComplete)
					onComplete();
			}
		}, 1000 / 60);
		this.enableControls();
	}

	private finishGameLoop(): void {
		if (this.gameLoop) {
			window.clearInterval(this.gameLoop);
			this.gameLoop = null;
		}
		this.isRunning = false;
		this.disableControls();
	}

	private cancelPendingStart(): void {
		this.startSequenceToken = null;
		this.isPreparingStart = false;
	}

	async tournamentStart(): Promise<void> {
		await this.startInternal(true);
	}

	private async startInternal(waitForCompletion: boolean): Promise<void> {
		if (!this.game) {
			console.error("Game session is not initialized");
			return;
		}
		if (this.isRunning || this.isPreparingStart) {
			console.warn("Game session has already started");
			return;
		}

		console.log("Local game start sequence requested");
		const sequenceToken = Symbol("local-game-start");
		this.startSequenceToken = sequenceToken;
		this.isPreparingStart = true;
		this.game.start();

		const completed = await this.runPreStartSequence(sequenceToken);
		if (!completed || this.startSequenceToken !== sequenceToken || !this.game) {
			this.isPreparingStart = false;
			if (this.startSequenceToken === sequenceToken)
				this.startSequenceToken = null;
			return;
		}

		this.startSequenceToken = null;
		this.isPreparingStart = false;
		this.isRunning = true;

		if (waitForCompletion) {
			await new Promise<void>((resolve) => {
				this.beginGameLoop(() => resolve());
			});
		} else {
			this.beginGameLoop();
		}
	}

	getState() {
		return (this.game ? this.game.getState() : null);
	}

	get isGameRunning(): boolean {
		return (this.isRunning);
	}

	update() {
		if (!this.game || !this.isRunning)
			return;
		if (this.keyStates.player1.up)
			this.game.movePad(1, "up");
		if (this.keyStates.player1.down)
			this.game.movePad(1, "down");
		if (this.keyStates.player2.up)
			this.game.movePad(2, "up");
		if (this.keyStates.player2.down)
			this.game.movePad(2, "down");
		this.game.update();
		this.renderer.render(this.game.getState());
	}

	reset() {
		if (!this.game)
			return;
		console.log("Local game reset");
		this.cancelPendingStart();
		this.finishGameLoop();
		this.game.reset();
		this.renderer.render(this.game.getState());
		this.keyStates.player1 = { up: false, down: false };
		this.keyStates.player2 = { up: false, down: false };
	}

	stop() {
		if (!this.isRunning && !this.isPreparingStart)
			return;
		console.log("Local game stopped");
		this.cancelPendingStart();
		this.finishGameLoop();
		this.game = null;
	}

	enableControls() {
		document.addEventListener("keydown", this.handleKeyDown);
		document.addEventListener("keyup", this.handleKeyUp);
	}

	disableControls() {
		document.removeEventListener("keydown", this.handleKeyDown);
		document.removeEventListener("keyup", this.handleKeyUp);
	}

	/* AI by Valoria */
	enableAI(difficulty: 'easy' | 'medium' | 'hard'): void {
		if (this.game) {
			this.game.enableAI(difficulty);
		}
	}

	disableAI(): void {
		if (this.game) {
			this.game.disableAI();
		}
	}

	getIsTournament(): boolean {
		return this.isTournament;
	}

	setPlayers(player1: string, player2: string) {
		if (!this.game)
			return;
		this.game.setPlayers(player1, player2);
	}	
}
