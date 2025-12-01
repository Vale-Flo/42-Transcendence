// srcs/module/frontend/game/GameRenderer.ts
import { type ball, type pad, type gameState } from "./LocalGame.js";
import { t } from "../services/i18n.js";
export class GameRenderer {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	width: number = 0;
	height: number = 0;

	constructor(canvas: HTMLCanvasElement) {
		this.canvas = canvas;
		const ctx = canvas.getContext("2d");
		if (!ctx)
			throw new Error("2D context not available, required by canvas");
		this.ctx = ctx;
		this.width = 0;
		this.height = 0;
		this.initializeCanvas();
	}

	initializeCanvas() {
		this.height = Math.max(200, Math.floor(window.innerHeight / 2));
		this.width = Math.floor(window.innerWidth / 2);
		this.canvas.height = this.height;
		this.canvas.width = this.width;
		this.clearCanvas();
	}

	clearCanvas() {
		this.ctx.fillStyle = "black";
		this.ctx.fillRect(0, 0, this.width, this.height);
	}

	updateDimensions(width: number, height: number) {
		if (width && height && (width !== this.width || height !== this.height)) {
			this.width = width;
			this.height = height;
			this.canvas.width = width;
			this.canvas.height = height;
		}
	}

	drawCenterLine() {
		this.ctx.strokeStyle = 'white';
		this.ctx.setLineDash([10, 5]);
		this.ctx.beginPath();
		this.ctx.moveTo(this.width / 2, 0);
		this.ctx.lineTo(this.width / 2, this.height);
		this.ctx.stroke();
		this.ctx.setLineDash([]);
	}

	drawScores(score1: string, score2: string) {
		this.ctx.fillStyle = 'white';
		this.ctx.font = '30px Arial';
		this.ctx.fillText(score1, this.width / 4, 50);
		this.ctx.fillText(score2, this.width * 3 / 4, 50);
	}

	drawCountdown(countdown: string) {
		this.ctx.fillStyle = 'white';
		this.ctx.font = '30px Arial';
		this.ctx.fillText(countdown, this.width / 2, this.height / 4);
	}

	drawPad(pad: pad) {
		this.ctx.fillStyle = 'white';
		this.ctx.fillRect(pad.x, pad.y, pad.width, pad.height);
	}

	drawBall(ball: ball) {
		this.ctx.fillStyle = 'white';
		this.ctx.beginPath();
		this.ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
		this.ctx.fill();
	}

	drawGameOver(winner: string, isTournament: boolean) {
		// Map backend/local winner labels to localized player names
		let localizedWinner = winner;
		if (winner === "Player 1") localizedWinner = t("game.player1");
		else if (winner === "Player 2") localizedWinner = t("game.player2");

		const winnerSuffix = isTournament ? "" : t("game.message.winnerSuffix");
		const replayHint = isTournament
			? ""
			: t("game.message.pressStartToReplay");
		if (!isTournament) {
			this.ctx.fillStyle = 'red';
			this.ctx.font = '40px Arial';
			this.ctx.textAlign = 'center';
			this.ctx.fillText(`${localizedWinner}${winnerSuffix}`, this.width / 2, this.height / 2);
			this.ctx.font = '24px Arial';
			this.ctx.fillText(replayHint, this.width / 2, this.height / 2 + 40);
			this.ctx.textAlign = 'left';
		}
	}

	render(gameState: gameState) {
		if (!gameState)
			return;

		this.updateDimensions(gameState.canvasWidth, gameState.canvasHeight);

		this.clearCanvas();
		if (gameState.countdown > 0) {
			this.drawCountdown(gameState.countdown.toString());
		}
		this.drawCenterLine();
		this.drawScores(gameState.score1.toString(), gameState.score2.toString());
		this.drawPad(gameState.pad1);
		this.drawPad(gameState.pad2);
		this.drawBall(gameState.ball);

		if (gameState.gameOver) {
			this.drawGameOver(gameState.winner, gameState.isTournament);
		}
	}

	renderIdleFrame() {
		const idleState = this.createIdleStateSnapshot();
		this.render(idleState);
	}

	private createIdleStateSnapshot(): gameState {
		if (this.width === 0 || this.height === 0) {
			this.initializeCanvas();
		}

		const canvasWidth = this.width || Math.floor(window.innerWidth / 2);
		const canvasHeight = this.height || Math.max(200, Math.floor(window.innerHeight / 2));
		const horizontalPadding = Math.max(10, Math.floor(canvasWidth * 0.05));
		const padWidth = canvasWidth / 32;
		const padHeight = padWidth * 4;
		const padYOffset = Math.floor((canvasHeight - padHeight) / 2);

		const pad1: pad = {
			x: horizontalPadding,
			y: padYOffset,
			width: padWidth,
			height: padHeight
		};

		const pad2: pad = {
			x: canvasWidth - horizontalPadding - padWidth,
			y: padYOffset,
			width: padWidth,
			height: padHeight
		};

		const ballRadius = Math.max(6, Math.floor(canvasWidth / 80));
		const idleBall: ball = {
			x: Math.floor(canvasWidth / 2),
			y: Math.floor(canvasHeight / 2),
			radius: ballRadius,
			speed: 0,
			vx: 0,
			vy: 0
		};

		return {
			ball: idleBall,
			pad1,
			pad2,
			score1: 0,
			score2: 0,
			gameStarted: false,
			gameOver: false,
			winner: "",
			canvasWidth,
			canvasHeight,
			countdown: 0,
			isTournament: false
		};
	}
}
