// srcs/module/backend/models/Message.js

const db = require('../database/connection');

class Message
{
	static create(senderId, receiverId, content)
	{
		const parisTime = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');
		// "sv-SE" donne un format ISO local lisible par SQLite : 2025-10-21 22:15:00

		const stmt = db.prepare(`
			INSERT INTO messages (sender_id, receiver_id, content, created_at)
			VALUES (?, ?, ?, ?)
		`);

		try {
			const result = stmt.run(senderId, receiverId, content, parisTime);
			return {
				id: result.lastInsertRowid,
				senderId,
				receiverId,
				content,
				isRead: false,
				createdAt: parisTime
			};
		} catch (error) {
			console.error('Fatal error while processing message: ', error);
			throw error;
		}
	}

	// Recupere l'historique des messages entre deux user
	static getConversation(userId1, userId2, limit = 50)
	{
		const stmt = db.prepare(`
			SELECT
				m.id,
				m.sender_id as senderId,
				m.receiver_id as receiverId,
				m.content,
				m.is_read as isRead,
				m.created_at as createdAt,
				u.username as senderUsername
			FROM messages m
			JOIN users u ON m.sender_id = u.id
			WHERE
				(m.sender_id = ? AND m.receiver_id = ?) OR
				(m.sender_id = ? AND m.receiver_id = ?)
			ORDER BY m.created_at DESC
			LIMIT ?
		`);

		const messages = stmt.all(userId1, userId2, userId2, userId1, limit);
		// Inverser pour avoir les plus anciens en premier
		return messages.reverse();
	}

	//Permet d’afficher la liste des conversations d’un utilisateur
	// avec pour chacune le dernier message et le nombre de messages non lus
	static getUserConversations(userId)
	{
		const stmt = db.prepare(`
			WITH LastMessages AS (
				SELECT
					CASE
						WHEN sender_id = ? THEN receiver_id
						ELSE sender_id
					END as otherUserId,
					MAX(created_at) as lastMessageAt
				FROM messages
				WHERE sender_id = ? OR receiver_id = ?
				GROUP BY otherUserId
			)
			SELECT
				lm.otherUserId,
				u.username as otherUsername,
				u.avatar_remote_url,
				u.avatar_updated_at,
				m.content as lastMessage,
				m.created_at as lastMessageAt,
				m.sender_id as lastMessageSenderId,
				(
					SELECT COUNT(*)
					FROM messages m2
					WHERE m2.receiver_id = ?
						AND m2.sender_id = lm.otherUserId
						AND m2.is_read = 0
				) as unreadCount
			FROM LastMessages lm
			JOIN messages m ON m.created_at = lm.lastMessageAt
				AND (
					(m.sender_id = ? AND m.receiver_id = lm.otherUserId)
					OR (m.receiver_id = ? AND m.sender_id = lm.otherUserId)
				)
			JOIN users u ON u.id = lm.otherUserId
			ORDER BY lm.lastMessageAt DESC
		`);

		return stmt.all(userId, userId, userId, userId, userId, userId);
	}

	//Marque tous les messages d'une conversation comme lus
	static markAsRead(receiverId, senderId)
	{
		const stmt = db.prepare(`
			UPDATE messages
			SET is_read = 1
			WHERE receiver_id = ? AND sender_id = ? AND is_read = 0
		`);

		stmt.run(receiverId, senderId);
	}

	// Compte le nombre total de messages non lus pour un utilisateur, pas utilise
	static getUnreadCount(userId)
	{
		const stmt = db.prepare(`
			SELECT COUNT(*) as count
			FROM messages
			WHERE receiver_id = ? AND is_read = 0
		`);

		const result = stmt.get(userId);
		return result.count;
	}


	// Supprime tous les messages d'une conversation (pour nettoyage/test), pas utilise
	static deleteConversation(userId1, userId2)
	{
		const stmt = db.prepare(`
			DELETE FROM messages
			WHERE
				(sender_id = ? AND receiver_id = ?) OR
				(sender_id = ? AND receiver_id = ?)
		`);

		stmt.run(userId1, userId2, userId2, userId1);
	}
}

module.exports = Message;
