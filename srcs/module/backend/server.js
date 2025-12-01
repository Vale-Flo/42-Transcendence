const fastify = require('fastify')({ logger: true });

// Imports
const { loadBackendSecrets } = require('./security/vault');
const { buildConfig } = require('./config/config');
const { verifyWebSocketToken } = require('./middleware/wsAuth');
const ConnectionHandler = require('./websocket/handlers/ConnectionHandler');
const GameHandler = require('./websocket/handlers/GameRoomHandler'); // not used here but kept for side-effects if needed
const GameInvitationHandler = require('./websocket/handlers/GameInvitationHandler');

let config; // will be set after loading secrets

function handleAuthenticatedWebSocket(socket, req) {
	const authResult = verifyWebSocketToken(req.url, req.headers.host);

	if (!authResult.success) {
		socket.send(
			JSON.stringify({
				type: 'error',
				message: authResult.error
			})
		);
		socket.close();
		return;
	}

	// Delegate to ConnectionHandler
	ConnectionHandler.handleConnection(
		socket,
		authResult.userId,
		authResult.user
	);
}

// WebSocket route registration
function registerWebSocketRoutes(instance) {
	instance.get('/ws', { websocket: true }, handleAuthenticatedWebSocket);
}

async function start() {
	try {
		// 1) Load secrets from Vault
		const secret = await loadBackendSecrets();
		config = buildConfig(secret);

		console.log('Successfully loaded secrets from Vault:', {
			jwtSecret: secret.jwtSecret.slice(0, 4) + '...',
			dbPassword: '*****',
			totpKey: secret.totpEncryptionKey.slice(0, 4) + '...'
		});

		// 2) Init invitation cleanup logic
		GameInvitationHandler.initCleanup();

		// 3) Register plugins
		fastify.register(require('@fastify/multipart'), {
			limits: {
				fileSize: 2 * 1024 * 1024,
				files: 1
			}
		});
		fastify.register(require('@fastify/websocket'));

		// 4) Register HTTP routes
		fastify.register(require('./routes/api'), { prefix: '/api' });
		fastify.register(require('./routes/auth'), { prefix: '/api/auth' });
		// e.g. GET /profile -> http://127.0.0.1:3000/api/auth/profile

		// 5) Register WebSocket endpoint
		fastify.register(async function (fastifyInstance) {
			registerWebSocketRoutes(fastifyInstance);
		});

		// 6) Start server
		await fastify.listen({
			port: config.server.port,
			host: config.server.host
		});

		console.log(
			`Backend launched on: http://${config.server.host}:${config.server.port}`
		);
		console.log(
			`Websocket available on: ws://${config.server.host}:${config.server.port}/ws`
		);
	} catch (err) {
		fastify.log.error(err);
		console.error(
			'Failed to start backend server with Vault secrets:',
			err
		);
		GameInvitationHandler.cleanup();
		try {
			await fastify.close();
		} catch {
			// ignore close errors on startup failure
		}
		process.exit(1);
	}
}

// Graceful shutdown
process.on('SIGTERM', () => {
	console.log('SIGTERM received, cleaning up...');
	GameInvitationHandler.cleanup();
	fastify
		.close()
		.catch((err) => fastify.log.error('Error during close:', err));
});

process.on('SIGINT', () => {
	console.log('SIGINT received, cleaning up...');
	GameInvitationHandler.cleanup();
	fastify
		.close()
		.catch((err) => fastify.log.error('Error during close:', err));
});

// Entry point
start();
