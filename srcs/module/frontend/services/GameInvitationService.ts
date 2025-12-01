import { webSocketService } from './WebSocketService.js';

export interface GameInvitation {
	id: number;
	inviter_id: number;
	inviterUsername: string;
	invitee_id: number;
	inviteeUsername: string;
	status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
	room_id: string | null;
	created_at: string;
	expires_at: string;
	responded_at: string | null;
}

type InvitationSentCallback = (data: { invitation: GameInvitation }) => void;
type InvitationReceivedCallback = (data: { invitation: GameInvitation }) => void;
type InvitationAcceptedCallback = (data: { invitation: GameInvitation }) => void;
type InvitationDeclinedCallback = (data: { invitation: GameInvitation }) => void;
type InvitationCancelledCallback = (data: { invitation: GameInvitation }) => void;

export class GameInvitationService {
	private static instance: GameInvitationService | null = null;
	private listeners: Map<string, Function[]> = new Map();

	private constructor() {}

	static getInstance(): GameInvitationService
	{
		if (!GameInvitationService.instance)
			GameInvitationService.instance = new GameInvitationService();

		return GameInvitationService.instance!;
	}

	sendInvitation(inviteeId: number): void
	{
		webSocketService.send('gameInvitation', 'sendInvitation', { inviteeId });
	}

	acceptInvitation(invitationId: number): void
	{
		webSocketService.send('gameInvitation', 'acceptInvitation', { invitationId });
	}

	declineInvitation(invitationId: number): void
	{
		webSocketService.send('gameInvitation', 'declineInvitation', { invitationId });
	}

	cancelInvitation(invitationId: number): void
	{
		webSocketService.send('gameInvitation', 'cancelInvitation', { invitationId });
	}

	onInvitationSent(callback: InvitationSentCallback): void
	{
		this.addEventListener('invitationSent', callback);
	}

	onInvitationReceived(callback: InvitationReceivedCallback): void
	{
		this.addEventListener('invitationReceived', callback);
	}

	onInvitationAccepted(callback: InvitationAcceptedCallback): void
	{
		this.addEventListener('invitationAccepted', callback);
	}

	onInvitationDeclined(callback: InvitationDeclinedCallback): void
	{
		this.addEventListener('invitationDeclined', callback);
	}

	onInvitationCancelled(callback: InvitationCancelledCallback): void
	{
		this.addEventListener('invitationCancelled', callback);
	}

	private addEventListener(eventType: string, callback: Function): void
	{
		if (!this.listeners.has(eventType))
			this.listeners.set(eventType, []);
		this.listeners.get(eventType)!.push(callback);
	}

	setupListeners(): void
	{
		webSocketService.on('gameInvitation', 'invitationSent', (data: any) => {
			const listeners = this.listeners.get('invitationSent');
			if (listeners)
				listeners.forEach(callback => callback(data));
		});

		webSocketService.on('gameInvitation', 'invitationReceived', (data: any) => {
			const listeners = this.listeners.get('invitationReceived');
			if (listeners)
				listeners.forEach(callback => callback(data));
		});

		webSocketService.on('gameInvitation', 'invitationAccepted', (data: any) => {
			const listeners = this.listeners.get('invitationAccepted');
			if (listeners)
				listeners.forEach(callback => callback(data));
		});

		webSocketService.on('gameInvitation', 'invitationDeclined', (data: any) => {
			const listeners = this.listeners.get('invitationDeclined');
			if (listeners)
				listeners.forEach(callback => callback(data));
		});

		webSocketService.on('gameInvitation', 'invitationCancelled', (data: any) => {
			const listeners = this.listeners.get('invitationCancelled');
			if (listeners)
				listeners.forEach(callback => callback(data));
		});

		webSocketService.on('gameInvitation', 'error', (data: any) => {
			console.error('[GameInvitationService] Error:', data.message);

			const notification = document.createElement('div');
			notification.style.cssText = `
				position: fixed;
				top: 20px;
				right: 20px;
				padding: 1rem 1.5rem;
				background-color: #f44336;
				color: white;
				border-radius: 6px;
				box-shadow: 0 4px 6px rgba(0,0,0,0.1);
				z-index: 10000;
				font-weight: 500;
			`;
			notification.textContent = data.message || 'Error: invitation failed';
			document.body.appendChild(notification);
			setTimeout(() => notification.remove(), 3000);
		});
	}

	clearListeners(): void
	{
		this.listeners.clear();
	}

	static reset(): void
	{
		if (GameInvitationService.instance)
		{
			GameInvitationService.instance.clearListeners();
			GameInvitationService.instance = null;
		}
	}
}
