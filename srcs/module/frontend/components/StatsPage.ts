// srcs/module/frontend/components/StatsPage.ts

import { t, getCurrentLanguage } from '../services/i18n.js';
import { router } from '../router.js';

const CHART_JS_SRC = '/vendor/chart.umd.min.js';
let chartJsLoader: Promise<void> | null = null;

async function ensureChartJs(): Promise<void> {
	if (typeof window === 'undefined') return;
	if ((window as any).Chart) return;

	if (!chartJsLoader) {
		chartJsLoader = new Promise((resolve, reject) => {
			const script = document.createElement('script');
			script.src = CHART_JS_SRC;
			script.async = true;
			script.onload = () => resolve();
			script.onerror = () => {
				chartJsLoader = null;
				reject(new Error('Failed to load Chart.js'));
			};
			document.head.appendChild(script);
		});
	}

	await chartJsLoader;
}

interface UserStats {
	total_games: number;
	wins: number;
	losses: number;
	win_rate: string;
	loss_rate: string;
	ai_games: number;
	online_games: number;
	local_games: number;
	avg_score: string;
	best_score: number;
	avg_duration: number;
}

interface Streak {
	type: 'win' | 'loss' | 'none';
	count: number;
}

interface ModeStats {
	game_mode: string;
	games_played: number;
	wins: number;
	avg_score: string;
}

interface RecentActivity {
	date: string;
	games_count: number;
	wins: number;
}

interface Match {
	id: number;
	player1_username: string;
	player2_username: string;
	player1_score: number;
	player2_score: number;
	result: 'won' | 'lost';
	game_mode: string;
	played_at: string;
	duration_seconds: number;
}

/**
 * Fetch user statistics from backend API
 */
async function fetchUserStats() {
	const token = sessionStorage.getItem('authToken');
	if (!token) return null;

	try {
		const response = await fetch('/api/auth/stats', {
			headers: { 'Authorization': `Bearer ${token}` }
		});

		if (!response.ok) throw new Error('Failed to fetch stats');
		return await response.json();
	} catch (error) {
		console.error('Error fetching stats:', error);
		return null;
	}
}

/**
 * Fetch match history from backend API
 */
async function fetchMatchHistory(limit: number = 20) {
	const token = sessionStorage.getItem('authToken');
	if (!token) return null;

	try {
		const response = await fetch(`/api/auth/match-history?limit=${limit}`, {
			headers: { 'Authorization': `Bearer ${token}` }
		});

		if (!response.ok) throw new Error('Failed to fetch match history');
		return await response.json();
	} catch (error) {
		console.error('Error fetching match history:', error);
		return null;
	}
}

/**
 * Render statistics cards
 */
function renderStatsCards(stats: UserStats): string {
	return /*html*/ `
		<div class="stats-grid">
			<div class="stat-card">
				<h3>🎮 ${t('stats.totalGames')}</h3>
				<p class="stat-value">${stats.total_games}</p>
			</div>
			<div class="stat-card stat-card-win">
				<h3>🏆 ${t('stats.wins')}</h3>
				<p class="stat-value">${stats.wins}</p>
			</div>
			<div class="stat-card stat-card-loss">
				<h3>❌ ${t('stats.losses')}</h3>
				<p class="stat-value">${stats.losses}</p>
			</div>
			<div class="stat-card stat-card-highlight">
				<h3>📊 ${t('stats.winRate')}</h3>
				<p class="stat-value">${stats.win_rate}%</p>
			</div>
			<div class="stat-card">
				<h3>⭐ ${t('stats.bestScore')}</h3>
				<p class="stat-value">${stats.best_score}</p>
			</div>
			<div class="stat-card">
				<h3>📈 ${t('stats.avgScore')}</h3>
				<p class="stat-value">${stats.avg_score}</p>
			</div>
		</div>
	`;
}

/**
 * Render match history table
 */
function renderMatchHistory(matches: Match[]): string {
	if (matches.length === 0) {
		return `<p class="match-history-empty">${t('stats.noMatches')}</p>`;
	}

	// Get current language for date formatting
	const currentLang = getCurrentLanguage();
	const locale = currentLang === 'zh' ? 'zh-CN' : currentLang === 'fr' ? 'fr-FR' : 'en-US';

	return `
        <div class="match-history-table">
            <table>
                <thead>
                    <tr>
                        <th>${t('stats.table.date')}</th>
                        <th>${t('stats.table.opponent')}</th>
                        <th>${t('stats.table.score')}</th>
                        <th>${t('stats.table.result')}</th>
                        <th>${t('stats.table.mode')}</th>
                        <th>${t('stats.table.duration')}</th>
                    </tr>
                </thead>
                <tbody>
                    ${matches.map(match => {
		const matchDate = new Date(match.played_at);
		const formattedDate = !isNaN(matchDate.getTime())
			? matchDate.toLocaleString('en-US', {
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
				hour: '2-digit',
				minute: '2-digit'
			})
			: 'Invalid Date';


		const durationSeconds = match.duration_seconds ?? 0;
		const minutes = Math.floor(durationSeconds / 60);
		const seconds = durationSeconds % 60;
		const duration = `${minutes}m ${seconds}s`;

		const currentUser = JSON.parse(sessionStorage.getItem('user') || '{}');
		const isPlayer1 = match.player1_username === currentUser.username;
		const opponent = match.game_mode === 'ai' ? t('opponent_ai') :
			match.game_mode === 'local' ? t('opponent_local') :
				(isPlayer1 ? match.player2_username : match.player1_username);
		// const opponent = match.game_mode === 'ai' ? 'AI' :
		//                match.game_mode === 'local' ? 'Local Player' :
		//                (isPlayer1 ? match.player2_username : match.player1_username);
		const userScore = isPlayer1 ? match.player1_score : match.player2_score;
		const opponentScore = isPlayer1 ? match.player2_score : match.player1_score;

		// Solo win/loss
		const resultClass = match.result === 'won' ? 'result-won' : 'result-lost';
		const resultIcon = match.result === 'won' ? '✅' : '❌';
		const resultText = match.result === 'won' ? t('stats.result.won') : t('stats.result.lost');

		return `
                            <tr>
                                <td>${formattedDate}</td>
                                <td>${opponent}</td>
                                <td>${userScore} - ${opponentScore}</td>
                                <td class="${resultClass}">${resultIcon} ${resultText}</td>
                                <td>${match.game_mode === 'ai' ? t('mode_ai') :
				match.game_mode === 'local' ? t('mode_local') :
					match.game_mode === 'online' ? t('mode_online') :
						match.game_mode}</td>
                                <td>${duration}</td>
                            </tr>
                        `;
	}).join('')}
                </tbody>
            </table>
        </div>
    `;
}

/**
 * Create Win/Loss chart
 */
function createWinLossChart(stats: UserStats) {
	const ctx = document.getElementById('winLossChart') as HTMLCanvasElement;
	if (!ctx) return;

	const ChartJS = (window as any).Chart;
	if (!ChartJS) {
		console.warn('Chart.js is not available, skipping win/loss chart rendering.');
		return;
	}

	new ChartJS(ctx, {
		type: 'bar',
		data: {
			labels: [t('chart_label_wins'), t('chart_label_losses')],
			datasets: [{
				label: t('chart_label_games'),
				data: [stats.wins, stats.losses],
				backgroundColor: [
					'rgba(75, 192, 192, 0.6)',
					'rgba(255, 99, 132, 0.6)',
					'rgba(255, 206, 86, 0.6)'
				],
				borderColor: [
					'rgba(75, 192, 192, 1)',
					'rgba(255, 99, 132, 1)',
					'rgba(255, 206, 86, 1)'
				],
				borderWidth: 2
			}]
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			plugins: {
				legend: { display: false }
			},
			scales: {
				y: { beginAtZero: true, ticks: { stepSize: 1 } }
			}
		}
	});
}

/**
 * Create progress chart (last 7 days)
 */
function createProgressChart(recentActivity: RecentActivity[]) {
	const ctx = document.getElementById('progressChart') as HTMLCanvasElement;
	if (!ctx) return;

	const labels = recentActivity.map(a => new Date(a.date).toLocaleDateString());
	const gamesData = recentActivity.map(a => a.games_count);
	const winsData = recentActivity.map(a => a.wins);

	const ChartJS = (window as any).Chart;
	if (!ChartJS) {
		console.warn('Chart.js is not available, skipping progress chart rendering.');
		return;
	}

	new ChartJS(ctx, {
		type: 'line',
		data: {
			labels: labels.reverse(),
			datasets: [
				{
					label: t('chart_label_gamesplayed'),
					data: gamesData.reverse(),
					borderColor: 'rgba(54, 162, 235, 1)',
					backgroundColor: 'rgba(54, 162, 235, 0.2)',
					tension: 0.4,
					fill: true
				},
				{
					label: t('chart_label_wins'),
					data: winsData.reverse(),
					borderColor: 'rgba(75, 192, 192, 1)',
					backgroundColor: 'rgba(75, 192, 192, 0.2)',
					tension: 0.4,
					fill: true
				}
			]
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			plugins: {
				legend: { position: 'top' }
			},
			scales: {
				y: { beginAtZero: true, ticks: { stepSize: 1 } }
			}
		}
	});
}

/**
 * Create game mode distribution chart
 */
function createGameModeChart(modeStats: ModeStats[]) {
	const ctx = document.getElementById('gameModeChart') as HTMLCanvasElement;
	if (!ctx) return;

	const ChartJS = (window as any).Chart;
	if (!ChartJS) {
		console.warn('Chart.js is not available, skipping game mode chart rendering.');
		return;
	}

	const labels = modeStats.map(m => {
		const mode = m.game_mode.toLowerCase();
		if (mode === 'ai') return t('mode_ai');
		if (mode === 'local') return t('mode_local');
		if (mode === 'online') return t('mode_online');
		return m.game_mode.toUpperCase(); // Fallback
	});
	// const labels = modeStats.map(m => m.game_mode.toUpperCase());
	const data = modeStats.map(m => m.games_played);
	const colors = [
		'rgba(255, 99, 132, 0.6)',
		'rgba(54, 162, 235, 0.6)',
		'rgba(255, 206, 86, 0.6)'
	];

	new ChartJS(ctx, {
		type: 'pie',
		data: {
			labels: labels,
			datasets: [{
				data: data,
				backgroundColor: colors,
				borderColor: colors.map(c => c.replace('0.6', '1')),
				borderWidth: 2
			}]
		},
		options: {
			responsive: true,
			maintainAspectRatio: false,
			plugins: {
				legend: { position: 'bottom' }
			}
		}
	});
}

/**
 * Main render function
 */
export async function renderStatsPage(): Promise<void> {
	const app = document.getElementById('app');
	if (!app) return;

	app.innerHTML = `<p class="loading-text">${t('common.loading')}</p>`;

	const [statsData, historyData] = await Promise.all([
		fetchUserStats(),
		fetchMatchHistory(20)
	]);

	if (!statsData || !historyData) {
		app.innerHTML = /*html*/`
			<div class="container">
				<h1 class="stats-main-title">📊 ${t('stats.title')}</h1>
				<p class="stats-error">${t('stats.error.load')}</p>
			</div>
		`;
		return;
	}

	const { stats,  modeStats, recentActivity } = statsData;
	const { matches } = historyData;

	app.innerHTML = `
		<div class="stats-container">
			<div class="stats-header">
				<h1 class="stats-main-title">📊 ${t('stats.title')}</h1>
			</div>

            ${renderStatsCards(stats)}

            <!-- Charts Section -->
			<div class="charts-section">
				<h2 class="stats-section-title">📈 ${t('stats.visualizations')}</h2>

                <div class="charts-grid">
                    <div class="chart-container">
                        <h3 class="chart-title">${t('chart_winloss')}</h3>
                        <canvas id="winLossChart"></canvas>
                    </div>

                    <div class="chart-container">
                        <h3 class="chart-title">${t('chart_progress')}</h3>
                        <canvas id="progressChart"></canvas>
                    </div>

                    <div class="chart-container">
                        <h3 class="chart-title">${t('chart_gamemodes')}</h3>
                        <canvas id="gameModeChart"></canvas>
                    </div>
                </div>
            </div>

		<div class="match-history">
			<h2 class="stats-section-title">🎮 ${t('stats.matchHistory')}</h2>
                ${renderMatchHistory(matches)}
            </div>
        </div>
    `;

	try {
		await ensureChartJs();
	} catch (error) {
		console.error('Failed to load Chart.js:', error);
	}

	createWinLossChart(stats);
	createProgressChart(recentActivity);
	createGameModeChart(modeStats);
}
