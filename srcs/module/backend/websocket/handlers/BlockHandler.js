// srcs/module/backend/websocket/handlers/BlockHandler.js

const BlockedUser = require('../../models/BlockedUser');
const wsManager = require('../WebSocketManager');

class BlockHandler
{

	static handleBlockUser(socket, blockerId, data)
	{
		try {
			const { blockedId } = data;

			// Validation
			if (!blockedId || typeof blockedId !== 'number')
			{
				socket.send(JSON.stringify({
					channel: 'block',
					type: 'error',
					message: 'blockedId invalid'
				}));
				return;
			}

			// Bloquer l'utilisateur
			const block = BlockedUser.block(blockerId, blockedId);

			// Confirmer au client qui a bloqué
			socket.send(JSON.stringify({
				channel: 'block',
				type: 'blockSuccess',
				blockedUserId: blockedId,
				blockedAt: block.blockedAt
			}));

			// Notifier l'utilisateur qui a été bloqué (si connecté)
			wsManager.sendToUser(blockedId, {
				channel: 'block',
				type: 'userBlocked',
				blockerId: blockerId
			});

		// console.log(`[BlockHandler] User ${blockerId} a bloqué user ${blockedId}`);
		} catch (error) {
			console.error('[BlockHandler] Error handleBlockUser:', error);
			socket.send(JSON.stringify({
				channel: 'block',
				type: 'error',
				message: error.message || 'Error: unable to block the user'
			}));
		}
	}

	static handleUnblockUser(socket, blockerId, data)
	{
		try {
			const { unblockedId } = data;

			// Validation
			if (!unblockedId || typeof unblockedId !== 'number') {
				socket.send(JSON.stringify({
					channel: 'block',
					type: 'error',
					message: 'unblockedId invalid'
				}));
				return;
			}

			// Débloquer l'utilisateur
			const success = BlockedUser.unblock(blockerId, unblockedId);

			if (success) {
				// Confirmer au client qui a débloqué
				socket.send(JSON.stringify({
					channel: 'block',
					type: 'unblockSuccess',
					unblockedUserId: unblockedId
				}));

				// Notifier l'utilisateur qui a été débloqué (si connecté)
				wsManager.sendToUser(unblockedId, {
					channel: 'block',
					type: 'userUnblocked',
					unblockerId: blockerId
				});

				console.log(`[BlockHandler] User ${blockerId} a débloqué user ${unblockedId}`);
			} else {
				socket.send(JSON.stringify({
					channel: 'block',
					type: 'error',
					message: 'User not blocked'
				}));
			}
		} catch (error) {
			console.error('[BlockHandler] Error handleUnblockUser:', error);
			socket.send(JSON.stringify({
				channel: 'block',
				type: 'error',
				message: 'Error: unable to unblock the user'
			}));
		}
	}

	static handleGetBlockedUsers(socket, userId)
	{
		try {
			const blockedUsers = BlockedUser.getBlockedUsers(userId);

			socket.send(JSON.stringify({
				channel: 'block',
				type: 'blockedUsersList',
				blockedUsers
			}));

			console.log(`[BlockHandler] List of blocked users: ${userId}: ${blockedUsers.length} users`);
		} catch (error) {
			console.error('[BlockHandler] Error handleGetBlockedUsers:', error);
			socket.send(JSON.stringify({
				channel: 'block',
				type: 'error',
				message: 'Error: unable to retrieve blocked users list'
			}));
		}
	}

	static handleCheckBlocked(socket, userId, data)
	{
		try {
			const { otherUserId } = data;

			if (!otherUserId) {
				socket.send(JSON.stringify({
					channel: 'block',
					type: 'error',
					message: 'otherUserId required'
				}));
				return;
			}

			const blockStatus = BlockedUser.isBlockedBidirectional(userId, otherUserId);

			socket.send(JSON.stringify({
				channel: 'block',
				type: 'blockStatus',
				otherUserId,
				isBlocked: blockStatus.isBlocked,
				blocker: blockStatus.blocker
			}));
		} catch (error) {
			console.error('[BlockHandler] Error handleCheckBlocked:', error);
			socket.send(JSON.stringify({
				channel: 'block',
				type: 'error',
				message: 'Error: unable to retrieve blocking status'
			}));
		}
	}

	static handleBlockMessage(socket, userId, data)
	{
		const { type } = data;

		switch (type) {
			case 'blockUser':
				this.handleBlockUser(socket, userId, data);
				break;
			case 'unblockUser':
				this.handleUnblockUser(socket, userId, data);
				break;
			case 'getBlockedUsers':
				this.handleGetBlockedUsers(socket, userId);
				break;
			case 'checkBlocked':
				this.handleCheckBlocked(socket, userId, data);
				break;
			default:
				socket.send(JSON.stringify({
					channel: 'block',
					type: 'error',
					message: `Error: unknown message type: ${type}`
				}));
		}
	}
}

module.exports = BlockHandler;
