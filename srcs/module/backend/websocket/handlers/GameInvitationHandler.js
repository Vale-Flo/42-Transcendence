const GameInvitation = require('../../models/GameInvitation');
const BlockedUser = require('../../models/BlockedUser');
const User = require('../../models/User');
const wsManager = require('../WebSocketManager');
const GameRoomHandler = require('./GameRoomHandler');

class GameInvitationHandler
{

	static cleanupInterval = null;


	static initCleanup()
	{
		if (!this.cleanupInterval)
		{
			// Run cleanup every minute
			this.cleanupInterval = setInterval(() => {
				try {
					GameInvitation.markExpired();
					console.log('[GameInvitationHandler] Expired invitations cleaned up');
				} catch (error) {
					console.error('[GameInvitationHandler] Error during cleanup:', error);
				}
			}, 60000); // 60 seconds
		}
	}

	// Cleanup on shutdown
	static cleanup()
	{
		if (this.cleanupInterval)
		{
			clearInterval(this.cleanupInterval);
			this.cleanupInterval = null;
		}
	}

	static handleMessage(socket, userId, data)
	{
		const { type } = data;

		switch (type) {
			case 'sendInvitation':
				this.handleSendInvitation(socket, userId, data);
				break;
			case 'acceptInvitation':
				this.handleAcceptInvitation(socket, userId, data);
				break;
			case 'declineInvitation':
				this.handleDeclineInvitation(socket, userId, data);
				break;
			case 'cancelInvitation':
				this.handleCancelInvitation(socket, userId, data);
				break;
			case 'getPendingInvitations':
				this.handleGetPending(socket, userId);
				break;
			default:
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: `Error: unknown type: ${type}`
				}));
		}
	}

	static handleSendInvitation(socket, inviterId, data)
	{
		try {
			const { inviteeId } = data;

			if (!inviteeId)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'inviteeId required'
				}));
				return;
			}

			const invitee = User.findById(inviteeId);
			if (!invitee)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'Error: destinating user not found'
				}));
				return;
			}

			if (inviterId === inviteeId)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'You cannot invite yourself'
				}));
				return;
			}

			const blockStatus = BlockedUser.isBlockedBidirectional(inviterId, inviteeId);
			if (blockStatus.isBlocked)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'Error: unable to send message to this user'
				}));
				return;
			}

			const inviteeOnline = wsManager.getClient(inviteeId);
			if (!inviteeOnline)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'This user is offline'
				}));
				return;
			}

			const cancelledInvitations = GameInvitation.cancelPendingBetween(inviterId, inviteeId);
			for (const cancelled of cancelledInvitations)
			{
				wsManager.sendToUser(cancelled.inviter_id, {
					channel: 'gameInvitation',
					type: 'invitationCancelled',
					invitation: cancelled
				});
				wsManager.sendToUser(cancelled.invitee_id, {
					channel: 'gameInvitation',
					type: 'invitationCancelled',
					invitation: cancelled
				});
			}

			const invitation = GameInvitation.create(inviterId, inviteeId);

			const fullInvitation = GameInvitation.getById(invitation.id);

			// Envoyer à l'inviteur
			socket.send(JSON.stringify({
				channel: 'gameInvitation',
				type: 'invitationSent',
				invitation: fullInvitation
			}));

			// Notifier l'invitee
			wsManager.sendToUser(inviteeId, {
				channel: 'gameInvitation',
				type: 'invitationReceived',
				invitation: fullInvitation
			});

			console.log(`Game invitation: ${inviterId} (${fullInvitation.inviterUsername}) → ${inviteeId} (${fullInvitation.inviteeUsername})`);
		} catch (error) {
			console.error('Error handleSendInvitation:', error);
			socket.send(JSON.stringify({
				channel: 'gameInvitation',
				type: 'error',
				message: 'Error: unable to send the invitation'
			}));
		}
	}

	static handleAcceptInvitation(socket, userId, data)
	{
		try {
			const { invitationId } = data;

			if (!invitationId)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'invitationId requis'
				}));
				return;
			}

			const invitation = GameInvitation.getById(invitationId);

			if (!invitation)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'Error: invitation not found'
				}));
				return;
			}

			if (invitation.invitee_id !== userId)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'This is not your invitation'
				}));
				return;
			}

			if (invitation.status !== 'pending')
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'Invitation already used'
				}));
				return;
			}

			// Creer la room de jeu
			const roomId = `game_inv_${Date.now()}_${invitationId}`;

			// Creer la room de jeu avec les deux joueurs
			GameRoomHandler.createGameFromInvitation(roomId, invitation.inviter_id, invitation.invitee_id);

			// Accepter l'invitation
			GameInvitation.accept(invitationId, roomId);

			// Recupwrer l'invitation mise a jour avec le room_id
			const updatedInvitation = GameInvitation.getById(invitationId);

			// Notifier les deux joueurs
			wsManager.sendToUser(userId, {
				channel: 'gameInvitation',
				type: 'invitationAccepted',
				invitation: updatedInvitation
			});

			wsManager.sendToUser(invitation.inviter_id, {
				channel: 'gameInvitation',
				type: 'invitationAccepted',
				invitation: updatedInvitation
			});

			console.log(`Invitation ${invitationId} accepted by ${updatedInvitation.inviteeUsername}, room ${roomId} created`);
		} catch (error) {
			console.error('Error handleAcceptInvitation:', error);
			socket.send(JSON.stringify({
				channel: 'gameInvitation',
				type: 'error',
				message: 'Error: unable to accept the invitation'
			}));
		}
	}

	static handleDeclineInvitation(socket, userId, data)
	{
		try {
			const { invitationId } = data;

			const invitation = GameInvitation.getById(invitationId);

			if (!invitation || invitation.invitee_id !== userId)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'Error: invalid invitation'
				}));
				return;
			}

			GameInvitation.decline(invitationId);

			const updatedInvitation = GameInvitation.getById(invitationId);

			wsManager.sendToUser(invitation.inviter_id, {
				channel: 'gameInvitation',
				type: 'invitationDeclined',
				invitation: updatedInvitation
			});

			socket.send(JSON.stringify({
				channel: 'gameInvitation',
				type: 'invitationDeclined',
				invitation: updatedInvitation
			}));

			console.log(`Invitation ${invitationId} declined by ${updatedInvitation.inviteeUsername}`);
		} catch (error) {
			console.error('Error handleDeclineInvitation:', error);
		}
	}

	static handleCancelInvitation(socket, userId, data)
	{
		try {
			const { invitationId } = data;

			const invitation = GameInvitation.getById(invitationId);

			if (!invitation || invitation.inviter_id !== userId)
			{
				socket.send(JSON.stringify({
					channel: 'gameInvitation',
					type: 'error',
					message: 'Invalid invitation'
				}));
				return;
			}

			GameInvitation.cancel(invitationId, userId);

			const updatedInvitation = GameInvitation.getById(invitationId);

			wsManager.sendToUser(invitation.invitee_id, {
				channel: 'gameInvitation',
				type: 'invitationCancelled',
				invitation: updatedInvitation
			});

			socket.send(JSON.stringify({
				channel: 'gameInvitation',
				type: 'invitationCancelled',
				invitation: updatedInvitation
			}));

			console.log(`Invitation ${invitationId} cancelled by ${updatedInvitation.inviterUsername}`);
		} catch (error) {
			console.error('Error handleCancelInvitation:', error);
		}
	}

	static handleGetPending(socket, userId)
	{
		try {
			const invitations = GameInvitation.getPendingForUser(userId);

			socket.send(JSON.stringify({
				channel: 'gameInvitation',
				type: 'pendingInvitations',
				invitations
			}));
		} catch (error) {
			console.error('Error handleGetPending:', error);
		}
	}
}

module.exports = GameInvitationHandler;
