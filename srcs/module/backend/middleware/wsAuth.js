const jwt = require('jsonwebtoken');
const { getConfig } = require('../config/config');
const User = require('../models/User');
const { resolveAvatarUrlForResponse } = require('../services/avatarService');

function verifyWebSocketToken(url, host)
{
	try {
		const parsedUrl = new URL(url, `ws://${host}`);
		const token = parsedUrl.searchParams.get('token');

		if (!token)
		{
			return {
				success: false,
				error: 'Token manquant - Connexion refusée'
			};
		}

		const decoded = jwt.verify(token, getConfig().jwt.secret);

		if (decoded.mfaPending) {
			return {
				success: false,
				error: 'Validation du second facteur requise'
			};
		}

		const storedUser = User.findById(decoded.userId);
		const avatarUrl = storedUser ? resolveAvatarUrlForResponse(storedUser) : '';

		return {
			success: true,
			userId: decoded.userId,
			user: {
				userId: decoded.userId,
				username: decoded.username,
				email: decoded.email,
				avatarUrl
			}
		};

    } catch (err) {
        console.warn('Erreur vérification token:', err?.message || err);
        return {
            success: false,
            error: 'Token invalide ou expiré'
        };
    }
}

module.exports = {verifyWebSocketToken};
