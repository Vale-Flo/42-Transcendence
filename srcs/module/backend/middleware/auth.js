const jwt = require('jsonwebtoken');
const { getConfig } = require('../config/config');

function generateToken(user, options = {})
{
	const payload = {
		userId: user.id,
		username: user.username,
		email: user.email
	};

	if (Array.isArray(options.mfa) && options.mfa.length > 0) {
		payload.amr = options.mfa;
	}

	const { jwt: jwtConfig } = getConfig();

	return jwt.sign(payload, jwtConfig.secret, {
		expiresIn: jwtConfig.expiresIn
	});
}

function generatePendingToken(user)
{
	const payload = {
		userId: user.id,
		username: user.username,
		email: user.email,
		mfaPending: true
	};

	const cfg = getConfig();
	return jwt.sign(payload, cfg.jwt.secret, {
		expiresIn: cfg.totp.pendingTokenExpiresIn
	});
}

async function verifyToken(request, reply)
{
	try {
		const authHeader = request.headers.authorization;

		if (!authHeader || !authHeader.startsWith('Bearer '))
		{
			return reply.code(401).send({ error: 'Token manquant' });
		}

		const token = authHeader.split(' ')[1];

		const decoded = jwt.verify(token, getConfig().jwt.secret);

		if (decoded.mfaPending) {
			return reply.code(401).send({ error: 'Validation du second facteur requise' });
		}

		// Ajoute les infos utilisateur à la requête
		request.user = decoded;

	} catch (error) {
		return reply.code(401).send({ error: 'Token invalide ou expiré' });
	}
}

function verifyPendingToken(token)
{
	const decoded = jwt.verify(token, getConfig().jwt.secret);

	if (!decoded.mfaPending)
		throw new Error('Token de validation invalide');

	return decoded;
}

module.exports = { generateToken, generatePendingToken, verifyToken, verifyPendingToken };
