import { t } from '../services/i18n.js';
import type { Conversation } from '../services/ChatService.js';

export function renderConversationList(conversations: Conversation[], currentUserId: number): string
{
	if (conversations.length === 0)
	{
		return `
			<div class="conversation-list-empty">
				<p>${t('chat.noMessages')}</p>
			</div>
		`;
	}

	return `
		<div class="conversation-list">
			${conversations.map(conv => {
				const isFromMe = conv.lastMessageSenderId === currentUserId;
				const preview = isFromMe
					? `${t('chat.you')}: ${truncateText(conv.lastMessage, 30)}`
					: truncateText(conv.lastMessage, 30);
				const avatarSrc = resolveAvatarUrl(conv.avatarUrl);

				return `
					<div class="conversation-item" data-user-id="${conv.otherUserId}">
						<img
							class="conversation-avatar"
							src="${avatarSrc}"
							alt="${escapeHtml(conv.otherUsername)}"
							loading="lazy"
						/>
						<div class="conversation-info">
							<div class="conversation-header">
								<span class="conversation-name">${escapeHtml(conv.otherUsername)}</span>
								<span class="conversation-time">${formatTime(conv.lastMessageAt)}</span>
							</div>
							<div class="conversation-preview">
								${escapeHtml(preview)}
							</div>
						</div>
					</div>
				`;
			}).join('')}
		</div>
	`;
}

export function attachConversationListListeners(container: HTMLElement, onConversationClick: (userId: number, username: string) => void ): void
{
	const conversationItems = container.querySelectorAll('.conversation-item');

	conversationItems.forEach(item => {
		item.addEventListener('click', () => {
			const userId = parseInt(item.getAttribute('data-user-id') || '0', 10);
			const username = item.querySelector('.conversation-name')?.textContent || '';

			conversationItems.forEach(c => c.classList.remove('active'));
			item.classList.add('active');

			onConversationClick(userId, username);
		});
	});
}

function truncateText(text: string, maxLength: number): string
{
	if (text.length <= maxLength)
		return text;
	return text.substring(0, maxLength) + '...';
}

function formatTime(dateString: string): string
{
	const date = new Date(dateString);
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffMins = Math.floor(diffMs / 60000);
	const diffHours = Math.floor(diffMins / 60);
	const diffDays = Math.floor(diffHours / 24);

	if (diffMins < 1) return 'now';
	if (diffMins < 60) return `${diffMins}m`;
	if (diffHours < 24) return `${diffHours}h`;
	if (diffDays < 7) return `${diffDays}d`;

	return date.toLocaleDateString();
}

function escapeHtml(text: string): string
{
	const div = document.createElement('div');
	div.textContent = text;
	return div.innerHTML;
}

function resolveAvatarUrl(avatarUrl?: string | null): string
{
	if (typeof avatarUrl === "string" && avatarUrl.trim().length > 0)
		return avatarUrl;
	return "/public/assets/unisex_avatar.png";
}
