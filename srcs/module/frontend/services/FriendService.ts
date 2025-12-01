import { webSocketService } from './WebSocketService.js';

export interface Friend {
	id: number;
	friendId: number;
	friendUsername: string;
	friendEmail: string;
	isOnline: boolean;
	created_at: string;
}

export interface FriendRequest {
	id: number;
	requesterId: number;
	requesterUsername: string;
	requesterEmail?: string;
	addresseeId: number;
	addresseeUsername?: string;
	addresseeEmail?: string;
	status: 'pending' | 'accepted' | 'declined';
	createdAt: string;
}

export interface FriendshipStatus {
	targetUserId: number;
	friendship: {
		id: number;
		requester_id: number;
		addressee_id: number;
		status: string;
	} | null;
	areFriends: boolean;
	hasPendingRequest: boolean;
	isRequester: boolean;
}

export class FriendService {
	private listeners: Map<string, Set<Function>> = new Map();
	private friends: Friend[] = [];
	private pendingRequests: FriendRequest[] = [];
	private sentRequests: FriendRequest[] = [];
	private wsListenersSetup = false;

	constructor()
	{
		this.setupWebSocketListeners();
	}

	private setupWebSocketListeners(): void
	{
		if (this.wsListenersSetup) return;
		this.wsListenersSetup = true;

		webSocketService.on('friend', 'requestSent', (data: unknown) => {
			const payload = data as { friendship: FriendRequest };

			this.sentRequests.push(payload.friendship);

			this.emit('requestSent', payload.friendship);
			this.emit('sentRequestsUpdated', this.sentRequests);
		});

		webSocketService.on('friend', 'requestReceived', (data: unknown) => {
			const payload = data as { friendship: FriendRequest };
			this.pendingRequests.push(payload.friendship);
			this.emit('requestReceived', payload.friendship);
			this.emit('pendingRequestsUpdated', this.pendingRequests);
		});

		webSocketService.on('friend', 'requestAccepted', (data: unknown) => {
			const payload = data as { friendship: FriendRequest };

			this.pendingRequests = this.pendingRequests.filter(
				req => req.id !== payload.friendship.id
			);
			this.sentRequests = this.sentRequests.filter(
				req => req.id !== payload.friendship.id
			);

			this.emit('requestAccepted', payload.friendship);
			this.emit('pendingRequestsUpdated', this.pendingRequests);
		});

		webSocketService.on('friend', 'requestDeclined', (data: unknown) => {
			const payload = data as { friendshipId: number; declinedBy?: string };

			this.pendingRequests = this.pendingRequests.filter(
				req => req.id !== payload.friendshipId
			);
			this.sentRequests = this.sentRequests.filter(
				req => req.id !== payload.friendshipId
			);

			this.emit('requestDeclined', payload);
			this.emit('pendingRequestsUpdated', this.pendingRequests);
		});

		webSocketService.on('friend', 'friendRemoved', (data: unknown) => {
			const payload = data as { friendId: number };

			this.friends = this.friends.filter(
				friend => friend.friendId !== payload.friendId
			);

			this.pendingRequests = this.pendingRequests.filter(
				req => req.requesterId !== payload.friendId
			);
			this.sentRequests = this.sentRequests.filter(
				req => req.addresseeId !== payload.friendId
			);

			this.emit('friendRemoved', payload);
			this.emit('friendsUpdated', this.friends);
		});

		webSocketService.on('friend', 'friendsList', (data: unknown) => {
			const payload = data as { friends: Friend[] };
			this.friends = payload.friends;
			this.emit('friendsUpdated', this.friends);
		});

		webSocketService.on('friend', 'pendingRequestsList', (data: unknown) => {
			const payload = data as { requests: FriendRequest[] };
			this.pendingRequests = payload.requests;
			this.emit('pendingRequestsUpdated', this.pendingRequests);
		});

		webSocketService.on('friend', 'sentRequestsList', (data: unknown) => {
			const payload = data as { requests: FriendRequest[] };
			this.sentRequests = payload.requests;
			this.emit('sentRequestsUpdated', this.sentRequests);
		});

		webSocketService.on('friend', 'friendshipStatus', (data: unknown) => {
			const payload = data as FriendshipStatus;
			this.emit('friendshipStatusReceived', payload);
		});

		webSocketService.on('friend', 'friendOnlineStatusChanged', (data: unknown) => {
			const payload = data as { userId: number; isOnline: boolean };

			this.friends = this.friends.map(friend =>
				friend.friendId === payload.userId
					? { ...friend, isOnline: payload.isOnline }
					: friend
			);

			this.emit('friendOnlineStatusChanged', payload);
			this.emit('friendsUpdated', this.friends);
		});

		webSocketService.on('friend', 'error', (data: unknown) => {
			const payload = data as { message: string };
			console.error('[FriendService] Error:', payload.message);
			this.emit('error', payload.message);
		});
	}

	sendRequest(addresseeId: number): void
	{
		webSocketService.send('friend', 'sendRequest', { addresseeId });
	}

	acceptRequest(friendshipId: number): void
	{
		webSocketService.send('friend', 'acceptRequest', { friendshipId });
	}

	declineRequest(friendshipId: number): void
	{
		webSocketService.send('friend', 'declineRequest', { friendshipId });
	}

	removeFriend(friendId: number): void
	{
		webSocketService.send('friend', 'removeFriend', { friendId });
	}

	loadFriends(): void
	{
		webSocketService.send('friend', 'getFriends', {});
	}

	loadPendingRequests(): void
	{
		webSocketService.send('friend', 'getPendingRequests', {});
	}

	loadSentRequests(): void
	{
		webSocketService.send('friend', 'getSentRequests', {});
	}

	checkFriendship(targetUserId: number): void
	{
		webSocketService.send('friend', 'checkFriendship', { targetUserId });
	}

	getCachedFriends(): Friend[]
	{
		return this.friends;
	}

	getCachedPendingRequests(): FriendRequest[]
	{
		return this.pendingRequests;
	}

	getCachedSentRequests(): FriendRequest[]
	{
		return this.sentRequests;
	}

	isFriend(userId: number): boolean
	{
		return this.friends.some(friend => friend.friendId === userId);
	}

	hasPendingRequestWith(userId: number): boolean
	{
		return this.pendingRequests.some(req => req.requesterId === userId) ||
				this.sentRequests.some(req => req.addresseeId === userId);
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
				console.error(`[FriendService] Error in listener for ${event}:`, err);
			}
		});
	}

	reset(): void
	{
		this.friends = [];
		this.pendingRequests = [];
		this.sentRequests = [];
	}
}

export const friendService = new FriendService();
export default friendService;
