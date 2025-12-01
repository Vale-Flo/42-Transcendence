const db = require('../database/connection');

class Friendship
{
	static sendRequest(requesterId, addresseeId)
	{
		const parisTime = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');

		if (requesterId === addresseeId)
			throw new Error('Vous ne pouvez pas vous ajouter vous-même comme ami');

		if (this.areFriends(requesterId, addresseeId))
			throw new Error('Vous êtes déjà amis');

		const inverseRequest = db.prepare(`
			SELECT id FROM friendships
			WHERE status = 'pending'
			AND requester_id = ? AND addressee_id = ?
		`).get(addresseeId, requesterId);

		if (inverseRequest)
		{
			this.acceptRequest(inverseRequest.id, requesterId);
			return this.getById(inverseRequest.id);
		}

		const directRequest = db.prepare(`
			SELECT id, status FROM friendships
			WHERE requester_id = ? AND addressee_id = ?
		`).get(requesterId, addresseeId);

		if (directRequest)
		{
			if (directRequest.status === 'pending')
				throw new Error('Une demande d\'ami est déjà en attente');
			else if (directRequest.status === 'declined')
				db.prepare(`DELETE FROM friendships WHERE id = ?`).run(directRequest.id);
		}

		const stmt = db.prepare(`
			INSERT INTO friendships (requester_id, addressee_id, status, created_at, updated_at)
			VALUES (?, ?, 'pending', ?, ?)
		`);

		try {
			const result = stmt.run(requesterId, addresseeId, parisTime, parisTime);
			return {
				id: result.lastInsertRowid,
				requesterId,
				addresseeId,
				status: 'pending',
				createdAt: parisTime,
				updatedAt: parisTime
			};
		} catch (error) {
			if (error.message.includes('UNIQUE constraint failed'))
				throw new Error('Une demande d\'ami existe déjà');
			throw error;
		}
	}

	static acceptRequest(friendshipId, userId)
	{
		const parisTime = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');

		const friendship = this.getById(friendshipId);
		if (!friendship)
			throw new Error('Demande d\'ami introuvable');

		if (friendship.addressee_id !== userId)
			throw new Error('Vous ne pouvez pas accepter cette demande');

		if (friendship.status !== 'pending')
			throw new Error('Cette demande a déjà été traitée');

		const stmt = db.prepare(`
			UPDATE friendships
			SET status = 'accepted', updated_at = ?
			WHERE id = ? AND status = 'pending'
		`);

		const result = stmt.run(parisTime, friendshipId);
		return result.changes > 0;
	}

	static declineRequest(friendshipId, userId)
	{
		const friendship = this.getById(friendshipId);
		if (!friendship)
			throw new Error('Demande d\'ami introuvable');

		if (friendship.addressee_id !== userId)
			throw new Error('Vous ne pouvez pas refuser cette demande');

		if (friendship.status !== 'pending')
			throw new Error('Cette demande a déjà été traitée');

		const stmt = db.prepare(`
			DELETE FROM friendships
			WHERE id = ? AND status = 'pending'
		`);

		const result = stmt.run(friendshipId);
		return result.changes > 0;
	}

	static removeFriend(userId, friendId)
	{
		const stmt = db.prepare(`
			DELETE FROM friendships
			WHERE status = 'accepted'
			AND (
				(requester_id = ? AND addressee_id = ?)
				OR (requester_id = ? AND addressee_id = ?)
			)
		`);

		const result = stmt.run(userId, friendId, friendId, userId);
		return result.changes > 0;
	}

	static getFriends(userId)
	{
		const stmt = db.prepare(`
			SELECT
				f.id,
				f.requester_id,
				f.addressee_id,
				f.status,
				f.created_at,
				CASE
					WHEN f.requester_id = ? THEN u2.id
					ELSE u1.id
				END as friendId,
				CASE
					WHEN f.requester_id = ? THEN u2.username
					ELSE u1.username
				END as friendUsername,
				CASE
					WHEN f.requester_id = ? THEN u2.email
					ELSE u1.email
				END as friendEmail
			FROM friendships f
			JOIN users u1 ON f.requester_id = u1.id
			JOIN users u2 ON f.addressee_id = u2.id
			WHERE (f.requester_id = ? OR f.addressee_id = ?)
				AND f.status = 'accepted'
			ORDER BY f.created_at DESC
		`);

		return stmt.all(userId, userId, userId, userId, userId);
	}

	static getPendingRequests(userId)
	{
		const stmt = db.prepare(`
			SELECT
				f.id,
				f.requester_id as requesterId,
				f.addressee_id as addresseeId,
				f.status,
				f.created_at as createdAt,
				u.username as requesterUsername,
				u.email as requesterEmail
			FROM friendships f
			JOIN users u ON f.requester_id = u.id
			WHERE f.addressee_id = ? AND f.status = 'pending'
			ORDER BY f.created_at DESC
		`);

		return stmt.all(userId);
	}

	static getSentRequests(userId)
	{
		const stmt = db.prepare(`
			SELECT
				f.id,
				f.requester_id as requesterId,
				f.addressee_id as addresseeId,
				f.status,
				f.created_at as createdAt,
				u.username as addresseeUsername,
				u.email as addresseeEmail
			FROM friendships f
			JOIN users u ON f.addressee_id = u.id
			WHERE f.requester_id = ? AND f.status = 'pending'
			ORDER BY f.created_at DESC
		`);

		return stmt.all(userId);
	}

	static areFriends(userId1, userId2)
	{
		const stmt = db.prepare(`
			SELECT COUNT(*) as count
			FROM friendships
			WHERE status = 'accepted'
			AND (
				(requester_id = ? AND addressee_id = ?)
				OR (requester_id = ? AND addressee_id = ?)
			)
		`);

		const result = stmt.get(userId1, userId2, userId2, userId1);
		return result.count > 0;
	}

	//plus utilise, a voir
	static hasPendingRequest(userId1, userId2)
	{
		const stmt = db.prepare(`
			SELECT COUNT(*) as count
			FROM friendships
			WHERE status = 'pending'
			AND (
				(requester_id = ? AND addressee_id = ?)
				OR (requester_id = ? AND addressee_id = ?)
			)
		`);

		const result = stmt.get(userId1, userId2, userId2, userId1);
		return result.count > 0;
	}

	static countFriends(userId)
	{
		const stmt = db.prepare(`
			SELECT COUNT(*) as count
			FROM friendships
			WHERE status = 'accepted'
			AND (
				requester_id = ?
				OR addressee_id = ?
			)
		`);

		const result = stmt.get(userId, userId);
		return result?.count ?? 0;
	}

	static getFriendshipStatus(userId1, userId2)
	{
		const stmt = db.prepare(`
			SELECT id, requester_id, addressee_id, status
			FROM friendships
			WHERE (
				(requester_id = ? AND addressee_id = ?)
				OR (requester_id = ? AND addressee_id = ?)
			)
			ORDER BY created_at DESC
			LIMIT 1
		`);

		return stmt.get(userId1, userId2, userId2, userId1);
	}

	static getRelationshipStatus(viewerId, otherUserId)
	{
		if (viewerId === otherUserId)
			return 'self';

		const friendship = this.getFriendshipStatus(viewerId, otherUserId);
		if (!friendship)
			return 'none';

		if (friendship.status === 'accepted')
			return 'friends';

		if (friendship.status === 'pending')
			return friendship.requester_id === viewerId ? 'outgoing' : 'incoming';

		return 'none';
	}

	static getById(friendshipId)
	{
		const stmt = db.prepare(`
			SELECT
				f.id,
				f.requester_id,
				f.addressee_id,
				f.status,
				f.created_at,
				f.updated_at,
				u1.username as requesterUsername,
				u2.username as addresseeUsername
			FROM friendships f
			JOIN users u1 ON f.requester_id = u1.id
			JOIN users u2 ON f.addressee_id = u2.id
			WHERE f.id = ?
		`);

		return stmt.get(friendshipId);
	}
}

module.exports = Friendship;
