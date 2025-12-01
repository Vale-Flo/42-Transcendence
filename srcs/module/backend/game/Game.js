class Game {
    DocWidth = 800;
    DocHeight = this.DocWidth / 4 * 3;
    PAD_WIDTH = this.DocWidth / 32;
    PAD_HEIGHT = this.PAD_WIDTH * 4;
    BALL_RADIUS = this.PAD_HEIGHT / 10;
    BALL_SPEED = this.DocWidth / 100;
    score1 = 0;
    score2 = 0;
    gameStarted = false;
    gameOver = false;
    winner = "";
    pad1 = {
        x: 50 - this.PAD_WIDTH / 2,
        y: this.DocHeight / 2 - this.PAD_HEIGHT / 2,
        width: 50 - this.PAD_WIDTH / 2,
        height: this.DocHeight / 2 - this.PAD_HEIGHT / 2
    };
    pad2 = {
        x: this.DocWidth - 50 - this.PAD_WIDTH / 2,
        y: this.DocHeight / 2 - this.PAD_HEIGHT / 2,
        width: 50 - this.PAD_WIDTH / 2,
        height: this.DocHeight / 2 - this.PAD_HEIGHT / 2
    };
    ball = {
        x: this.DocWidth / 2,
        y: this.DocHeight / 2,
        radius: this.BALL_RADIUS,
        speed: this.BALL_SPEED,
        vx: this.BALL_SPEED,
        vy: 0
    };
    constructor() {
        this.resetBall();
    }
    start() {
        if (this.gameOver) {
            this.reset();
        }
        this.gameStarted = true;
    }
    reset() {
        this.score1 = 0;
        this.score2 = 0;
        this.gameOver = false;
        this.winner = "";
        this.gameStarted = false;
        this.pad1.y = this.DocHeight / 2 - this.PAD_HEIGHT / 2;
        this.pad2.y = this.DocHeight / 2 - this.PAD_HEIGHT / 2;
        this.pad1.width = this.PAD_WIDTH;
        this.pad1.height = this.PAD_HEIGHT;
        this.pad2.width = this.PAD_WIDTH;
        this.pad2.height = this.PAD_HEIGHT;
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
    movePad(player, direction) {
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

	checkCollision()
	{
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

			// Repositionne la balle pour éviter collision multiple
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

		if (this.ball.x < 0)
		{
			this.score2++;
			this.resetBall();
		}

		if (this.ball.x > this.DocWidth)
		{
			this.score1++;
			this.resetBall();
		}

		// Vérification de la victoire
		if (this.score1 >= 5)
		{
			this.gameOver = true;
			this.winner = "Player 1";
			this.gameStarted = false;
		} else if (this.score2 >= 5) {
			this.gameOver = true;
			this.winner = "Player 2";
			this.gameStarted = false;
		}
	}

    getState() {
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
            canvasHeight: this.DocHeight
        };
	}
}

module.exports = Game;
