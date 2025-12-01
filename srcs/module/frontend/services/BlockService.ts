import { WebSocketService } from './WebSocketService.js';

interface BlockedUserData
{
	blocker_id: number;
	blocked_id: number;
	blocked_at: string;
	username?: string;
}

export class BlockService
{
	private static instance: BlockService | null = null;
	private wsService: WebSocketService;
	private blockedUsers: Map<number, BlockedUserData> = new Map();
	private listeners: Map<string, Function[]> = new Map();
	private listenerSetup: boolean = false;

	private constructor(wsService: WebSocketService)
	{
		this.wsService = wsService;
	}

	public static getInstance(wsService: WebSocketService): BlockService
	{
		if (!BlockService.instance) {
			BlockService.instance = new BlockService(wsService);
		}
		return BlockService.instance;
	}

	public setupListeners(): void
	{
		if (this.listenerSetup) {
			return;
		}

		this.wsService.on('block', 'blockSuccess', (data: any) => this.handleBlockSuccess(data));
		this.wsService.on('block', 'unblockSuccess', (data: any) => this.handleUnblockSuccess(data));
		this.wsService.on('block', 'blockedUsersList', (data: any) => this.handleBlockedUsersList(data));
		this.wsService.on('block', 'blockStatus', (data: any) => this.handleBlockStatus(data));
		this.wsService.on('block', 'userBlocked', (data: any) => this.handleUserBlocked(data));
		this.wsService.on('block', 'userUnblocked', (data: any) => this.handleUserUnblocked(data));
		this.wsService.on('block', 'error', (data: any) => this.handleError(data));

		this.listenerSetup = true;
	}

	private handleBlockSuccess(data: any): void
	{
		// console.log('[BlockService] Utilisateur bloqué:', data.blockedUserId);

		this.blockedUsers.set(data.blockedUserId, {
			blocker_id: data.userId,
			blocked_id: data.blockedUserId,
			blocked_at: data.blocked_at,
			username: data.username
		});

		this.emit('blockSuccess', data);
	}

	private handleUnblockSuccess(data: any): void
	{
		// console.log('[BlockService] Utilisateur débloqué:', data.unblockedUserId);

		this.blockedUsers.delete(data.unblockedUserId);

		this.emit('unblockSuccess', data);
	}

	private handleBlockedUsersList(data: any): void
	{
		// console.log('[BlockService] Liste des utilisateurs bloqués reçue:', data.blockedUsers.length);

		this.blockedUsers.clear();
		data.blockedUsers.forEach((user: BlockedUserData) => {
			this.blockedUsers.set(user.blocked_id, user);
		});

		this.emit('blockedUsersListReceived', data.blockedUsers);
	}

	private handleBlockStatus(data: any): void
	{
		// console.log('[BlockService] Statut de blocage reçu:', data);
		this.emit('blockStatusReceived', data);
	}

	private handleUserBlocked(data: any): void
	{
		// console.log('[BlockService] Vous avez été bloqué par:', data.blockerId);
		this.emit('userBlockedYou', data);
	}

	private handleUserUnblocked(data: any): void
	{
		// console.log('[BlockService] Vous avez été débloqué par:', data.unblockerId);
		this.emit('userUnblockedYou', data);
	}

	private handleError(data: any): void
	{
		// console.error('[BlockService] Erreur:', data.message);
		this.emit('error', data);
	}

	public blockUser(userId: number): void
	{
		// console.log('[BlockService] Envoi de la demande de blocage pour user:', userId);
		this.wsService.send('block', 'blockUser', { blockedId: userId });
	}

	public unblockUser(userId: number): void
	{
		// console.log('[BlockService] Envoi de la demande de déblocage pour user:', userId);

		this.wsService.send('block', 'unblockUser', { unblockedId: userId });
	}

	public loadBlockedUsers(): void
	{
		// console.log('[BlockService] Chargement de la liste des utilisateurs bloqués');

		this.wsService.send('block', 'getBlockedUsers');
	}

	public checkBlockStatus(userId: number): void
	{
		// console.log('[BlockService] Vérification du statut de blocage pour user:', userId);

		this.wsService.send('block', 'checkBlocked', { targetUserId: userId });
	}

	public isUserBlocked(userId: number): boolean
	{
		return this.blockedUsers.has(userId);
	}

	public getBlockedUsers(): BlockedUserData[]
	{
		return Array.from(this.blockedUsers.values());
	}

	public cleanup(): void
	{
		// console.log('[BlockService] Nettoyage des listeners');
		this.listeners.clear();
		this.listenerSetup = false;
	}

	public on(event: string, callback: Function): void
	{
		if (!this.listeners.has(event))
			this.listeners.set(event, []);
		this.listeners.get(event)!.push(callback);
	}

	public off(event: string, callback: Function): void
	{
		if (!this.listeners.has(event))
			return;

		const callbacks = this.listeners.get(event)!;
		const index = callbacks.indexOf(callback);

		if (index > -1)
			callbacks.splice(index, 1);
	}

	private emit(event: string, data: any): void
	{
		if (!this.listeners.has(event))
			return;
		this.listeners.get(event)!.forEach(callback => callback(data));
	}
}
