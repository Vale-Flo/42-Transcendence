const WebSocketManager = require('../WebSocketManager');
const GameRoomHandler = require('./GameRoomHandler');
const ChatHandler = require("./ChatHandler");
const BlockHandler = require("./BlockHandler");
const GameInvitationHandler = require("./GameInvitationHandler");
const FriendHandler = require('./FriendHandler');

const DUPLICATE_SESSION_CLOSE_CODE = 4403;

class ConnectionHandler {
	handleConnection(socket, userId, user) {
		console.log(`New websocket connection for user: ${userId}`);

		this.kickExistingSession(userId);
		// Enregistrement du client dans le manager
		WebSocketManager.addClient(userId, socket, user);

		// Configuration des event listeners
		this.setupEventListeners(socket, userId);
		this.broadcastOnlineUsersUpdate();
		FriendHandler.notifyFriendsOnlineStatus(userId, true);
	}

	setupEventListeners(socket, userId) {
		// Création des handlers liés au userId
		const messageHandler = (message) => this.handleMessage(userId, message);
		const closeHandler = () => this.handleDisconnection(userId, socket);
		const errorHandler = (error) => this.handleError(userId, error);

		// Enregistrement des event listeners
		socket.on('message', messageHandler);
		socket.on('close', closeHandler);
		socket.on('error', errorHandler);
	}

	handleMessage(userId, message) {
		try {
			const data = JSON.parse(message);
			console.log(`Message from user: ${userId}:`, data);

			// Router vers le bon handler selon le canal
			switch (data.channel) {
				case 'game':
					GameRoomHandler.handleMessage(userId, data);
					break;

				case 'chat':
					ChatHandler.handleChatMessage(WebSocketManager.getClient(userId).socket, userId, data);
					break;

				case 'block':
					BlockHandler.handleBlockMessage(WebSocketManager.getClient(userId).socket, userId, data);
					break;

				case 'gameInvitation':
					GameInvitationHandler.handleMessage(WebSocketManager.getClient(userId).socket, userId, data);
					break;

				case 'friend':
					FriendHandler.handleMessage(WebSocketManager.getClient(userId).socket, userId, data);
					break;

				case 'tournament':
					// TODO: TournamentHandler.handleMessage(userId, data);
					console.log('Tournament not implemented yet');
					break;

				default:
					console.error(`Unknown channel: ${data.channel}`);
					WebSocketManager.sendToUser(userId, {
						type: 'error',
						message: `Unknown channel: ${data.channel}`
					});
			}

		} catch (err) {
			console.error(`Error happened message of user: ${userId}:`, err);
			WebSocketManager.sendToUser(userId, {
				type: 'error',
				message: 'Invalid message'
			});
		}
	}

	handleDisconnection(userId, socket) {
		console.log(`User disconnected ${userId}`);
		this.finalizeDisconnection(userId, socket);
	}

	handleError(userId, error) {
		console.error(`Websocket error of user: ${userId}:`, error);
	}

	broadcastOnlineUsersUpdate() {
		const users = WebSocketManager.getConnectedUsers();

		WebSocketManager.broadcast({
			channel: 'chat',
			type: 'onlineUsersList',
			users
		});
	}

	kickExistingSession(userId) {
		const existing = WebSocketManager.getClient(userId);
		if (!existing)
			return;
		console.warn(`User ${userId} already connected. Terminating previous session.`);
		try {
			existing.socket.send(JSON.stringify({
				channel: 'system',
				type: 'sessionConflict',
				reason: 'duplicateSession'
			}));
		} catch (error) {
			console.warn(`Unable to notify user ${userId} before disconnect`, error);
		}
		this.finalizeDisconnection(userId, existing.socket);
		try {
			existing.socket.close(DUPLICATE_SESSION_CLOSE_CODE, 'session_conflict');
		} catch (error) {
			console.warn(`Unable to close previous socket for user ${userId}`, error);
		}
	}

	finalizeDisconnection(userId, socket) {
		const removed = WebSocketManager.removeClient(userId, socket);
		if (!removed)
			return false;
		FriendHandler.notifyFriendsOnlineStatus(userId, false);
		// Nettoie les ressources
		GameRoomHandler.handleDisconnect(userId);
		// TODO: ChatHandler.handleDisconnect(userId);
		// TODO: TournamentHandler.handleDisconnect(userId);
		this.broadcastOnlineUsersUpdate();
		return true;
	}
}

module.exports = new ConnectionHandler();
