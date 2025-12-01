class WebSocketManager
{
	constructor()
	{
		this.clients = new Map(); // userId → { socket, user }
		console.log("WebSocketManager iniitalized");
	}

	addClient(userId, socket, user)
	{
		this.clients.set(userId, { socket, user });
		console.log(`User ${userId} (${user.username}) connected - Total: ${this.clients.size}`);

		this.sendToUser(userId, {
			type: 'connected',
			message: `Welcome ${user.username}!`,
			userId: userId
		});
	}

	removeClient(userId, socket = null)
	{
		const client = this.clients.get(userId);
		if (!client)
			return false;
		if (socket && client.socket !== socket)
			return false;
		this.clients.delete(userId);
		console.log(`User ${userId} (${client.user.username}) disconnected - Remaining: ${this.clients.size}`);
		return true;
	}

	sendToUser(userId, message) {
		const client = this.clients.get(userId);
		if (client && client.socket.readyState === 1) { // 1 = OPEN
			client.socket.send(JSON.stringify(message));
		}
	}

	getClient(userId)
	{
		return this.clients.get(userId);
	}

	getConnectedUsers()
	{
		return Array.from(this.clients.entries()).map(([userId, { user }]) => ({
			userId,
			username: user.username,
			email: user.email,
			avatarUrl: user.avatarUrl ?? ''
		}));
	}

	broadcast(message)
	{
		this.clients.forEach((client, userId) => {this.sendToUser(userId, message);});
	}

	broadcastToUsers(userIds, message)
	{
		userIds.forEach(userId => {
			this.sendToUser(userId, message);
		});
	}

	isConnected(userId)
	{
		return this.clients.has(userId);
	}
}

module.exports = new WebSocketManager();
