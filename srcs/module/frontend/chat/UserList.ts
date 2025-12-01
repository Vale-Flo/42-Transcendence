// srcs/module/frontend/chat/UserList.ts

import { t } from '../services/i18n.js';
import type { OnlineUser } from '../services/ChatService.js';

/**
 * Composant : Liste des utilisateurs en ligne
 *
 * Affiche la liste des utilisateurs connectés et permet de sélectionner
 * un utilisateur pour démarrer une conversation.
 */

export function renderUserList(
	users: OnlineUser[],
	onUserClick: (user: OnlineUser) => void
): string {
	if (users.length === 0) {
		return `
			<div class="user-list-empty">
				<p>${t('chat.noOnlineUsers')}</p>
			</div>
		`;
	}

	return `
		<div class="user-list">
			${users.map(user => `
				<div class="user-item" data-user-id="${user.userId}">
					<img
						class="user-avatar"
						src="${resolveAvatarUrl(user.avatarUrl)}"
						alt="${escapeHtml(user.username)}"
						loading="lazy"
					/>
					<div class="user-info">
						<div class="user-name">${escapeHtml(user.username)}</div>
						<div class="user-status">🟢 ${t('chat.onlineUsers')}</div>
					</div>
				</div>
			`).join('')}
		</div>
	`;
}

/**
 * Attache les event listeners aux éléments de la liste d'utilisateurs
 */
export function attachUserListListeners(
	container: HTMLElement,
	onUserClick: (userId: number, username: string) => void
): void {
	const userItems = container.querySelectorAll('.user-item');

	userItems.forEach(item => {
		item.addEventListener('click', () => {
			const userId = parseInt(item.getAttribute('data-user-id') || '0', 10);
			const username = item.querySelector('.user-name')?.textContent || '';

			// Highlight l'utilisateur sélectionné
			userItems.forEach(u => u.classList.remove('active'));
			item.classList.add('active');

			onUserClick(userId, username);
		});
	});
}

/**
 * Échappe les caractères HTML pour éviter les XSS
 */
function escapeHtml(text: string): string {
	const div = document.createElement('div');
	div.textContent = text;
	return div.innerHTML;
}

function resolveAvatarUrl(avatarUrl?: string | null): string {
	if (typeof avatarUrl === "string" && avatarUrl.trim().length > 0)
		return avatarUrl;
	return "/public/assets/unisex_avatar.png";
}
