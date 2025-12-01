const Game = require('../../game/Game');
const WebSocketManager = require('../WebSocketManager');
const Match = require('../../models/Match');

const MESSAGE_KEYS = {
	roomNotFound: 'game.notifications.roomNotFound',
	alreadyInRoom: 'game.notifications.alreadyInRoom',
	roomFull: 'game.notifications.roomFull',
	needSecondPlayer: 'game.notifications.needSecondPlayer',
	opponentDisconnected: 'game.notifications.opponentDisconnected',
	gameStarted: 'game.notifications.gameStarted'
};

class GameRoomHandler {
	constructor() {
		this.gameRooms = new Map(); // roomId → { game, players, keyStates, loop }
		console.log('GameRoomHandler initialized');
	}

	handleMessage(userId, data) {
		console.log(`${userId} sent a message:`, data.type);

		switch (data.type) {
			case "createGame":
				this.createGame(userId);
				break;

			case "joinGame":
				this.joinGame(userId, data.roomId);
				break;
			case "listRooms":
				const rooms = this.listRooms();
				WebSocketManager.sendToUser(userId, {
					channel: "game",
					type: "roomsList",
					rooms
				});
				break;
			case "start":
				this.startGame(userId);
				break;
			case "leaveGame":
				this.leaveGame(userId);
				break;

			case "keydown":
			case "keyup":
				this.handleInput(userId, data);
				break;

			case 'reset':
				this.resetGame(userId);
				break;

			default:
				console.warn(`Unknown message type: ${data.type}`);
		}
	}

	sendGameMessage(userId, payload) {
		WebSocketManager.sendToUser(userId, {
			channel: "game",
			...payload
		});
	}

	sendGameError(userId, messageKey, fallbackMessage, extra = {}) {
		this.sendGameMessage(userId, {
			type: "error",
			messageKey,
			message: fallbackMessage,
			level: "error",
			...extra
		});
	}

	broadcastGameMessage(playerIds, payload) {
		WebSocketManager.broadcastToUsers(playerIds, {
			channel: "game",
			...payload
		});
	}

	createGame(userId) {
		const existingRoom = this.findRoomByUser(userId);
		if (existingRoom) {
			const existingRoomId = this.getRoomId(existingRoom);
			console.log(`User ${userId} already in room ${existingRoomId}`);
			WebSocketManager.sendToUser(userId, {
				channel: 'game',
				type: 'error',
				message: "You are already in a room"
			});
			return;
		}
		const roomId = `game_${Date.now()}_${userId}`;
		const game = new Game();

		this.gameRooms.set(roomId, {
			game,
			players: [userId],
			player1Id: userId,
			player2Id: null,
			keyStates: {
				[userId]: { up: false, down: false }
			},
			loop: null,
			startTime: null,
			gameSaved: false
		});

		console.log(`Room ${roomId} created by user ${userId}`);

		WebSocketManager.sendToUser(userId, {
			channel: "game",
			type: "gameCreated",
			roomId,
			playerNumber: 1
		});
	}
	createGameFromInvitation(roomId, player1Id, player2Id) {
		const game = new Game();

		const player1ExistingRoom = this.findRoomEntryByUser(player1Id);
		if (player1ExistingRoom)
			this.removePlayerFromRoom(player1Id, { notifyOpponent: true, closeRoom: true });

		const player2ExistingRoom = this.findRoomEntryByUser(player2Id);
		if (player2ExistingRoom)
			this.removePlayerFromRoom(player2Id, { notifyOpponent: true, closeRoom: true });

		this.gameRooms.set(roomId, {
			game,
			players: [player1Id, player2Id],
			player1Id,
			player2Id,
			keyStates: {
				[player1Id]: { up: false, down: false },
				[player2Id]: { up: false, down: false }
			},
			loop: null,
			startTime: null,
			gameSaved: false
		});

		console.log(`Room ${roomId} created (players: ${player1Id}, ${player2Id})`);

		// Notifier les deux joueurs avec leur numéro respectif
		WebSocketManager.sendToUser(player1Id, {
			channel: 'game',
			type: 'gameCreated',
			roomId,
			playerNumber: 1
		});

		WebSocketManager.sendToUser(player2Id, {
			channel: 'game',
			type: 'gameCreated',
			roomId,
			playerNumber: 2
		});

		// Notifier que les deux joueurs sont presents
		WebSocketManager.broadcastToUsers([player1Id, player2Id], {
			channel: 'game',
			type: 'playerJoined',
			roomId,
			playersCount: 2
		});

		return roomId;
	}

	joinGame(userId, roomId) {
		const existingEntry = this.findRoomEntryByUser(userId);
		if (existingEntry && existingEntry.roomId !== roomId) {
			console.log(`User ${userId} leaving room ${existingEntry.roomId} to join ${roomId}`);
			this.removePlayerFromRoom(userId, {
				notifyOpponent: true,
				closeRoom: true
			});
		}

		const room = this.gameRooms.get(roomId);

		if (!room) {
			this.sendGameError(userId, MESSAGE_KEYS.roomNotFound, 'Room not found.');
			return;
		}

		if (room.players.includes(userId)) {
			this.sendGameError(userId, MESSAGE_KEYS.alreadyInRoom, "You are already in this room.");
			return;
		}

		if (room.players.length >= 2) {
			this.sendGameError(userId, MESSAGE_KEYS.roomFull, "This match is already full.");
			return;
		}

		room.players.push(userId);
		room.player2Id = userId;
		room.keyStates[userId] = { up: false, down: false };

		console.log(`User ${userId} has joined room ${roomId}`);

		WebSocketManager.broadcastToUsers(room.players, {
			channel: 'game',
			type: 'playerJoined',
			roomId,
			playerNumber: room.players.indexOf(userId) + 1,
			playersCount: room.players.length
		});
	}

	startGame(userId) {
		const room = this.findRoomByUser(userId);
		if (!room) {
			console.warn(`User ${userId} is not in a room`);
			this.sendGameError(userId, MESSAGE_KEYS.roomNotFound, 'Room not found.');
			return;
		}

		if (room.players.length < 2) {
			this.sendGameError(userId, MESSAGE_KEYS.needSecondPlayer, 'You need two players to start the match.');
			return;
		}

		if (room.loop) {
			console.warn('Game is already running');
			return;
		}

		const { game, players, keyStates } = room;
		game.start();
		room.startTime = Date.now();

		console.log(`Game started with ${players.length} players`);

		this.broadcastGameMessage(players, {
			type: 'gameStarted',
			messageKey: MESSAGE_KEYS.gameStarted,
			message: 'Match started!',
			level: 'info'
		});

		// Boucle de jeu 60 FPS
		room.loop = setInterval(() => {
			// Applique les inputs de tous les joueurs
			players.forEach((playerId, index) => {
				const playerNum = index + 1;
				if (keyStates[playerId].up) game.movePad(playerNum, 'up');
				if (keyStates[playerId].down) game.movePad(playerNum, 'down');
			});

			game.update();

			// CHECK IF GAME ENDED AND SAVE TO DATABASE
			if (game.gameOver && !room.gameSaved) {
				this.handleGameEnd(room);
				room.gameSaved = true;
			}

			WebSocketManager.broadcastToUsers(players, {
				channel: 'game',
				type: 'gameState',
				state: game.getState()
			});
		}, 1000 / 60);
	}

	handleGameEnd(room) {
		const game = room.game;
		if (game.winner === "Player 1") {
			game.winner = WebSocketManager.getClient(room.player1Id)?.user?.username || "Player 1";
		} else if (game.winner === "Player 2") {
			game.winner = WebSocketManager.getClient(room.player2Id)?.user?.username || "Player 2";
		}
		try {
			const duration = Math.floor((Date.now() - room.startTime) / 1000);

			const matchId = Match.create({
				player1_id: room.player1Id,
				player2_id: room.player2Id,
				player1_score: game.score1,
				player2_score: game.score2,
				winner_id: game.score1 >= 5 ? room.player1Id : room.player2Id,
				game_mode: 'online',
				duration_seconds: duration
			});

			console.log(`Match saved (ID: ${matchId}): ${game.score1}-${game.score2} (duration: ${duration}s)`);
		} catch (error) {
			console.error('Error saving match:', error);
		}
	}

	handleInput(userId, data) {
		const room = this.findRoomByUser(userId);
		if (!room)
			return;

		const keyStates = room.keyStates[userId];
		if (!keyStates)
			return;

		const isDown = (data.type === 'keydown');

		// Map des touches selon le numéro du joueur
		if (data.key === 'w' || data.key === 'o') {
			keyStates.up = isDown;
		}
		if (data.key === 's' || data.key === 'l') {
			keyStates.down = isDown;
		}
	}

	resetGame(userId) {
		const room = this.findRoomByUser(userId);
		if (!room)
			return;

		room.game.reset();
		room.gameSaved = false;
		room.startTime = null;

		if (room.loop) {
			clearInterval(room.loop);
			room.loop = null;
		}

		console.log("Game reinitialized");

		WebSocketManager.broadcastToUsers(room.players, {
			channel: 'game',
			type: 'gameReset',
			state: room.game.getState(),
			playersCount: room.players.length
		});
	}

	handleDisconnect(userId) {
		const entry = this.findRoomEntryByUser(userId);
		if (!entry) {
			console.log(`User ${userId} is not in any room`);
			return;
		}

		const { roomId, room } = entry;
		console.log(`User ${userId} has disconnected from room ${roomId}`);

		if (room.loop) {
			clearInterval(room.loop);
			room.loop = null;
		}

		const remainingPlayers = room.players.filter(id => id !== userId);
		room.players = room.players.filter(id => id !== userId);
		delete room.keyStates[userId];

		if (remainingPlayers.length > 0) {
			WebSocketManager.broadcastToUsers(remainingPlayers, {
				channel: 'game',
				type: 'opponentDisconnected',
				messageKey: MESSAGE_KEYS.opponentDisconnected,
				message: 'Your opponent has disconnected',
				level: 'warning'
			});
		}

		// Supprimer la room (qu'elle soit vide ou non)
		this.gameRooms.delete(roomId);
		console.log(`Room ${roomId} deleted (player disconnected)`);
	}

	findRoomByUser(userId) {
		for (const room of this.gameRooms.values()) {
			if (room.players.includes(userId))
				return room;
		}
		return null;
	}

	findRoomEntryByUser(userId) {
		for (const [roomId, room] of this.gameRooms.entries()) {
			if (room.players.includes(userId))
				return { roomId, room };
		}
		return null;
	}

	leaveGame(userId) {
		const result = this.removePlayerFromRoom(userId, { notifyOpponent: true, closeRoom: true });
		if (!result)
			return;

		WebSocketManager.sendToUser(userId, {
			channel: 'game',
			type: 'leftRoom',
			roomId: result.roomId
		});
	}

	removePlayerFromRoom(userId, options = {}) {
		const { notifyOpponent = false, closeRoom = false } = options;
		const entry = this.findRoomEntryByUser(userId);
		if (!entry)
			return null;

		const { roomId, room } = entry;
		console.log(`Player ${userId} has left the room ${roomId}`);

		if (room.loop) {
			clearInterval(room.loop);
			room.loop = null;
		}

		const remainingPlayers = room.players.filter(id => id !== userId);

		room.players = room.players.filter(id => id !== userId);
		delete room.keyStates[userId];

		if (notifyOpponent && remainingPlayers.length > 0) {
			this.broadcastGameMessage(remainingPlayers, {
				type: 'opponentDisconnected',
				messageKey: MESSAGE_KEYS.opponentDisconnected,
				message: 'Your opponent has disconnected',
				level: 'warning'
			});
		}
		if (closeRoom || room.players.length === 0) {
			this.gameRooms.delete(roomId);
			console.log(`Room ${roomId} closed (${closeRoom ? 'requested' : 'empty room'})`);
		}

		return { roomId, room };
	}

	getRoomId(room) {
		for (const [id, r] of this.gameRooms.entries()) {
			if (r === room)
				return id;
		}
		return null;
	}

	listRooms() {
		return Array.from(this.gameRooms.entries()).map(([roomId, room]) => ({
			roomId,
			playersCount: room.players.length,
			isStarted: room.loop !== null
		}));
	}
}

module.exports = new GameRoomHandler();
