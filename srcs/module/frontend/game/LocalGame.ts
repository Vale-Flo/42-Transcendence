// srcs/module/frontend/game/LocalGame.ts

import { t } from "../services/i18n.js";

export type pad = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export type ball = {
	x: number;
	y: number;
	radius: number;
	speed: number;
	vx: number;
	vy: number;
};

export type gameState = {
	ball: ball;
	pad1: pad;
	pad2: pad;
	score1: number;
	score2: number;
	gameStarted: boolean;
	gameOver: boolean;
	winner: string;
	canvasWidth: number;
	canvasHeight: number;
	countdown: number;
	isTournament: boolean;
};

export class LocalGame {
	private DocWidth: number = 800
	private DocHeight: number = this.DocWidth / 4 * 3;
	private PAD_WIDTH: number = this.DocWidth / 32;
	private PAD_HEIGHT: number = this.PAD_WIDTH * 4;
	private BALL_RADIUS: number = this.PAD_HEIGHT / 10;
	private BALL_SPEED: number = this.DocWidth / 100;
	private score1: number = 0;
	private score2: number = 0;
	private gameStarted: boolean = false;
	private gameOver: boolean = false;
	private winner: string = "";
	private startTime: number = 0;
	private endTime: number = 0;
	private countdown: number = 0;
	private readonly countdownDuration: number = 3;
	private isTournament: boolean = false;
	private player1: string = t("game.alias.player1");
	private player2: string = t("game.alias.player2");

	// IA variables
	private isAIGame: boolean = false;
	private aiDifficulty: 'easy' | 'medium' | 'hard' = 'medium';
	private aiTargetY: number | null = null;
	private aiLastUpdateTime: number = 0;
	private aiUpdateInterval: number = 1000;

	// private keySimulator: KeySimulator;
	private aiCurrentAction: 'up' | 'down' | 'none' = 'none';
	private aiKeyHeld: boolean = false;
	private aiHoldStartTime: number = 0;
	private aiCurrentKey: string = '';

	private pad1: pad = {
		x: 50 - this.PAD_WIDTH / 2,
		y: this.DocHeight / 2 - this.PAD_HEIGHT / 2,
		width: this.PAD_WIDTH,
		height: this.PAD_HEIGHT
	};

	private pad2: pad = {
		x: this.DocWidth - 50 - this.PAD_WIDTH / 2,
		y: this.DocHeight / 2 - this.PAD_HEIGHT / 2,
		width: this.PAD_WIDTH,
		height: this.PAD_HEIGHT
	};

	private ball: ball = {
		x: this.DocWidth / 2,
		y: this.DocHeight / 2,
		radius: this.BALL_RADIUS,
		speed: this.BALL_SPEED,
		vx: this.BALL_SPEED,
		vy: 0
	};

	constructor(isTournament?: boolean) {
		if (isTournament)
			this.isTournament = isTournament;
		this.resetCountdown();
		this.resetBall();
	}

	private resetCountdown(): void {
		this.countdown = 0;
	}

	startCountdown(duration?: number): void {
		const seconds = typeof duration === "number" ? duration : this.countdownDuration;
		this.countdown = Math.max(0, seconds);
	}
	enableAI(difficulty: 'easy' | 'medium' | 'hard'): void {
		this.isAIGame = true;
		this.aiDifficulty = difficulty;
		this.player2 = t("ai");
		console.log(`AI enabled: ${difficulty}`);
	}

	disableAI(): void {
		this.isAIGame = false;
		this.aiTargetY = null;
		this.player2 = t("game.alias.player2");
		console.log('AI disabled');
	}

	private predictBallPosition(): number {
		if (this.ball.vx <= 0) {
			return this.pad2.y + this.pad2.height / 2;
		}

		let simulatedX = this.ball.x;
		let simulatedY = this.ball.y;
		let simulatedVx = this.ball.vx;
		let simulatedVy = this.ball.vy;
		const aiPaddleX = this.pad2.x;
		let bounceCount = 0;
		const maxBounces = 5;

		while (simulatedX < aiPaddleX && bounceCount < maxBounces) {
			const timeToWall = simulatedVy > 0
				? (this.DocHeight - simulatedY) / simulatedVy
				: -simulatedY / simulatedVy;

			const timeToAI = (aiPaddleX - simulatedX) / simulatedVx;

			if (timeToWall < timeToAI) {
				simulatedX += simulatedVx * timeToWall;
				simulatedY = simulatedVy > 0 ? this.DocHeight : 0;
				simulatedVy = -simulatedVy;
				bounceCount++;
			} else {
				simulatedX = aiPaddleX;
				simulatedY += simulatedVy * timeToAI;
				break;
			}
		}

		return simulatedY;
	}

	getCountdown(): number {
		return this.countdown;
	}

	decreaseCountdown() {
		if (this.countdown > 0)
			this.countdown--;
	}

	setPlayers(player1: string, player2?: string) {
		this.player1 = player1 || t("game.alias.player1");
		if (player2 !== undefined)
			this.player2 = player2 || t("game.alias.player2");
	}

	private getAISpeed(): number {
		const speeds = { easy: 3, medium: 5, hard: 7 };
		return speeds[this.aiDifficulty];
	}

	private applyAIStrategy(predictedY: number): number {
		const paddleCenter = this.pad2.y + this.pad2.height / 2;

		switch (this.aiDifficulty) {
			case 'easy':
				if (Math.random() < 0.3) {
					const error = (Math.random() - 0.5) * this.PAD_HEIGHT;
					return predictedY + error;
				}
				return predictedY;

			case 'medium':
				if (Math.random() < 0.15) {
					const error = (Math.random() - 0.5) * this.PAD_HEIGHT * 0.5;
					return predictedY + error;
				}
				if (Math.abs(predictedY - paddleCenter) > this.PAD_HEIGHT * 0.3) {
					return predictedY + (paddleCenter - predictedY) * 0.2;
				}
				return predictedY;

			case 'hard':
				const playerPaddleCenter = this.pad1.y + this.pad1.height / 2;
				const ballDirection = this.ball.vy;
				if (Math.abs(this.ball.y - playerPaddleCenter) < this.PAD_HEIGHT) {
					const anticipation = ballDirection * 20;
					return predictedY + anticipation;
				}

				return predictedY;

			default:
				return predictedY;
		}
	}

	private getAIThreshold(): number {
		const thresholds = {
			easy: 25,
			medium: 15,
			hard: 5
		};
		return thresholds[this.aiDifficulty];
	}

	private analyzeHumanBehavior(): any {
		return {
			tendency: 'center',
			reaction_time: 200,
			accuracy: 0.8
		};
	}
	private executeAIActionContinuously(): void {
		if (this.aiCurrentAction === 'none') {
			if (this.aiKeyHeld) {
				this.simulateKeyRelease();
				this.aiKeyHeld = false;
			}
			return;
		}
		const paddleCenter = this.pad2.y + this.pad2.height / 2;
		const threshold = this.getAIThreshold();

		if (this.aiTargetY !== null) {
			const distance = Math.abs(this.aiTargetY - paddleCenter);

			if (distance <= threshold) {
				if (this.aiKeyHeld) {
					this.simulateKeyRelease();
					this.aiKeyHeld = false;
				}
				return;
			}
			const newKey = this.aiCurrentAction === 'up' ? 'o' : 'l';
			if (!this.aiKeyHeld || this.aiCurrentKey !== newKey) {
				if (this.aiKeyHeld) {
					this.simulateKeyRelease();
				}
				this.simulateKeyPress(newKey);
				this.aiKeyHeld = true;
				this.aiCurrentKey = newKey;
				this.aiHoldStartTime = Date.now();
			}
		}
	}
	private simulateKeyPress(key: string): void {
		const keydownEvent = new KeyboardEvent('keydown', {
			key: key,
			code: this.getKeyCode(key),
			bubbles: true,
			repeat: false // Primera presión
		});
		document.dispatchEvent(keydownEvent);
		console.log(` AI HOLDING ${key.toUpperCase()}`);
	}

	private simulateKeyRelease(): void {
		if (!this.aiCurrentKey) return;

		const keyupEvent = new KeyboardEvent('keyup', {
			key: this.aiCurrentKey,
			code: this.getKeyCode(this.aiCurrentKey),
			bubbles: true
		});
		document.dispatchEvent(keyupEvent);
		console.log(` AI RELEASING ${this.aiCurrentKey.toUpperCase()}`);
		this.aiCurrentKey = '';
	}

	private getKeyCode(key: string): string {
		const keyMap: { [key: string]: string } = {
			'o': 'KeyO',
			'l': 'KeyL'
		};
		return keyMap[key] || key;
	}

	private updateAI(currentTime: number): void {
		if (!this.isAIGame) return;

		if (currentTime - this.aiLastUpdateTime >= this.aiUpdateInterval) {
			this.aiTargetY = this.predictBallPosition();
			this.aiTargetY = this.applyAIStrategy(this.aiTargetY);
			const paddleCenter = this.pad2.y + this.pad2.height / 2;
			const threshold = this.getAIThreshold();

			if (this.aiTargetY !== null) {
				if (this.aiTargetY < paddleCenter - threshold) {
					this.aiCurrentAction = 'up';
				} else if (this.aiTargetY > paddleCenter + threshold) {
					this.aiCurrentAction = 'down';
				} else {
					this.aiCurrentAction = 'none';
				}
			}
			this.aiLastUpdateTime = currentTime;
			console.log(` AI target: ${this.aiTargetY?.toFixed(0)}, current: ${paddleCenter.toFixed(0)}, action: ${this.aiCurrentAction}`);
		}
		this.executeAIActionContinuously();
	}

	start() {
		if (this.gameOver) {
			this.reset();
		}
		this.gameStarted = true;
		this.startTime = Date.now();
	}

	reset() {
		this.score1 = 0;
		this.score2 = 0;
		this.resetCountdown();
		this.gameOver = false;
		this.winner = "";
		this.gameStarted = false;
		this.endTime = Date.now();
		this.pad1.y = this.DocHeight / 2 - this.PAD_HEIGHT / 2;
		this.pad2.y = this.DocHeight / 2 - this.PAD_HEIGHT / 2;
		this.resetBall();
	}

	resetBall() {
		this.ball.x = this.DocWidth / 2;
		this.ball.y = this.DocHeight / 2;

		// Direction horizontale aléatoire
		let angle = (Math.random() * Math.PI / 4) - Math.PI / 8; // -22.5° à +22.5°
		let direction = Math.random() < 0.5 ? -1 : 1; // droite ou gauche

		this.ball.speed = this.BALL_SPEED;
		this.ball.vx = direction * this.ball.speed * Math.cos(angle);
		this.ball.vy = this.ball.speed * Math.sin(angle);
	}

	movePad(player: number, direction: string) {

		const pad = player === 1 ? this.pad1 : this.pad2;
		const speed = 10;

		if (direction === 'up') {
			pad.y -= speed;
			if (pad.y < 0)
				pad.y = 0;
		}
		else if (direction === 'down') {
			pad.y += speed;
			if (pad.y > this.DocHeight - this.PAD_HEIGHT) {
				pad.y = this.DocHeight - this.PAD_HEIGHT;
			}
		}
	}

	checkCollision(): boolean {
		let hasCollided = false;
		// Collision avec pad gauche
		if (this.ball.x - this.ball.radius <= this.pad1.x + this.PAD_WIDTH &&
			this.ball.x - this.ball.radius >= this.pad1.x &&
			this.ball.y + this.ball.radius >= this.pad1.y &&
			this.ball.y - this.ball.radius <= this.pad1.y + this.PAD_HEIGHT) {

			const impact = (this.ball.y - (this.pad1.y + this.PAD_HEIGHT / 2)) / (this.PAD_HEIGHT / 2);
			const maxBounceAngle = 60 * Math.PI / 180;
			const angle = impact * maxBounceAngle;

			this.ball.speed *= 1.05;
			this.ball.vx = Math.abs(this.ball.speed * Math.cos(angle));
			this.ball.vy = this.ball.speed * Math.sin(angle);

			// Repositionne la balle pour eviter collision multiple
			this.ball.x = this.pad1.x + this.PAD_WIDTH + this.ball.radius;
			hasCollided = true;
		}

		// Collision avec pad droit
		if (this.ball.x + this.ball.radius >= this.pad2.x &&
			this.ball.x + this.ball.radius <= this.pad2.x + this.PAD_WIDTH &&
			this.ball.y + this.ball.radius >= this.pad2.y &&
			this.ball.y - this.ball.radius <= this.pad2.y + this.PAD_HEIGHT) {

			const impact = (this.ball.y - (this.pad2.y + this.PAD_HEIGHT / 2)) / (this.PAD_HEIGHT / 2);
			const maxBounceAngle = 60 * Math.PI / 180;
			const angle = impact * maxBounceAngle;

			this.ball.speed *= 1.05;
			this.ball.vx = -Math.abs(this.ball.speed * Math.cos(angle));
			this.ball.vy = this.ball.speed * Math.sin(angle);

			// Repositionne la balle
			this.ball.x = this.pad2.x - this.ball.radius;
			hasCollided = true;
		}

		return hasCollided;
	}

	update() {
		if (!this.gameStarted || this.gameOver) return;

		this.ball.x += this.ball.vx;
		this.ball.y += this.ball.vy;
		const padCollision = this.checkCollision();
		// Rebond sur les murs haut/bas
		if (!padCollision) {
			if (this.ball.y - this.ball.radius < 0) {
				this.ball.y = this.ball.radius;
				this.ball.vy = Math.abs(this.ball.vy);
			}
			if (this.ball.y + this.ball.radius > this.DocHeight) {
				this.ball.y = this.DocHeight - this.ball.radius;
				this.ball.vy = -Math.abs(this.ball.vy);
			}
		} else {
			// Si collision pad, clamp quand même la position Y
			if (this.ball.y - this.ball.radius < 0) {
				this.ball.y = this.ball.radius;
				this.ball.vy = Math.abs(this.ball.vy);
			}
			if (this.ball.y + this.ball.radius > this.DocHeight) {
				this.ball.y = this.DocHeight - this.ball.radius;
				this.ball.vy = -Math.abs(this.ball.vy);
			}
		}
		this.updateAI(Date.now());

		this.checkCollision();

		// Gestion des points
		if (this.ball.x < 0) {
			this.score2++;
			this.resetBall();
		}

		if (this.ball.x > this.DocWidth) {
			this.score1++;
			this.resetBall();
		}

		// Vérification de la victoire
		if (this.score1 >= 5) {
			this.gameOver = true;
			if (this.isAIGame) {
				const userStr = sessionStorage.getItem("user");
				this.winner = userStr ? JSON.parse(userStr).username : this.player1;
			} else {
				this.winner = this.player1;
			}
			this.gameStarted = false;
			if (this.isTournament === false)
				this.saveMatchResult();
		} else if (this.score2 >= 5) {
			this.gameOver = true;
			this.winner = this.isAIGame ? t("ai") : this.player2;
			this.gameStarted = false;
			if (this.isTournament === false)
				this.saveMatchResult();
		}
	}

	private async saveMatchResult(): Promise<void> {
		try {
			const token = sessionStorage.getItem('authToken');
			if (!token) {
				console.log('No auth token, match not saved');
				return;
			}

			const durationSeconds = Math.floor((Date.now() - this.startTime) / 1000);
			const gameMode = this.isAIGame ? 'ai' : 'local';

			const matchData = {
				player1_score: this.score1,
				player2_score: this.score2,
				game_mode: gameMode,
				duration_seconds: durationSeconds
			};

			console.log('Saving match:', matchData);

			const response = await fetch('/api/auth/save-match', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Authorization': `Bearer ${token}`
				},
				body: JSON.stringify(matchData)
			});

			if (response.ok) {
				const data = await response.json();
				console.log(`Match saved successfully (ID: ${data.matchId})`);
			} else {
				const error = await response.json();
				console.error('Failed to save match:', error);
			}
		} catch (error) {
			console.error(' Error saving match:', error);
		}
	}

	getState(): gameState {
		return {
			ball: {
				x: this.ball.x,
				y: this.ball.y,
				radius: this.ball.radius,
				speed: this.ball.speed,
				vx: this.ball.vx,
				vy: this.ball.vy
			},
			pad1: {
				x: this.pad1.x,
				y: this.pad1.y,
				width: this.PAD_WIDTH,
				height: this.PAD_HEIGHT
			},
			pad2: {
				x: this.pad2.x,
				y: this.pad2.y,
				width: this.PAD_WIDTH,
				height: this.PAD_HEIGHT
			},
			score1: this.score1,
			score2: this.score2,
			gameStarted: this.gameStarted,
			gameOver: this.gameOver,
			winner: this.winner,
			canvasWidth: this.DocWidth,
			canvasHeight: this.DocHeight,
			countdown: this.countdown,
			isTournament: this.isTournament
		};
	}
}
