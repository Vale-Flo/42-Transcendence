// srcs/module/frontend/components/ChatPage.ts

import { t } from '../services/i18n.js';
import { router } from '../router.js';
import { chatService } from '../services/ChatService.js';
import type { ChatMessage, Conversation, OnlineUser } from '../services/ChatService.js';
import { renderUserList, attachUserListListeners } from '../chat/UserList.js';
import { renderConversationList, attachConversationListListeners } from '../chat/ConversationList.js';
import { renderChatWindow, attachChatWindowListeners, appendMessage, updateFriendButton } from '../chat/ChatWindow.js';
import { BlockService } from '../services/BlockService.js';
import { BlockedUsersModal } from './BlockedUsersModal.js';
import { webSocketService } from '../services/WebSocketService.js';
import { GameInvitationService } from '../services/GameInvitationService.js';
import type { GameInvitation } from '../services/GameInvitationService.js';
import { friendService } from '../services/FriendService.js';
import type { Friend, FriendRequest } from '../services/FriendService.js';


let currentTab: 'online' | 'conversations' | 'friends' = 'online';
let selectedUserId: number | null = null;
let selectedUsername: string | null = null;
let currentUserId: number | null = null;
let selectedUserAvatar: string | null = null;
let listenersAttached = false;
let blockService: BlockService | null = null;
let blockedUsersModal: BlockedUsersModal | null = null;
let blockListenersSetup = false;
let gameInvitationService: GameInvitationService | null = null;
let gameInvitationListenersSetup = false;
let friendServiceListenersSetup = false;

interface StoredUser {
	id: number;
	username?: string;
	email?: string;
}

function escapeHtml(value: string | null | undefined): string {
	if (!value)
		return "";
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function getStoredUser(): StoredUser | null {
	if (typeof window === 'undefined')
		return null;

	const raw = window.sessionStorage.getItem('user') ?? window.localStorage.getItem('user');
	if (!raw)
		return null;

	try {
		return JSON.parse(raw) as StoredUser;
	} catch (error) {
		console.error('[ChatPage] Failed to parse stored user payload:', error);
		return null;
	}
}

// Store listener references for proper cleanup
let chatServiceListeners: {
	onlineUsersUpdated?: (users: OnlineUser[]) => void;
	conversationsUpdated?: (conversations: Conversation[]) => void;
	newMessage?: (message: ChatMessage) => void;
	messageSent?: (message: ChatMessage) => void;
	messagesLoaded?: (otherUserId: number, messages: ChatMessage[]) => void;
	error?: (errorMessage: string) => void;
} = {};


async function loadChatData(): Promise<void> {
	const isConnected = await webSocketService.waitForConnection(5000);

	if (!isConnected)
		console.warn('[ChatPage] WebSocket connection timeout');

	chatService.loadOnlineUsers();
	chatService.loadConversations();
	friendService.loadFriends();
	friendService.loadPendingRequests();

	if (currentTab === 'online') {
		const cachedUsers = chatService.getCachedOnlineUsers();
		if (cachedUsers.length > 0)
			updateSidebar(cachedUsers);
	}
	else if (currentTab === 'conversations') {
		const cachedConversations = chatService.getCachedConversations();
		if (cachedConversations.length > 0)
			updateSidebar(cachedConversations);
	}
	else if (currentTab === 'friends') {
		renderFriendsTab();
	}
}


export async function renderChatPage(): Promise<void> {
	try {
		const app = document.getElementById('app');
		if (!app) throw new Error('app element not found');

		const user = getStoredUser();
		currentUserId = user?.id ?? null;

		app.innerHTML = /*html*/ `
			<section class="chat-page">
				<div class="chat-buttons">
					<h2>${t('chat.title')}</h2>
					<button type="button" id="blocked-users-btn" class="chat-send-btn" style="padding: 0.5rem 1rem;">
						🚫 ${t('blockedUsers.title')}
					</button>
				</div>

				<div class="chat-container">
					<!-- Sidebar gauche -->
					<div class="chat-sidebar">
						<div class="chat-tabs">
							<button
								type="button"
								class="chat-tab active"
								data-tab="online"
							>
								${t('chat.tabs.online')}
							</button>
							<button
								type="button"
								class="chat-tab"
								data-tab="conversations"
							>
								${t('chat.tabs.conversations')}
							</button>
							<button
								type="button"
								class="chat-tab"
								data-tab="friends"
							>
								${t('chat.tabs.friends')}
								<span id="pending-requests-badge" class="badge" style="display:none;">0</span>
							</button>
						</div>

						<div class="chat-sidebar-content" id="sidebar-content">
							<p>${t('chat.loading')}</p>
						</div>
					</div>

					<!-- Zone de chat principale -->
					<div class="chat-main" id="chat-main">
						${renderChatWindow(null, [], currentUserId || 0)}
					</div>
				</div>
			</section>
		`;

		attachEventListeners();

		setupChatServiceListeners();
		listenersAttached = true;

		initializeBlockService();
		initializeGameInvitationService();
		setupFriendServiceListeners();

		await loadChatData();

	} catch (err) {
		console.error('[ChatPage] Error rendering:', err);
	}
}

function attachEventListeners(): void {
	const tabs = document.querySelectorAll('.chat-tab');
	tabs.forEach(tab => {
		tab.addEventListener('click', () => {
			const tabName = tab.getAttribute('data-tab') as 'online' | 'conversations' | 'friends';
			switchTab(tabName);
		});
	});

	// Bouton pour ouvrir la modal des utilisateurs blovk
	const blockedUsersBtn = document.getElementById('blocked-users-btn');
	if (blockedUsersBtn) {
		blockedUsersBtn.addEventListener('click', () => {
			if (blockedUsersModal) {
				blockedUsersModal.open();
			}
		});
	}

	window.addEventListener('addFriend', (e: Event) => {
		const customEvent = e as CustomEvent;
		const userId = customEvent.detail?.userId;
		if (userId) {
			handleAddFriend(userId);
		}
	});

	window.addEventListener('acceptFriend', (e: Event) => {
		const customEvent = e as CustomEvent;
		const friendshipId = customEvent.detail?.friendshipId;
		if (friendshipId) {
			handleAcceptFriend(friendshipId);
		}
	});
}

function initializeBlockService(): void {
	if (blockService && blockListenersSetup) {
		return;
	}

	try {
		// Utiliser l'instance WebSocketService existante (partagee avec ChatService)
		blockService = BlockService.getInstance(webSocketService);
		blockService.setupListeners();

		blockedUsersModal = new BlockedUsersModal(blockService);

		setupBlockServiceListeners();

		blockService.loadBlockedUsers();

		blockListenersSetup = true;
	} catch (error) {
		console.error('[ChatPage] Failed to initialize BlockService:', error);
	}
}

function initializeGameInvitationService(): void {
	if (gameInvitationService && gameInvitationListenersSetup)
		return;

	try {
		gameInvitationService = GameInvitationService.getInstance();

		setupGameInvitationListeners();

		gameInvitationListenersSetup = true;
	} catch (error) {
		console.error('[ChatPage] Failed to initialize GameInvitationService:', error);
	}
}

function setupBlockServiceListeners(): void {
	if (!blockService) return;

	blockService.on('blockSuccess', (data: any) => {
		// Si l'utilisateur bloque est actuellement sélectionne, fermer le chat
		if (selectedUserId === data.blockedUserId) {
			selectedUserId = null;
			selectedUsername = null;
			selectedUserAvatar = null;
			const chatMain = document.getElementById('chat-main');
			if (chatMain && currentUserId)
				chatMain.innerHTML = renderChatWindow(null, [], currentUserId);
		}

		// Recharger les listes
		chatService.loadOnlineUsers();
		chatService.loadConversations();
	});

	blockService.on('unblockSuccess', (data: any) => {
		// Recharger les listes
		chatService.loadOnlineUsers();
		chatService.loadConversations();
	});

	blockService.on('userBlockedYou', (data: any) => {
		// Si le chat était ouvert avec cet utilisateur, le fermer
		if (selectedUserId === data.blockerId) {
			selectedUserId = null;
			selectedUsername = null;
			selectedUserAvatar = null;
			const chatMain = document.getElementById('chat-main');
			if (chatMain && currentUserId)
				chatMain.innerHTML = renderChatWindow(null, [], currentUserId);
		}
	});
}

function setupGameInvitationListeners(): void {
	if (!gameInvitationService) return;

	gameInvitationService.onInvitationSent((data: { invitation: GameInvitation }) => {
		showNotification(`${t('chat.invitationSent')} ${data.invitation.inviteeUsername}`, 'success');
	});


	gameInvitationService.onInvitationDeclined((data: { invitation: GameInvitation }) => {
		if (currentUserId === data.invitation.inviter_id)
			showNotification(`${data.invitation.inviteeUsername} ${t('chat.declinedInvitation')}`, 'info');
	});

	gameInvitationService.onInvitationCancelled((data: { invitation: GameInvitation }) => {
		showNotification(`${t('chat.invitationCancelled')}`, 'info');
	});
}

function setupChatServiceListeners(): void {
	if (Object.keys(chatServiceListeners).length > 0) {
		removeChatServiceListeners();
	}

	chatServiceListeners.onlineUsersUpdated = (users: OnlineUser[]) => {
		if (currentTab === 'online')
			updateSidebar(users);
	};

	chatServiceListeners.conversationsUpdated = (conversations: Conversation[]) => {
		if (currentTab === 'conversations')
			updateSidebar(conversations);
	};

	chatServiceListeners.newMessage = (message: ChatMessage) => {

		if (selectedUserId === message.senderId) {
			const chatMain = document.getElementById('chat-main');
			const chatMessages = chatMain?.querySelector('#chat-messages');
			if (chatMain && chatMessages && currentUserId)
				appendMessage(chatMain, message, currentUserId);
		}

		setTimeout(() => {
			chatService.loadConversations();
		}, 100);
	};

	chatServiceListeners.messageSent = (message: ChatMessage) => {
		if (selectedUserId === message.receiverId) {
			const chatMain = document.getElementById('chat-main');
			const chatMessages = chatMain?.querySelector('#chat-messages');
			if (chatMain && chatMessages && currentUserId) {
				appendMessage(chatMain, message, currentUserId);
			}
		}

		setTimeout(() => {
			chatService.loadConversations();
		}, 100);
	};

	chatServiceListeners.messagesLoaded = (otherUserId: number, messages: ChatMessage[]) => {
		if (selectedUserId === otherUserId && currentUserId) {
			renderChatWindowWithMessages(selectedUsername, messages);
		}
	};

	chatServiceListeners.error = (errorMessage: string) => {
		console.info('[ChatPage] Error:', errorMessage);
	};

	chatService.on('onlineUsersUpdated', chatServiceListeners.onlineUsersUpdated);
	chatService.on('conversationsUpdated', chatServiceListeners.conversationsUpdated);
	chatService.on('newMessage', chatServiceListeners.newMessage);
	chatService.on('messageSent', chatServiceListeners.messageSent);
	chatService.on('messagesLoaded', chatServiceListeners.messagesLoaded);
	chatService.on('error', chatServiceListeners.error);
}

function removeChatServiceListeners(): void {
	if (chatServiceListeners.onlineUsersUpdated) {
		chatService.off('onlineUsersUpdated', chatServiceListeners.onlineUsersUpdated);
	}
	if (chatServiceListeners.conversationsUpdated) {
		chatService.off('conversationsUpdated', chatServiceListeners.conversationsUpdated);
	}
	if (chatServiceListeners.newMessage) {
		chatService.off('newMessage', chatServiceListeners.newMessage);
	}
	if (chatServiceListeners.messageSent) {
		chatService.off('messageSent', chatServiceListeners.messageSent);
	}
	if (chatServiceListeners.messagesLoaded) {
		chatService.off('messagesLoaded', chatServiceListeners.messagesLoaded);
	}
	if (chatServiceListeners.error) {
		chatService.off('error', chatServiceListeners.error);
	}

	chatServiceListeners = {};
}

function switchTab(tabName: 'online' | 'conversations' | 'friends'): void {
	currentTab = tabName;

	const tabs = document.querySelectorAll('.chat-tab');
	tabs.forEach(tab => {
		if (tab.getAttribute('data-tab') === tabName) {
			tab.classList.add('active');
		} else {
			tab.classList.remove('active');
		}
	});

	if (tabName === 'online') {
		const users = chatService.getCachedOnlineUsers();
		updateSidebar(users);
	}
	else if (tabName === 'conversations') {
		const conversations = chatService.getCachedConversations();
		updateSidebar(conversations);
	}
	else if (tabName === 'friends') {
		renderFriendsTab();
	}
}


function updateSidebar(data: OnlineUser[] | Conversation[]): void {
	const sidebarContent = document.getElementById('sidebar-content');
	if (!sidebarContent) return;

	if (currentTab === 'online') {
		let users = data as OnlineUser[];
		if (currentUserId !== null)
			users = users.filter(u => u.userId !== currentUserId);

		if (blockService)
			users = users.filter(u => !blockService!.isUserBlocked(u.userId));

		sidebarContent.innerHTML = renderUserList(users, () => { });
		attachUserListListeners(sidebarContent, handleUserClick);
	}
	else {
		let conversations = data as Conversation[];

		if (blockService) {
			conversations = conversations.filter(c => !blockService!.isUserBlocked(c.otherUserId));
		}

		sidebarContent.innerHTML = renderConversationList(conversations, currentUserId || 0);
		attachConversationListListeners(sidebarContent, handleConversationClick);
	}
}


function handleUserClick(userId: number, username: string): void {
	selectedUserId = userId;
	selectedUsername = username;
	selectedUserAvatar = lookupAvatarForUser(userId);

	chatService.setCurrentChat(userId);

	chatService.loadMessages(userId);

	chatService.loadConversations();
}

function lookupAvatarForUser(userId: number | null): string | null {
	if (userId === null)
		return null;
	const onlineUser = chatService.getCachedOnlineUsers().find(u => u.userId === userId && typeof u.avatarUrl === "string" && u.avatarUrl.trim().length > 0);
	if (onlineUser?.avatarUrl)
		return onlineUser.avatarUrl;
	const conversation = chatService.getCachedConversations().find(c => c.otherUserId === userId && typeof c.avatarUrl === "string" && c.avatarUrl.trim().length > 0);
	if (conversation?.avatarUrl)
		return conversation.avatarUrl;
	return null;
}

function handleConversationClick(userId: number, username: string): void {
	selectedUserId = userId;
	selectedUsername = username;

	chatService.setCurrentChat(userId);

	chatService.loadMessages(userId);
}


function renderChatWindowWithMessages(username: string | null, messages: ChatMessage[]): void {
	const chatMain = document.getElementById('chat-main');
	if (!chatMain || !currentUserId) return;

	const isOnline = selectedUserId !== null &&
		chatService.getCachedOnlineUsers().some(u => u.userId === selectedUserId);

	const avatarUrl = lookupAvatarForUser(selectedUserId) ?? selectedUserAvatar;
	selectedUserAvatar = avatarUrl ?? null;

	chatMain.innerHTML = renderChatWindow(username, messages, currentUserId, isOnline, selectedUserId || undefined, avatarUrl ?? undefined);
	attachChatWindowListeners(chatMain, handleSendMessage, handleBlockUser, handleInviteToGame, handleViewProfile, handleAddFriend, handleAcceptFriend);
}


function handleSendMessage(content: string): void {
	if (!selectedUserId) {
		console.warn('[ChatPage] No user selected');
		return;
	}

	chatService.sendMessage(selectedUserId, content);
}

function handleBlockUser(): void {
	if (!selectedUserId || !blockService) {
		console.warn('[ChatPage] No user selected or BlockService not initialized');
		return;
	}

	const confirmed = confirm(`${t('blockedUsers.confirmBlock')}\n${selectedUsername || `User #${selectedUserId}`}?`);
	if (confirmed) {
		blockService.blockUser(selectedUserId);
	}
}

function handleViewProfile(): void {
	if (!selectedUsername) {
		console.warn('[ChatPage] No user selected');
		return;
	}
	sessionStorage.setItem('viewingProfileUsername', selectedUsername);
	router.navigate(`/user-profile/${encodeURIComponent(selectedUsername)}`);
}

function handleInviteToGame(): void {
	if (!selectedUserId || !gameInvitationService) {
		console.warn('[ChatPage] No user selected or GameInvitationService not initialized');
		return;
	}

	const confirmed = confirm(`${t('chat.confirmInvite')} ${selectedUsername || `User #${selectedUserId}`}?`);
	if (confirmed) {
		gameInvitationService.sendInvitation(selectedUserId);
	}
}

function handleAddFriend(userId: number): void {
	console.log('[ChatPage] Adding friend:', userId);
	friendService.sendRequest(userId);
	showNotification(t('chat.friends.addFriend'), 'success');
}

function handleAcceptFriend(friendshipId: number): void {
	console.log('[ChatPage] Accepting friend request:', friendshipId);
	friendService.acceptRequest(friendshipId);
	showNotification(t('chat.friends.accept'), 'success');
}

function showNotification(message: string, type: 'success' | 'error' | 'info' = 'info'): void {
	const notification = document.createElement('div');
	notification.style.cssText = `
		position: fixed;
		top: 20px;
		right: 20px;
		padding: 1rem 1.5rem;
		background-color: ${type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : '#2196F3'};
		color: white;
		border-radius: 6px;
		box-shadow: 0 4px 6px rgba(0,0,0,0.1);
		z-index: 10000;
		font-weight: 500;
		animation: slideIn 0.3s ease-out;
	`;
	notification.textContent = message;
	document.body.appendChild(notification);

	setTimeout(() => {
		notification.style.animation = 'slideOut 0.3s ease-in';
		setTimeout(() => notification.remove(), 300);
	}, 3000);
}

export function showInvitationReceivedNotification(invitation: GameInvitation): void {
	console.log('[showInvitationReceivedNotification] Called with invitation:', invitation);

	const service = GameInvitationService.getInstance();
	const inviterName = escapeHtml(invitation.inviterUsername ?? `User #${invitation.inviter_id}`);

	const notification = document.createElement('div');
	notification.id = `game-invitation-${invitation.id}`;
	notification.style.cssText = `
		position: fixed;
		top: 20px;
		right: 20px;
		padding: 1.5rem;
		background-color: white;
		border: 2px solid #4CAF50;
		border-radius: 8px;
		box-shadow: 0 4px 12px rgba(0,0,0,0.2);
		z-index: 10000;
		min-width: 300px;
	`;

	notification.innerHTML = `
		<div style="margin-bottom: 1rem;">
			<strong style="color: #333; font-size: 1.1rem;">🎮 ${t('chat.gameInvitation')}</strong>
			<p style="margin: 0.5rem 0; color: #666;">${inviterName} ${t('chat.invitesYouToPlay')}</p>
		</div>
		<div style="display: flex; gap: 0.5rem;">
			<button id="accept-invitation-${invitation.id}" style="flex: 1; padding: 0.5rem; background-color: #4CAF50; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: 500;">
				✅ ${t('chat.accept')}
			</button>
			<button id="decline-invitation-${invitation.id}" style="flex: 1; padding: 0.5rem; background-color: #f44336; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: 500;">
				❌ ${t('chat.decline')}
			</button>
		</div>
	`;

	document.body.appendChild(notification);

	const acceptBtn = document.getElementById(`accept-invitation-${invitation.id}`);
	const declineBtn = document.getElementById(`decline-invitation-${invitation.id}`);

	acceptBtn?.addEventListener('click', () => {
		service.acceptInvitation(invitation.id);
		notification.remove();
	});

	declineBtn?.addEventListener('click', () => {
		console.log('[showInvitationReceivedNotification] Decline clicked');
		service.declineInvitation(invitation.id);
		notification.remove();
	});

	// Auto-remove apres 30 secondes
	setTimeout(() => {
		const existingNotification = document.getElementById(`game-invitation-${invitation.id}`);
		if (existingNotification) {
			existingNotification.remove();
			service.declineInvitation(invitation.id);
		}
	}, 30000);
}


function setupFriendServiceListeners(): void {
	if (friendServiceListenersSetup) return;
	friendServiceListenersSetup = true;

	friendService.on('friendsUpdated', (friends: Friend[]) => {
		if (currentTab === 'friends')
			renderFriendsTab();

		if (selectedUserId)
			updateFriendButton(selectedUserId);
	});

	friendService.on('pendingRequestsUpdated', (requests: FriendRequest[]) => {
		updatePendingRequestsBadge(requests.length);
		if (currentTab === 'friends')
			renderFriendsTab();
	});

	friendService.on('requestReceived', (request: FriendRequest) => {
		console.log('[ChatPage] Friend request received:', request);
		updatePendingRequestsBadge(friendService.getCachedPendingRequests().length);

		if (selectedUserId === request.requesterId) {
			updateFriendButton(selectedUserId);
		}
	});

	friendService.on('requestSent', () => {
		if (selectedUserId)
			updateFriendButton(selectedUserId);
	});

	friendService.on('requestAccepted', (friendship: any) => {
		if (currentTab === 'friends')
			renderFriendsTab();

		const currentUser = getStoredUser() ?? { id: -1 };
		const otherUserId = friendship.requesterId === currentUser.id ? friendship.addresseeId : friendship.requesterId;

		if (selectedUserId && selectedUserId === otherUserId) {
			updateFriendButton(selectedUserId);
		}
	});

	friendService.on('friendRemoved', (data: { friendId: number }) => {
		if (currentTab === 'friends')
			renderFriendsTab();

		if (selectedUserId === data.friendId)
			updateFriendButton(selectedUserId);

	});

	friendService.on('friendOnlineStatusChanged', () => {
		if (currentTab === 'friends')
			renderFriendsTab();
	});

	friendService.on('error', (message: string) => {
		showNotification(message, 'error');
	});
}

function updatePendingRequestsBadge(count: number): void {
	const badge = document.getElementById('pending-requests-badge');
	if (!badge) return;

	if (count > 0) {
		badge.textContent = count.toString();
		badge.style.display = 'inline-block';
	}
	else
		badge.style.display = 'none';
}

function renderFriendsTab(): void {
	const sidebarContent = document.getElementById('sidebar-content');
	if (!sidebarContent) return;

	const friends = friendService.getCachedFriends();
	const pendingRequests = friendService.getCachedPendingRequests();

	let html = '<div class="friends-list">';

	// Section des demandes en attente
	if (pendingRequests.length > 0) {
		html += `
			<div class="friends-section">
				<h3 class="friends-section-title">📬 ${t('chat.friends.pendingRequests')} (${pendingRequests.length})</h3>
				<div class="friends-requests-list">
		`;

		pendingRequests.forEach(request => {
			const requesterName = escapeHtml(request.requesterUsername ?? `User #${request.requesterId}`);
			html += `
				<div class="friend-request-item" data-request-id="${request.id}">
					<div class="friend-info">
						<span class="friend-username">${requesterName}</span>
					</div>
					<div class="friend-actions">
						<button class="btn-accept-friend" data-friendship-id="${request.id}" title="${t('chat.friends.accept')}">
							✓
						</button>
						<button class="btn-decline-friend" data-friendship-id="${request.id}" title="${t('chat.friends.decline')}">
							✗
						</button>
					</div>
				</div>
			`;
		});

		html += `
				</div>
			</div>
		`;
	}

	// Section des amis
	html += `
		<div class="friends-section">
			<h3 class="friends-section-title">👥 ${t('chat.friends.myFriends')} (${friends.length})</h3>
	`;

	if (friends.length === 0) {
		html += `<p class="friends-empty">${t('chat.friends.noFriends')}</p>`;
	} else {
		html += '<div class="friends-users-list">';

		friends.forEach(friend => {
			const onlineStatus = friend.isOnline ? '●' : '○';
			const onlineClass = friend.isOnline ? 'online' : 'offline';
			const friendName = escapeHtml(friend.friendUsername ?? `User #${friend.friendId}`);

			html += `
				<div class="friend-item ${onlineClass}" data-friend-id="${friend.friendId}">
					<div class="friend-info">
						<span class="friend-status">${onlineStatus}</span>
						<span class="friend-username">${friendName}</span>
					</div>
					<div class="friend-actions">
						<button class="btn-remove-friend" data-friend-id="${friend.friendId}" title="${t('chat.friends.remove')}">
							🗑️
						</button>
					</div>
				</div>
			`;
		});

		html += '</div>';
	}

	html += `
		</div>
	</div>
	`;

	sidebarContent.innerHTML = html;
	attachFriendsListListeners(sidebarContent);
}

function attachFriendsListListeners(container: HTMLElement): void {
	container.querySelectorAll('.btn-accept-friend').forEach(btn => {
		btn.addEventListener('click', (e) => {
			const friendshipId = parseInt((e.target as HTMLElement).getAttribute('data-friendship-id') || '0');
			if (friendshipId) {
				friendService.acceptRequest(friendshipId);
			}
		});
	});

	container.querySelectorAll('.btn-decline-friend').forEach(btn => {
		btn.addEventListener('click', (e) => {
			const friendshipId = parseInt((e.target as HTMLElement).getAttribute('data-friendship-id') || '0');
			if (friendshipId) {
				friendService.declineRequest(friendshipId);
			}
		});
	});

	container.querySelectorAll('.btn-remove-friend').forEach(btn => {
		btn.addEventListener('click', (e) => {
			const friendId = parseInt((e.target as HTMLElement).getAttribute('data-friend-id') || '0');
			if (friendId) {
				if (confirm(t('chat.friends.confirmRemove'))) {
					friendService.removeFriend(friendId);
				}
			}
		});
	});
}

export function cleanupChatPage(): void {
	selectedUserId = null;
	selectedUsername = null;
	currentTab = 'online';

	chatService.setCurrentChat(null);

	removeChatServiceListeners();
	blockService?.cleanup();
	friendService.reset();
}
