async function handleHealthCheck(request, reply) {
	return {
		status: 'ok',
		message: 'Backend Transcendence',
		version: '1.0.0',
		timestamp: new Date().toISOString()
	};
}

async function apiRoutes(fastify, options)
{
	fastify.get('/', handleHealthCheck);

}

module.exports = apiRoutes;

// Pour tcheck si le backend repond
