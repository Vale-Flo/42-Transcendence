// srcs/module/backend/websocket/handlers/ChatHandler.js

const Message = require('../../models/Message');
const BlockedUser = require('../../models/BlockedUser');
const wsManager = require('../WebSocketManager');
const { resolveAvatarUrlForResponse } = require('../../services/avatarService');

class ChatHandler {
	// Rate limiting: Map userId -> timestamp du dernier message
	static lastMessageTime = new Map();
	static MESSAGE_COOLDOWN_MS = 1000; // 1 message par seconde

	static handleChatMessage(socket, userId, data) {
		const { type } = data;

		switch (type) {
			case 'sendMessage':
				this.handleSendMessage(socket, userId, data);
				break;
			case 'getConversations':
				this.handleGetConversations(socket, userId);
				break;
			case 'getMessages':
				this.handleGetMessages(socket, userId, data);
				break;
			case 'markAsRead':
				this.handleMarkAsRead(socket, userId, data);
				break;
			case 'getOnlineUsers':
				this.handleGetOnlineUsers(socket, userId);
				break;
			default:
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: `Error: unknown message type: ${type}`
				}));
		}
	}

	static handleSendMessage(socket, senderId, data) {
		try {
			const { receiverId, content } = data;

			// Rate limiting: vérifier si l'utilisateur envoie trop rapidement
			const now = Date.now();
			const lastTime = this.lastMessageTime.get(senderId) || 0;

			if (now - lastTime < this.MESSAGE_COOLDOWN_MS) {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'You are too fast !'
				}));
				return;
			}

			if (!receiverId || !content || typeof content !== 'string') {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'Invalid request: receiverId and content are required'
				}));
				return;
			}

			if (content.trim().length === 0) {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'Message cannot be empty'
				}));
				return;
			}

			if (content.length > 1000) {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'Message too long (1000 characters max)'
				}));
				return;
			}

			// Verif que le receiverId existe en bdd
			const User = require('../../models/User');
			const receiverExists = User.findById(receiverId);

			if (!receiverExists) {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'Error: unable to find the destinating user'
				}));
				return;
			}

			// Vérifier si l'un des utilisateurs a bloque l'autre
			const blockStatus = BlockedUser.isBlockedBidirectional(senderId, receiverId);
			if (blockStatus.isBlocked) {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'Error: unable to send the message'
				}));
				return;
			}

			this.lastMessageTime.set(senderId, Date.now());

			// message -> base de données
			const message = Message.create(senderId, receiverId, content.trim());

			wsManager.sendToUser(receiverId, {
				channel: 'chat',
				type: 'newMessage',
				...message,
				senderUsername: wsManager.getClient(senderId)?.user?.username || 'Anonymous'
			});

			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'messageSent',
				message
			}));

			// console.log(`Message envoyé : ${senderId} → ${receiverId}`);
		} catch (error) {
			console.error('Error handleSendMessage:', error);
			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'error',
				message: 'Error: unable to send message'
			}));
		}
	}

	static handleGetConversations(socket, userId) {
		try {
			const conversations = Message.getUserConversations(userId).map((conversation) => {
				const avatarUrl = resolveAvatarUrlForResponse({
					id: conversation.otherUserId,
					avatar_remote_url: conversation.avatar_remote_url,
					avatar_updated_at: conversation.avatar_updated_at
				});
				const { avatar_remote_url, avatar_updated_at, ...rest } = conversation;
				return {
					...rest,
					avatarUrl
				};
			});

			// console.log(`[ChatHandler] Conversations récupérées pour user ${userId}: ${conversations.length} conversations`);
			// console.log(`[ChatHandler] Conversations:`, JSON.stringify(conversations, null, 2));

			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'conversationsList',
				conversations
			}));
		} catch (error) {
			console.error('Error handleGetConversations:', error);
			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'error',
				message: 'Error: unable to retrieve conversation'
			}));
		}
	}

	static handleGetMessages(socket, userId, data) {
		try {
			const { otherUserId, limit } = data;

			if (!otherUserId) {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'otherUserId required'
				}));
				return;
			}

			const messages = Message.getConversation(userId, otherUserId, limit || 50);

			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'messageHistory',
				otherUserId,
				messages
			}));

			// console.log(`Historique récupéré : user ${userId} ↔ user ${otherUserId}`);
		} catch (error) {
			console.error('Error handleGetMessages:', error);
			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'error',
				message: 'Error: unable to retrieve message'
			}));
		}
	}

	static handleMarkAsRead(socket, userId, data) {
		try {
			const { otherUserId } = data;

			if (!otherUserId) {
				socket.send(JSON.stringify({
					channel: 'chat',
					type: 'error',
					message: 'otherUserId required'
				}));
				return;
			}

			Message.markAsRead(userId, otherUserId);

			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'messagesMarkedAsRead',
				otherUserId
			}));

			// console.log(`Messages marqués comme lus : user ${userId} depuis user ${otherUserId}`);
		} catch (error) {
			console.error('Error handleMarkAsRead:', error);
			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'error',
				message: 'Error: unable to mark the message as read'
			}));
		}
	}

	static handleGetOnlineUsers(socket, userId) {
		try {
			const users = wsManager.getConnectedUsers();

			// enlever l'utilisateur de la liste
			const filteredUsers = users.filter(user => user.userId !== userId);

			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'onlineUsersList',
				users: filteredUsers
			}));

			// console.log(`Liste des utilisateurs en ligne envoyée à user ${userId}`);
		} catch (error) {
			console.error('Error handleGetOnlineUsers:', error);
			socket.send(JSON.stringify({
				channel: 'chat',
				type: 'error',
				message: 'Error: unable to retrieve online users list'
			}));
		}
	}

}

module.exports = ChatHandler;
