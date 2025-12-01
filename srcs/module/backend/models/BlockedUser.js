const db = require('../database/connection');

class BlockedUser
{

	static block(blockerId, blockedId)
	{
		const parisTime = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace('T', ' ');
		// Vérifier que l'utilisateur ne se bloque pas lui-même
		if (blockerId === blockedId)
			return;

		const stmt = db.prepare(`
			INSERT INTO blocked_users (blocker_id, blocked_id)
			VALUES (?, ?)
		`);

		try {
			const result = stmt.run(blockerId, blockedId);
			return {
				id: result.lastInsertRowid,
				blockerId,
				blockedId,
				blockedAt: parisTime
			};
		} catch (error) {
			if (error.message.includes('UNIQUE constraint failed')) {
				console.warn("User already blocked")
			}
		}
	}

	static unblock(blockerId, blockedId)
	{
		const stmt = db.prepare(`
			DELETE FROM blocked_users
			WHERE blocker_id = ? AND blocked_id = ?
		`);

		const result = stmt.run(blockerId, blockedId);
		return result.changes > 0;
	}

	static isBlocked(blockerId, blockedId)
	{
		const stmt = db.prepare(`
			SELECT COUNT(*) as count
			FROM blocked_users
			WHERE blocker_id = ? AND blocked_id = ?
		`);

		const result = stmt.get(blockerId, blockedId);
		return result.count > 0;
	}

	static isBlockedBidirectional(userId1, userId2)
	{
		const stmt = db.prepare(`
			SELECT blocker_id
			FROM blocked_users
			WHERE (blocker_id = ? AND blocked_id = ?)
				OR (blocker_id = ? AND blocked_id = ?)
			LIMIT 1
		`);

		const result = stmt.get(userId1, userId2, userId2, userId1);

		if (result)
		{
			return {
				isBlocked: true,
				blocker: result.blocker_id
			};
		}

		return {
			isBlocked: false,
			blocker: null
		};
	}

	//qui m'as bloque, pas utiliser mais garder pour potentiel utilisation
	static getBlockedUsers(blockerId)
	{
		const stmt = db.prepare(`
			SELECT
				bu.id,
				bu.blocker_id,
				bu.blocked_id,
				u.username,
				u.email,
				bu.blocked_at
			FROM blocked_users bu
			JOIN users u ON bu.blocked_id = u.id
			WHERE bu.blocker_id = ?
			ORDER BY bu.blocked_at DESC
		`);

		return stmt.all(blockerId);
	}

	static getBlockers(blockedId)
	{
		const stmt = db.prepare(`
			SELECT
				bu.id,
				bu.blocker_id as userId,
				u.username,
				u.email,
				bu.blocked_at as blockedAt
			FROM blocked_users bu
			JOIN users u ON bu.blocker_id = u.id
			WHERE bu.blocked_id = ?
			ORDER BY bu.blocked_at DESC
		`);

		return stmt.all(blockedId);
	}

	// pas utiliser mais on garde si on veut clean
	static clearAllBlocks(userId)
	{
		const stmt = db.prepare(`
			DELETE FROM blocked_users
			WHERE blocker_id = ? OR blocked_id = ?
		`);

		stmt.run(userId, userId);
	}
}

module.exports = BlockedUser;
