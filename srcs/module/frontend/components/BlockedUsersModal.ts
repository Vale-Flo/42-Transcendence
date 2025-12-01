import { BlockService } from '../services/BlockService.js';
import { t } from '../services/i18n.js';

interface BlockedUserData
{
	blocker_id: number;
	blocked_id: number;
	blocked_at: string;
	username?: string;
}

function escapeHtml(value: string | null | undefined): string
{
	if (!value)
		return "";
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export class BlockedUsersModal
{
	private blockService: BlockService;
	private modalElement: HTMLElement | null = null;
	private blockedUsers: BlockedUserData[] = [];
	private isOpen: boolean = false;

	constructor(blockService: BlockService)
	{
		this.blockService = blockService;
		this.setupEventListeners();
	}

	private setupEventListeners(): void
	{
		this.blockService.on('blockedUsersListReceived', (users: BlockedUserData[]) => {
			// console.log('[BlockedUsersModal] Liste des utilisateurs bloqués reçue:', users.length);
			this.blockedUsers = users;

			if (this.isOpen)
				this.renderBlockedUsersList();
		});

		this.blockService.on('unblockSuccess', (data: any) => {
			// console.log('[BlockedUsersModal] Utilisateur débloqué:', data.unblockedUserId);
			this.blockedUsers = this.blockedUsers.filter(u => u.blocked_id !== data.unblockedUserId);
			if (this.isOpen) {
				this.renderBlockedUsersList();
			}
		});

		this.blockService.on('error', (data: any) => {
			// console.error('[BlockedUsersModal] Erreur:', data.message);
			alert(`Error: ${data.message}`);
		});
	}

	public open(): void
	{
		if (this.isOpen) return;

		// console.log('[BlockedUsersModal] Ouverture de la modal');
		this.isOpen = true;

		this.blockService.loadBlockedUsers();

		this.createModal();
		document.body.appendChild(this.modalElement!);
	}

	public close(): void
	{
		if (!this.isOpen) return;

		this.isOpen = false;

		if (this.modalElement && this.modalElement.parentElement) {
			this.modalElement.parentElement.removeChild(this.modalElement);
		}
		this.modalElement = null;
	}

	private createModal(): void
	{
		const modal = document.createElement('div');
		modal.className = 'blocked-users-modal-overlay';

		modal.innerHTML = `
			<div class="blocked-users-modal">
				<div class="blocked-users-modal-header">
					<h2>${t('blockedUsers.title')}</h2>
					<button class="blocked-users-modal-close" aria-label="Close">&times;</button>
				</div>
				<div class="blocked-users-modal-body">
					<div class="blocked-users-list">
						<!-- La liste sera rendue ici -->
					</div>
				</div>
			</div>
		`;

		this.modalElement = modal;

		// evenement de fermeture
		const closeBtn = modal.querySelector('.blocked-users-modal-close');
		closeBtn?.addEventListener('click', () => this.close());

		// Fermer si clic en dehors de la modal
		modal.addEventListener('click', (e) => {
			if (e.target === modal) {
				this.close();
			}
		});

		this.renderBlockedUsersList();
	}

	private renderBlockedUsersList(): void
	{
		if (!this.modalElement) return;

		const listContainer = this.modalElement.querySelector('.blocked-users-list');
		if (!listContainer) return;

		if (this.blockedUsers.length === 0)
		{
			listContainer.innerHTML = `
				<div class="blocked-users-empty">
					<p>${t('blockedUsers.noBlockedUsers')}</p>
				</div>
			`;
			return;
		}

		listContainer.innerHTML = this.blockedUsers.map(user => {
			const displayName = escapeHtml(user.username ?? `User #${user.blocked_id}`);
			return `
				<div class="blocked-user-item" data-user-id="${user.blocked_id}">
					<div class="blocked-user-info">
						<span class="blocked-user-name">${displayName}</span>
					</div>
					<button type="button" class="blocked-user-unblock-btn" data-user-id="${user.blocked_id}">
						${t('blockedUsers.unblock')}
					</button>
				</div>
			`;
		}).join('');

		listContainer.querySelectorAll('.blocked-user-unblock-btn').forEach(btn => {
			btn.addEventListener('click', (e) => {
				e.preventDefault();
				e.stopPropagation();
				const target = e.currentTarget as HTMLElement;
				const userId = parseInt(target.getAttribute('data-user-id') || '0', 10);
				if (userId) {
					this.handleUnblock(userId);
				}
			});
		});
	}


	private handleUnblock(userId: number): void
	{
		const confirmed = confirm(t('blockedUsers.confirmUnblock'));
		if (confirmed)
			this.blockService.unblockUser(userId);
	}

	public destroy(): void
	{
		this.close();
		this.blockedUsers = [];
	}
}
