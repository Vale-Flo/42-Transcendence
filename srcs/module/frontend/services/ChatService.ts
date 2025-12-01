import { webSocketService } from './WebSocketService.js';

export interface ChatMessage {
	id: number;
	senderId: number;
	receiverId: number;
	content: string;
	isRead: boolean;
	createdAt: string;
	senderUsername?: string;
}

export interface Conversation {
	otherUserId: number;
	otherUsername: string;
	avatarUrl?: string | null;
	lastMessage: string;
	lastMessageAt: string;
	lastMessageSenderId: number;
	unreadCount: number;
}

export interface OnlineUser {
	userId: number;
	username: string;
	email: string;
	avatarUrl?: string | null;
}


export class ChatService {
	private listeners: Map<string, Set<Function>> = new Map();
	private conversations: Conversation[] = [];
	private onlineUsers: OnlineUser[] = [];
	private messageCache: Map<number, ChatMessage[]> = new Map(); // userId -> messages[]
	private currentChatUserId: number | null = null;
	private wsListenersSetup = false; // Flag pour éviter les listeners multiples

	constructor()
	{
		this.setupWebSocketListeners();
	}

	private setupWebSocketListeners(): void
	{
		// evite de setup les listeners plusieurs fois
		if (this.wsListenersSetup)
			return;

		this.wsListenersSetup = true;

		// Nouveau message reçu
		webSocketService.on('chat', 'newMessage', (data: unknown) => {
			const message = data as ChatMessage;
			this.handleNewMessage(message);
		});

		// Message envoye avec succe
		webSocketService.on('chat', 'messageSent', (data: unknown) => {
			const message = data as { message: ChatMessage };
			this.handleMessageSent(message.message);
		});

		// Liste des conversations recue
		webSocketService.on('chat', 'conversationsList', (data: unknown) => {
			const payload = data as { conversations: Conversation[] };
			this.conversations = payload.conversations;
			this.emit('conversationsUpdated', this.conversations);
		});

		// Historique des messages recu
		webSocketService.on('chat', 'messageHistory', (data: unknown) => {
			const payload = data as { otherUserId: number; messages: ChatMessage[] };
			this.messageCache.set(payload.otherUserId, payload.messages);
			this.emit('messagesLoaded', payload.otherUserId, payload.messages);
		});

		// Liste des utilisateurs en ligne recue
		webSocketService.on('chat', 'onlineUsersList', (data: unknown) => {
			const payload = data as { users: OnlineUser[] };
			this.onlineUsers = payload.users;
			this.emit('onlineUsersUpdated', this.onlineUsers);
		});

		// Messages marqués comme lus
		webSocketService.on('chat', 'messagesMarkedAsRead', (data: unknown) => {
			const payload = data as { otherUserId: number };
			this.emit('messagesRead', payload.otherUserId);
		});

		// Erreur
		webSocketService.on('chat', 'error', (data: unknown) => {
			const payload = data as { message: string };
			console.error('[ChatService] Error:', payload.message);
			this.emit('error', payload.message);
		});
	}

	private handleNewMessage(message: ChatMessage): void
	{
		// Ajouter au cache si la conversation est ouverte
		const otherUserId = message.senderId;
		const cached = this.messageCache.get(otherUserId) || [];

		// Verifier si le message n'est pas deja dans le cache (par son ID)
		const exists = cached.some(msg => msg.id === message.id);
		if (!exists)
		{
			cached.push(message);
			this.messageCache.set(otherUserId, cached);
		}

		// Notifier les listeners
		this.emit('newMessage', message);

		// Si le chat est ouvert avec cet utilisateur marquer comme lu
		if (this.currentChatUserId === otherUserId)
			this.markAsRead(otherUserId);
	}


	private handleMessageSent(message: ChatMessage): void
	{
		// Ajouter au cache UNIQUEMENT si pas deja present
		const otherUserId = message.receiverId;
		const cached = this.messageCache.get(otherUserId) || [];

		// Vérifier si le message n'est pas déjà dans le cache (par son ID)
		const exists = cached.some(msg => msg.id === message.id);
		if (!exists)
		{
			cached.push(message);
			this.messageCache.set(otherUserId, cached);
		}

		// Notifier les listeners
		this.emit('messageSent', message);
	}

	sendMessage(receiverId: number, content: string): void
	{
		if (!content || content.trim().length === 0)
		{
			console.warn('[ChatService] Message vide, envoi annulé');
			return;
		}

		webSocketService.send('chat', 'sendMessage', {
			receiverId,
			content: content.trim()
		});
	}

	loadConversations(): void
	{
		webSocketService.send('chat', 'getConversations', {});
	}

	loadMessages(otherUserId: number, limit = 50): void
	{
		webSocketService.send('chat', 'getMessages', {
			otherUserId,
			limit
		});
	}

	markAsRead(otherUserId: number): void
	{
		webSocketService.send('chat', 'markAsRead', {
			otherUserId
		});
	}


	loadOnlineUsers(): void
	{
		webSocketService.send('chat', 'getOnlineUsers', {});
	}

	setCurrentChat(userId: number | null): void
	{
		this.currentChatUserId = userId;
		if (userId !== null) {
			this.markAsRead(userId);
		}
	}

	getCachedMessages(userId: number): ChatMessage[]
	{
		return this.messageCache.get(userId) || [];
	}


	getCachedConversations(): Conversation[]
	{
		return this.conversations;
	}

	getCachedOnlineUsers(): OnlineUser[]
	{
		return this.onlineUsers;
	}

	on(event: string, callback: Function): void
	{
		if (!this.listeners.has(event))
			this.listeners.set(event, new Set());
		this.listeners.get(event)!.add(callback);
	}

	off(event: string, callback: Function): void
	{
		this.listeners.get(event)?.delete(callback);
	}

	private emit(event: string, ...args: unknown[]): void
	{
		this.listeners.get(event)?.forEach(callback => {
			try {
				callback(...args);
			} catch (err) {
				console.error(`[ChatService] Error in listener for ${event}:`, err);
			}
		});
	}

	reset(): void
	{
		this.conversations = [];
		this.onlineUsers = [];
		this.messageCache.clear();
		this.currentChatUserId = null;
	}
}

export const chatService = new ChatService();
export default chatService;
