const Friendship = require('../../models/Friendship');
const BlockedUser = require('../../models/BlockedUser');
const User = require('../../models/User');
const wsManager = require('../WebSocketManager');

class FriendHandler
{
	static handleMessage(socket, userId, data)
	{
		const { type } = data;

		switch (type) {
			case 'sendRequest':
				this.handleSendRequest(socket, userId, data);
				break;
			case 'acceptRequest':
				this.handleAcceptRequest(socket, userId, data);
				break;
			case 'declineRequest':
				this.handleDeclineRequest(socket, userId, data);
				break;
			case 'removeFriend':
				this.handleRemoveFriend(socket, userId, data);
				break;
			case 'getFriends':
				this.handleGetFriends(socket, userId);
				break;
			case 'getPendingRequests':
				this.handleGetPendingRequests(socket, userId);
				break;
			case 'getSentRequests':
				this.handleGetSentRequests(socket, userId);
				break;
			case 'checkFriendship':
				this.handleCheckFriendship(socket, userId, data);
				break;
			default:
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: `Type inconnu: ${type}`
				}));
		}
	}

	static handleSendRequest(socket, requesterId, data)
	{
		try {
			const { addresseeId } = data;

			if (!addresseeId)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'addresseeId requis'
				}));
				return;
			}

			const addressee = User.findById(addresseeId);
			if (!addressee)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'Utilisateur introuvable'
				}));
				return;
			}

			const blockStatus = BlockedUser.isBlockedBidirectional(requesterId, addresseeId);
			if (blockStatus.isBlocked)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'Impossible d\'envoyer une demande à cet utilisateur'
				}));
				return;
			}

		const friendship = Friendship.sendRequest(requesterId, addresseeId);
		const fullFriendship = Friendship.getById(friendship.id);

		if (fullFriendship.status === 'accepted')
		{
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'requestAccepted',
				friendship: fullFriendship
			}));

			wsManager.sendToUser(addresseeId, {
				channel: 'friend',
				type: 'requestAccepted',
				friendship: fullFriendship
			});

			this.sendFriendsListToUser(requesterId);
			this.sendFriendsListToUser(addresseeId);
		}
		else
		{
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'requestSent',
				friendship: fullFriendship
			}));

			wsManager.sendToUser(addresseeId, {
				channel: 'friend',
				type: 'requestReceived',
				friendship: fullFriendship
			});
		}
		} catch (error) {
			console.error('[FriendHandler] Error handleSendRequest:', error);
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: error.message || 'Erreur lors de l\'envoi de la demande'
			}));
		}
	}

	static handleAcceptRequest(socket, userId, data)
	{
		try {
			const { friendshipId } = data;

			if (!friendshipId)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'friendshipId requis'
				}));
				return;
			}

			Friendship.acceptRequest(friendshipId, userId);

			const friendship = Friendship.getById(friendshipId);

			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'requestAccepted',
				friendship: friendship
			}));

			wsManager.sendToUser(friendship.requester_id, {
				channel: 'friend',
				type: 'requestAccepted',
				friendship: friendship
			});

			this.sendFriendsListToUser(userId);
			this.sendFriendsListToUser(friendship.requester_id);

		} catch (error) {
			console.error('[FriendHandler] Error handleAcceptRequest:', error);
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: error.message || 'Erreur lors de l\'acceptation'
			}));
		}
	}

	static handleDeclineRequest(socket, userId, data)
	{
		try {
			const { friendshipId } = data;

			if (!friendshipId)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'friendshipId requis'
				}));
				return;
			}

			const friendship = Friendship.getById(friendshipId);
			if (!friendship)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'Demande introuvable'
				}));
				return;
			}

			Friendship.declineRequest(friendshipId, userId);

			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'requestDeclined',
				friendshipId: friendshipId
			}));

			wsManager.sendToUser(friendship.requester_id, {
				channel: 'friend',
				type: 'requestDeclined',
				friendshipId: friendshipId,
				declinedBy: friendship.addresseeUsername
			});
		} catch (error) {
			console.error('[FriendHandler] Error handleDeclineRequest:', error);
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: error.message || 'Erreur lors du refus'
			}));
		}
	}

	static handleRemoveFriend(socket, userId, data)
	{
		try {
			const { friendId } = data;

			if (!friendId)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'friendId requis'
				}));
				return;
			}

			const friend = User.findById(friendId);
			if (!friend)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'Ami introuvable'
				}));
				return;
			}

			const success = Friendship.removeFriend(userId, friendId);

			if (success)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'friendRemoved',
					friendId: friendId
				}));

				wsManager.sendToUser(friendId, {
					channel: 'friend',
					type: 'friendRemoved',
					friendId: userId
				});

				this.sendFriendsListToUser(userId);
				this.sendFriendsListToUser(friendId);

			}
			else
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'Amitié introuvable'
				}));
			}
		} catch (error) {
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: error.message || 'Erreur lors de la suppression'
			}));
		}
	}

	static handleGetFriends(socket, userId)
	{
		try {
			const friends = Friendship.getFriends(userId);

			const onlineUsers = wsManager.getConnectedUsers();
			const onlineUserIds = new Set(onlineUsers.map(u => u.userId));

			const friendsWithOnlineStatus = friends.map(friend => ({
				...friend, isOnline: onlineUserIds.has(friend.friendId)}));

			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'friendsList',
				friends: friendsWithOnlineStatus
			}));
		} catch (error) {
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: 'Erreur lors de la récupération des amis'
			}));
		}
	}

	static handleGetPendingRequests(socket, userId)
	{
		try {
			const pendingRequests = Friendship.getPendingRequests(userId);

			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'pendingRequestsList',
				requests: pendingRequests
			}));
		} catch (error) {
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: 'Erreur lors de la récupération des demandes'
			}));
		}
	}

	static handleGetSentRequests(socket, userId)
	{
		try {
			const sentRequests = Friendship.getSentRequests(userId);

			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'sentRequestsList',
				requests: sentRequests
			}));
		} catch (error) {
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: 'Erreur lors de la récupération des demandes envoyées'
			}));
		}
	}

	static handleCheckFriendship(socket, userId, data)
	{
		try {
			const { targetUserId } = data;

			if (!targetUserId)
			{
				socket.send(JSON.stringify({
					channel: 'friend',
					type: 'error',
					message: 'targetUserId requis'
				}));
				return;
			}

			const friendship = Friendship.getFriendshipStatus(userId, targetUserId);

			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'friendshipStatus',
				targetUserId: targetUserId,
				friendship: friendship || null,
				areFriends: friendship && friendship.status === 'accepted',
				hasPendingRequest: friendship && friendship.status === 'pending',
				isRequester: friendship ? friendship.requester_id === userId : false
			}));
		} catch (error) {
			socket.send(JSON.stringify({
				channel: 'friend',
				type: 'error',
				message: 'Erreur lors de la vérification'
			}));
		}
	}

	static sendFriendsListToUser(userId)
	{
		const client = wsManager.getClient(userId);
		if (!client)
			return;

		const friends = Friendship.getFriends(userId);
		const onlineUsers = wsManager.getConnectedUsers();
		const onlineUserIds = new Set(onlineUsers.map(u => u.userId));

		const friendsWithOnlineStatus = friends.map(friend => ({
			...friend, isOnline: onlineUserIds.has(friend.friendId) }));

		wsManager.sendToUser(userId, {
			channel: 'friend',
			type: 'friendsList',
			friends: friendsWithOnlineStatus
		});
	}

	static notifyFriendsOnlineStatus(userId, isOnline)
	{
		try {
			const friends = Friendship.getFriends(userId);

			friends.forEach(friend => {
				wsManager.sendToUser(friend.friendId, {
					channel: 'friend',
					type: 'friendOnlineStatusChanged',
					userId: userId,
					isOnline: isOnline
				});
			});
		} catch (error) {
			console.error('[FriendHandler] Error notifyFriendsOnlineStatus:', error);
		}
	}
}

module.exports = FriendHandler;
