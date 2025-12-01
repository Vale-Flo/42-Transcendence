const db = require('../database/connection');

class Match {

	static getStatsForUser(userId) {
		const stmt = db.prepare(`
			SELECT
				COUNT(*) as total,
				SUM(CASE WHEN winner_id = ? THEN 1 ELSE 0 END) as wins,
				SUM(CASE WHEN winner_id IS NOT NULL AND winner_id != ? THEN 1 ELSE 0 END) as losses,
				SUM(CASE WHEN winner_id IS NULL THEN 1 ELSE 0 END) as draws
			FROM matches
			WHERE player1_id = ? OR player2_id = ?
		`);

		const row = stmt.get(userId, userId, userId, userId);
		return {
			total: row?.total ?? 0,
			wins: row?.wins ?? 0,
			losses: row?.losses ?? 0,
			draws: row?.draws ?? 0
		};
	}
	static create({ player1_id, player2_id, player1_score, player2_score, winner_id, game_mode = 'local', duration_seconds = 0 }) {
		const stmt = db.prepare(`
            INSERT INTO matches (player1_id, player2_id, player1_score, player2_score, winner_id, game_mode, duration_seconds)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);

		const result = stmt.run(player1_id, player2_id, player1_score, player2_score, winner_id, game_mode, duration_seconds);
		return result.lastInsertRowid;
	}

	static getUserMatchHistory(userId, limit = 10, offset = 0) {
		const stmt = db.prepare(`
            SELECT
                m.id,
                m.player1_id,
                m.player2_id,
                m.player1_score,
                m.player2_score,
                m.winner_id,
                m.game_mode,
                m.duration_seconds,
                m.played_at,
                p1.username as player1_username,
                p2.username as player2_username
            FROM matches m
            LEFT JOIN users p1 ON m.player1_id = p1.id
            LEFT JOIN users p2 ON m.player2_id = p2.id
            WHERE m.player1_id = ? OR m.player2_id = ?
            ORDER BY m.played_at DESC
            LIMIT ? OFFSET ?
        `);

		const matches = stmt.all(userId, userId, limit, offset);

		return matches.map(match => {
			const isPlayer1 = match.player1_id === userId;
			const userScore = isPlayer1 ? match.player1_score : match.player2_score;
			const opponentScore = isPlayer1 ? match.player2_score : match.player1_score;

			// FIX: Manejo correcto de oponentes AI/Local
			let opponentName;
			if (match.game_mode === 'ai') {
				opponentName = 'AI';
			} else if (match.game_mode === 'local') {
				opponentName = 'Local Player';
			} else {
				opponentName = isPlayer1 ? match.player2_username : match.player1_username;
			}

			let result;
			if (match.winner_id === userId) {
				result = 'won';
			} else {
				result = 'lost';
			}

			return {
				id: match.id,
				player1_id: match.player1_id,
				player2_id: match.player2_id,
				player1_username: match.player1_username || 'Unknown',
				player2_username: opponentName,
				player1_score: match.player1_score || 0,
				player2_score: match.player2_score || 0,
				winner_id: match.winner_id,
				game_mode: match.game_mode,
				score: `${userScore}-${opponentScore}`,
				opponent: opponentName,
				result,
				duration_seconds: match.duration_seconds || 0,
				played_at: match.played_at
			};
		});
	}

	static getMatchById(matchId) {
		try {
			const stmt = db.prepare(`
                SELECT
                    m.id,
                    m.player1_id,
                    m.player2_id,
                    m.player1_score,
                    m.player2_score,
                    m.winner_id,
                    m.game_mode,
                    m.duration_seconds,
                    m.played_at,
                    p1.username as player1_username,
                    p2.username as player2_username,
                    w.username as winner_username
                FROM matches m
                LEFT JOIN users p1 ON m.player1_id = p1.id
                LEFT JOIN users p2 ON m.player2_id = p2.id
                LEFT JOIN users w ON m.winner_id = w.id
                WHERE m.id = ?
            `);

			const match = stmt.get(matchId);
			return match || null;
		} catch (error) {
			console.error('Error fetching match by ID:', error);
			return null;
		}
	}

	static getUserStats(userId) {
		const stats = db.prepare(`
            SELECT
                COUNT(*) as total_games,
                SUM(CASE WHEN winner_id = ? THEN 1 ELSE 0 END) as wins,
                SUM(CASE WHEN (player1_id = ? OR player2_id = ?) AND winner_id != ? AND winner_id IS NOT NULL THEN 1 ELSE 0 END) as losses,
                SUM(CASE WHEN game_mode = 'ai' THEN 1 ELSE 0 END) as ai_games,
                SUM(CASE WHEN game_mode = 'online' THEN 1 ELSE 0 END) as online_games,
                SUM(CASE WHEN game_mode = 'local' THEN 1 ELSE 0 END) as local_games,
                AVG(CASE WHEN player1_id = ? THEN player1_score ELSE player2_score END) as avg_score,
                AVG(duration_seconds) as avg_duration,
                MAX(CASE WHEN player1_id = ? THEN player1_score ELSE player2_score END) as best_score
            FROM matches
            WHERE player1_id = ? OR player2_id = ?
        `).get(userId, userId, userId, userId, userId, userId, userId, userId);

		const total = stats.total_games || 0;
		const wins = stats.wins || 0;
		const losses = total - wins;

		return {
			total_games: total,
			wins: wins,
			losses: losses,
			win_rate: total > 0 ? ((wins / total) * 100).toFixed(2) : 0,
			loss_rate: total > 0 ? ((losses / total) * 100).toFixed(2) : 0,
			ai_games: stats.ai_games || 0,
			online_games: stats.online_games || 0,
			local_games: stats.local_games || 0,
			avg_score: stats.avg_score ? parseFloat(stats.avg_score).toFixed(2) : 0,
			best_score: stats.best_score || 0,
			avg_duration: stats.avg_duration ? Math.round(stats.avg_duration) : 0
		};
	}

	static getStatsByGameMode(userId) {
		const stmt = db.prepare(`
            SELECT
                game_mode,
                COUNT(*) as games_played,
                SUM(CASE WHEN winner_id = ? THEN 1 ELSE 0 END) as wins,
                AVG(CASE WHEN player1_id = ? THEN player1_score ELSE player2_score END) as avg_score
            FROM matches
            WHERE player1_id = ? OR player2_id = ?
            GROUP BY game_mode
        `);

		return stmt.all(userId, userId, userId, userId);
	}

	static getRecentActivity(userId, days = 7) {
		const stmt = db.prepare(`
            SELECT
                DATE(played_at) as date,
                COUNT(*) as games_count,
                SUM(CASE WHEN winner_id = ? THEN 1 ELSE 0 END) as wins
            FROM matches
            WHERE (player1_id = ? OR player2_id = ?)
                AND played_at >= datetime('now', '-' || ? || ' days')
            GROUP BY DATE(played_at)
            ORDER BY date DESC
        `);

		return stmt.all(userId, userId, userId, days);
	}
}

module.exports = Match;
