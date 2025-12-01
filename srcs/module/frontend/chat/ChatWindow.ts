import { t } from '../services/i18n.js';
import type { ChatMessage } from '../services/ChatService.js';
import { friendService } from '../services/FriendService.js';

export function renderChatWindow(otherUsername: string | null, messages: ChatMessage[], currentUserId: number, isOnline?: boolean, otherUserId?: number, avatarUrl?: string | null): string {
	if (!otherUsername) {
		return `
			<div class="chat-window-empty">
				<p>${t('chat.noUserSelected')}</p>
			</div>
		`;
	}

	const statusIcon = isOnline ? '🟢' : '⚫';
	const statusText = isOnline ? 'Online' : 'Offline';
	const safeUsername = escapeHtml(otherUsername);
	const avatarSrc = resolveAvatarUrl(avatarUrl);
	let friendButton = '';
	if (otherUserId) {
		const friends = friendService.getCachedFriends();

		const isFriend = friends.some(f => f.friendId === otherUserId);

		if (isFriend) {
			friendButton = `
				<button
					type="button"
					id="friend-status-btn"
					class="friend-status-btn"
					disabled
					style="padding: 0.5rem 1rem; background-color: #4CAF50; color: white; border: none; border-radius: 6px; cursor: default; font-weight: 500;"
				>
					✓ ${t('chat.friends.isFriend')}
				</button>
			`;
		}
		else {
			friendButton = `
				<button
					type="button"
					id="add-friend-btn"
					class="add-friend-btn"
					data-user-id="${otherUserId}"
					title="${t('chat.friends.addFriend')}"
					style="padding: 0.5rem 1rem; background-color: #667eea; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 500;"
				>
					➕ ${t('chat.friends.addFriend')}
				</button>
			`;
		}
	}
	return `
		<div class="chat-window">
		<div class="chat-header">
			<img
				class="chat-header-avatar"
				src="${avatarSrc}"
				alt="${safeUsername}"
			/>
			<div class="chat-header-info">
				<h3>${safeUsername}</h3>
				<p class="chat-header-status">${statusIcon} ${statusText}</p>
			</div>
			<div style="margin-left: auto; display: flex; gap: 0.5rem;">
				${friendButton}
				<button
					type="button"
					id="view-profile-btn"
					class="view-profile-btn"
					title="View Profile"
					style="padding: 0.5rem 1rem; background-color: #2196F3; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 500;"
				>
					👤 View Profile
				</button>
				<button
					type="button"
					id="invite-game-btn"
					class="invite-game-btn"
					title="${t('chat.inviteToGame')}"
					style="padding: 0.5rem 1rem; background-color: #4CAF50; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 500;"
				>
					🎮 ${t('chat.inviteToGame')}
				</button>
				<button
					type="button"
					id="block-user-btn"
					class="block-user-btn"
					title="${t('blockedUsers.block')}"
					style="padding: 0.5rem 1rem; background-color: #f44336; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 500;"
				>
					🚫 ${t('blockedUsers.block')}
				</button>
			</div>
		</div>			<div class="chat-messages" id="chat-messages">
				${renderMessages(messages, currentUserId)}
			</div>

			<div class="chat-input-container">
				<input
					type="text"
					id="chat-input"
					class="chat-input"
					placeholder="${t('chat.typeMessage')}"
					maxlength="1000"
				/>
				<button type="button" id="chat-send-btn" class="chat-send-btn">
					${t('chat.send')}
				</button>
			</div>
		</div>
	`;
}

function renderMessages(messages: ChatMessage[], currentUserId: number): string {
	if (messages.length === 0) {
		return `
			<div class="chat-no-messages">
				<p>${t('chat.noMessages')}</p>
			</div>
		`;
	}

	return messages.map(msg => {
		const isFromMe = msg.senderId === currentUserId;
		const messageClass = isFromMe ? 'message-sent' : 'message-received';

		return `
			<div class="chat-message ${messageClass}">
				<div class="message-content">
					${escapeHtml(msg.content)}
				</div>
				<div class="message-time">${formatMessageTime(msg.createdAt)}</div>
			</div>
		`;
	}).join('');
}

export function attachChatWindowListeners(container: HTMLElement, onSendMessage: (content: string) => void, onBlockUser?: () => void, onInviteToGame?: () => void, onViewProfile?: () => void, onAddFriend?: (userId: number) => void, onAcceptFriend?: (friendshipId: number) => void): void {
	const input = container.querySelector<HTMLInputElement>('#chat-input');
	const sendBtn = container.querySelector<HTMLButtonElement>('#chat-send-btn');
	const blockBtn = container.querySelector<HTMLButtonElement>('#block-user-btn');
	const inviteBtn = container.querySelector<HTMLButtonElement>('#invite-game-btn');
	const profileBtn = container.querySelector<HTMLButtonElement>('#view-profile-btn');
	const addFriendBtn = container.querySelector<HTMLButtonElement>('#add-friend-btn');
	const acceptFriendBtn = container.querySelector<HTMLButtonElement>('#accept-friend-btn');

	if (!input || !sendBtn) return;

	sendBtn.addEventListener('click', () => {
		const content = input.value.trim();
		if (content) {
			onSendMessage(content);
			input.value = '';
		}
	});

	input.addEventListener('keydown', (e) => {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			const content = input.value.trim();
			if (content) {
				onSendMessage(content);
				input.value = '';
			}
		}
	});

	// Block button listener
	if (blockBtn && onBlockUser)
		blockBtn.addEventListener('click', () => { onBlockUser(); });

	// Invite to game button listener
	if (inviteBtn && onInviteToGame)
		inviteBtn.addEventListener('click', () => { onInviteToGame(); });

	// View profile button listener
	if (profileBtn && onViewProfile)
		profileBtn.addEventListener('click', () => { onViewProfile(); });
	// Add friend button listener
	if (addFriendBtn && onAddFriend) {
		addFriendBtn.addEventListener('click', () => {
			const userId = parseInt(addFriendBtn.getAttribute('data-user-id') || '0', 10);
			if (userId)
				onAddFriend(userId);
		});
	}

	// Accept friend button listener
	if (acceptFriendBtn && onAcceptFriend) {
		acceptFriendBtn.addEventListener('click', () => {
			const friendshipId = parseInt(acceptFriendBtn.getAttribute('data-friendship-id') || '0', 10);
			if (friendshipId)
				onAcceptFriend(friendshipId);
		});
	}
	scrollToBottom(container);
}


export function scrollToBottom(container: HTMLElement): void {
	const messagesContainer = container.querySelector('#chat-messages');
	if (messagesContainer)
		messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

export function appendMessage(container: HTMLElement, message: ChatMessage, currentUserId: number): void {
	const messagesContainer = container.querySelector('#chat-messages');
	if (!messagesContainer) return;

	// Supprime le message "no messages" s'il existe
	const noMessagesDiv = messagesContainer.querySelector('.chat-no-messages');
	if (noMessagesDiv)
		noMessagesDiv.remove();

	//css different en fonction de l'envoyeur ou l'expediteur
	const isFromMe = message.senderId === currentUserId;
	const messageClass = isFromMe ? 'message-sent' : 'message-received';

	const messageElement = document.createElement('div');
	messageElement.className = `chat-message ${messageClass}`;
	messageElement.innerHTML = `
		<div class="message-content">
			${escapeHtml(message.content)}
		</div>
		<div class="message-time">${formatMessageTime(message.createdAt)}</div>
	`;

	messagesContainer.appendChild(messageElement);

	scrollToBottom(container);
}

function formatMessageTime(dateString: string): string {
	const date = new Date(dateString);
	const hours = date.getHours().toString().padStart(2, '0');
	const minutes = date.getMinutes().toString().padStart(2, '0');
	return `${hours}:${minutes}`;
}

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

export function updateFriendButton(otherUserId: number): void {
	const friendButtonContainer = document.querySelector('.chat-header > div:last-child');
	if (!friendButtonContainer) return;

	const friends = friendService.getCachedFriends();
	const isFriend = friends.some(f => f.friendId === otherUserId);


	let friendButtonHtml = '';
	if (isFriend) {
		friendButtonHtml = `
			<button
				type="button"
				id="friend-status-btn"
				class="friend-status-btn"
				disabled
				style="padding: 0.5rem 1rem; background-color: #4CAF50; color: white; border: none; border-radius: 6px; cursor: default; font-weight: 500;"
			>
				✓ ${t('chat.friends.isFriend')}
			</button>
		`;
	}
	else {
		friendButtonHtml = `
			<button
				type="button"
				id="add-friend-btn"
				class="add-friend-btn"
				data-user-id="${otherUserId}"
				title="${t('chat.friends.addFriend')}"
				style="padding: 0.5rem 1rem; background-color: #667eea; color: white; border: none; border-radius: 6px; cursor: pointer; font-weight: 500;"
			>
				➕ ${t('chat.friends.addFriend')}
			</button>
		`;
	}

	const existingFriendBtn = friendButtonContainer.querySelector('#add-friend-btn, #accept-friend-btn, #friend-status-btn');
	if (existingFriendBtn) {
		const tempDiv = document.createElement('div');
		tempDiv.innerHTML = friendButtonHtml;
		const newBtn = tempDiv.firstElementChild;
		if (newBtn) {
			existingFriendBtn.replaceWith(newBtn);

			if (newBtn.id === 'add-friend-btn') {
				newBtn.addEventListener('click', () => {
					const userId = parseInt(newBtn.getAttribute('data-user-id') || '0', 10);
					if (userId) {
						const event = new CustomEvent('addFriend', { detail: { userId } });
						window.dispatchEvent(event);
					}
				});
			}
			else if (newBtn.id === 'accept-friend-btn') {
				newBtn.addEventListener('click', () => {
					const friendshipId = parseInt(newBtn.getAttribute('data-friendship-id') || '0', 10);
					if (friendshipId) {
						const event = new CustomEvent('acceptFriend', { detail: { friendshipId } });
						window.dispatchEvent(event);
					}
				});
			}
		}
	}
}
