
import { t, getCurrentLanguage } from '../services/i18n.js';
import { router } from '../router.js';

interface MatchDetail {
	id: number;
	player1_id: number;
	player2_id: number;
	player1_username: string;
	player2_username: string;
	player1_score: number;
	player2_score: number;
	winner_id: number | null;
	winner_username: string | null;
	game_mode: string;
	duration_seconds: number;
	played_at: string;
}

function escapeHtml(value: string | null | undefined): string {
	if (value === null || value === undefined)
		return "";
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

/**
 * Fetch match details from backend API
 */
async function fetchMatchDetail(matchId: string): Promise<MatchDetail | null> {
	const token = sessionStorage.getItem('authToken');
	if (!token) {
		router.navigate('/login');
		return null;
	}

	try {
		const response = await fetch(`/api/auth/match/${matchId}`, {
			headers: { 'Authorization': `Bearer ${token}` }
		});

		if (!response.ok) {
			if (response.status === 404) {
				throw new Error('Match not found');
			}
			throw new Error('Failed to fetch match details');
		}

		const data = await response.json();
		return data.match;
	} catch (error) {
		console.error('Error fetching match details:', error);
		return null;
	}
}

/**
 * Render match detail page
 */
export async function renderMatchDetailPage(matchId: string): Promise<void> {
	const app = document.getElementById('app');
	if (!app) return;

	// Show loading state
	app.innerHTML = `<p class="text-center">${t('common.loading')}</p>`;

	// Fetch match details
	const match = await fetchMatchDetail(matchId);

	if (!match) {
		app.innerHTML = `
            <div class="container">
                <div class="error-message">
                    <h1 class="text-3xl font-bold mb-4">❌ ${t('match.notFound')}</h1>
                    <p>${t('match.notFoundMessage')}</p>
                </div>
            </div>
        `;
		return;
	}

	// Determine current user and opponent
	const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
	const isPlayer1 = match.player1_username === currentUser.username;
	const userScore = isPlayer1 ? match.player1_score : match.player2_score;
	const opponentScore = isPlayer1 ? match.player2_score : match.player1_score;
	const opponentName = match.game_mode === 'ai' ? 'AI' :
		match.game_mode === 'local' ? 'Local Player' :
			(isPlayer1 ? match.player2_username : match.player1_username);
	const safePlayerOneName = escapeHtml(match.player1_username);
	const safeOpponentName = escapeHtml(opponentName);

	// Determine result
	let result: 'won' | 'lost' | 'draw';
	let resultClass: string;
	let resultIcon: string;
	let resultText: string;

	if (match.winner_id === null) {
		result = 'draw';
		resultClass = 'result-draw';
		resultIcon = '🤝';
		resultText = t('match.result.draw');
	} else if ((isPlayer1 && match.winner_id === match.player1_id) ||
		(!isPlayer1 && match.winner_id === match.player2_id)) {
		result = 'won';
		resultClass = 'result-won';
		resultIcon = '✅';
		resultText = t('match.result.won');
	} else {
		result = 'lost';
		resultClass = 'result-lost';
		resultIcon = '❌';
		resultText = t('match.result.lost');
	}

	// Format date
	const currentLang = getCurrentLanguage();
	const locale = currentLang === 'zh' ? 'zh-CN' : currentLang === 'fr' ? 'fr-FR' : 'en-US';
	const formattedDate = new Date(match.played_at).toLocaleString(locale, {
		weekday: 'long',
		year: 'numeric',
		month: 'long',
		day: 'numeric',
		hour: '2-digit',
		minute: '2-digit'
	});

	// Format duration
	const minutes = Math.floor(match.duration_seconds / 60);
	const seconds = match.duration_seconds % 60;
	const duration = `${minutes}m ${seconds}s`;
	const safeGameMode = escapeHtml((match.game_mode ?? '').toString().toUpperCase());

	// Render page
	app.innerHTML = `
        <div class="match-detail-container">
            <div class="match-header">
                <h1 class="text-3xl font-bold">🎮 ${t('match.title')} #${match.id}</h1>
            </div>
            <div class="match-result-badge ${resultClass}">
                <span class="result-icon">${resultIcon}</span>
                <span class="result-text">${resultText}</span>
            </div>
            <div class="match-score-section">
                <div class="player-score ${isPlayer1 ? 'player-current' : ''}">
                    <div class="player-name">${safePlayerOneName}</div>
                    <div class="score-display ${match.player1_score > match.player2_score ? 'score-winner' : ''}">${match.player1_score}</div>
                    ${match.winner_id === match.player1_id ? '<div class="winner-badge">👑 ' + t('match.winner') + '</div>' : ''}
                </div>

                <div class="vs-divider">VS</div>

                <div class="player-score ${!isPlayer1 ? 'player-current' : ''}">
                    <div class="player-name">${safeOpponentName}</div>
                    <div class="score-display ${match.player2_score > match.player1_score ? 'score-winner' : ''}">${match.player2_score}</div>
                    ${match.winner_id === match.player2_id ? '<div class="winner-badge">👑 ' + t('match.winner') + '</div>' : ''}
                </div>
            </div>
            <div class="match-details-grid">
                <div class="detail-card">
                    <div class="detail-icon">🎯</div>
                    <div class="detail-content">
                        <div class="detail-label">${t('match.gameMode')}</div>
                        <div class="detail-value">${safeGameMode}</div>
                    </div>
                </div>

                <div class="detail-card">
                    <div class="detail-icon">⏱️</div>
                    <div class="detail-content">
                        <div class="detail-label">${t('match.duration')}</div>
                        <div class="detail-value">${duration}</div>
                    </div>
                </div>

                <div class="detail-card">
                    <div class="detail-icon">📅</div>
                    <div class="detail-content">
                        <div class="detail-label">${t('match.playedAt')}</div>
                        <div class="detail-value">${formattedDate}</div>
                    </div>
                </div>

                <div class="detail-card">
                    <div class="detail-icon">📊</div>
                    <div class="detail-content">
                        <div class="detail-label">${t('match.finalScore')}</div>
                        <div class="detail-value">${userScore} - ${opponentScore}</div>
                    </div>
                </div>
            </div>
        </div>
    `;
}
