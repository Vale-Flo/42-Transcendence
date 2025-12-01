// srcs/module/backend/models/GameInvitation.js

const db = require('../database/connection');

class GameInvitation
{
	// Créer une nouvelle invitation
	static create(inviterId, inviteeId, expiresInMinutes = 2)
	{
		const now = new Date();
		const createdAt = now.toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');
		// Honor the contract: expiresInMinutes is expressed in minutes
		// 60,000 ms per minute (previously 30,000 which cut the lifetime in half)
		const expiresDate = new Date(now.getTime() + expiresInMinutes * 60000);
		const expiresAt = expiresDate.toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');

		const stmt = db.prepare(`
			INSERT INTO game_invitations
			(inviter_id, invitee_id, status, created_at, expires_at)
			VALUES (?, ?, 'pending', ?, ?)
		`);

		try {
			const result = stmt.run(inviterId, inviteeId, createdAt, expiresAt);

			return {
				id: result.lastInsertRowid,
				inviterId,
				inviteeId,
				status: 'pending',
				roomId: null,
				createdAt,
				expiresAt,
				respondedAt: null
			};
		} catch (error) {
			console.error('Fatal error: unable to invite other players: ', error);
			throw error;
		}
	}

	// Accepter une invitation
	static accept(invitationId, roomId)
	{
		const respondedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');

		const stmt = db.prepare(`
			UPDATE game_invitations
			SET status = 'accepted', room_id = ?, responded_at = ?
			WHERE id = ? AND status = 'pending'
		`);

		const result = stmt.run(roomId, respondedAt, invitationId);

		if (result.changes === 0)
			throw new Error('Invitation already accepted or expired');
		
		return result.changes > 0;
	}

	// Refuser une invitation
	static decline(invitationId)
	{
		const respondedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');

		const stmt = db.prepare(`
			UPDATE game_invitations
			SET status = 'declined', responded_at = ?
			WHERE id = ? AND status = 'pending'
		`);

		const result = stmt.run(respondedAt, invitationId);
		return result.changes > 0;
	}

	// Annuler une invitation (par l'inviteur)
	static cancel(invitationId, inviterId)
	{
		const stmt = db.prepare(`
			UPDATE game_invitations
			SET status = 'cancelled'
			WHERE id = ? AND inviter_id = ? AND status = 'pending'
		`);

		const result = stmt.run(invitationId, inviterId);
		return result.changes > 0;
	}

	// Marquer comme expirée
	static markExpired()
	{
		const now = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');

		const stmt = db.prepare(`
			UPDATE game_invitations
			SET status = 'expired'
			WHERE status = 'pending' AND expires_at < ?
		`);

		stmt.run(now);
	}

	// Récupérer une invitation
	static getById(invitationId)
	{
		const stmt = db.prepare(`
			SELECT
				gi.*,
				u1.username as inviterUsername,
				u2.username as inviteeUsername
			FROM game_invitations gi
			JOIN users u1 ON gi.inviter_id = u1.id
			JOIN users u2 ON gi.invitee_id = u2.id
			WHERE gi.id = ?
		`);

		return stmt.get(invitationId);
	}

	// Récupérer les invitations pending pour un utilisateur
	static getPendingForUser(userId)
	{
		GameInvitation.markExpired(); // Nettoyer d'abord

		const stmt = db.prepare(`
			SELECT
				gi.*,
				u1.username as inviterUsername,
				u2.username as inviteeUsername
			FROM game_invitations gi
			JOIN users u1 ON gi.inviter_id = u1.id
			JOIN users u2 ON gi.invitee_id = u2.id
			WHERE (gi.inviter_id = ? OR gi.invitee_id = ?)
				AND gi.status = 'pending'
			ORDER BY gi.created_at DESC
		`);

		return stmt.all(userId, userId);
	}

	// Vérifier s'il existe déjà une invitation pending entre deux utilisateurs
	static hasPendingInvitation(userId1, userId2)
	{
		GameInvitation.markExpired();

		const stmt = db.prepare(`
			SELECT COUNT(*) as count
			FROM game_invitations
			WHERE status = 'pending'
				AND (
					(inviter_id = ? AND invitee_id = ?)
					OR (inviter_id = ? AND invitee_id = ?)
				)
		`);

		const result = stmt.get(userId1, userId2, userId2, userId1);
		return result.count > 0;
	}

	static cancelPendingBetween(userId1, userId2)
	{
		GameInvitation.markExpired();

		const selectStmt = db.prepare(`
			SELECT id
			FROM game_invitations
			WHERE status = 'pending'
				AND (
					(inviter_id = ? AND invitee_id = ?)
					OR (inviter_id = ? AND invitee_id = ?)
				)
		`);

		const invitations = selectStmt.all(userId1, userId2, userId2, userId1);
		if (invitations.length === 0)
			return [];

		const respondedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');
		const updateStmt = db.prepare(`
			UPDATE game_invitations
			SET status = 'cancelled', responded_at = ?
			WHERE id = ?
		`);

		const transaction = db.transaction((rows) => {
			for (const row of rows)
				updateStmt.run(respondedAt, row.id);
		});

		transaction(invitations);

		return invitations.map(row => GameInvitation.getById(row.id));
	}
}

module.exports = GameInvitation;
