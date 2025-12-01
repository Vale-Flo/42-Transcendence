//creer la connexion a la base de donnees

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, 'database.db');

const db = new Database(DB_PATH, {
	verbose: console.log //affiche chaque requete SQL execute
});

db.pragma('foreign_keys = ON');

function columnExists(tableName, columnName)
{
	const stmt = db.prepare(`PRAGMA table_info('${tableName}')`);
	const columns = stmt.all();
	return columns.some((column) => column.name === columnName);
}

function loadDefaultAvatarBuffer() {
	return fs.readFileSync(path.join(__dirname, '..', 'assets', 'default-avatar.svg'));
}

function initDatabase() {
	console.log('Initialisation de la base de données');

	// Lit le fichier d'initialisation
	const initSQL = fs.readFileSync(
		path.join(__dirname, 'init.sql'),
		'utf8' //fs.readFileSync(..., 'utf8') lit le fichier de façon synchrone et retourne son contenu en texte.
	);

	// Exex les commandes du fichiers
	db.exec(initSQL);

	console.log('Base de données initialisée');

	if (!columnExists('users', 'twofa_enabled')) {
		db.exec("ALTER TABLE users ADD COLUMN twofa_enabled INTEGER NOT NULL DEFAULT 0");
	}

	if (!columnExists('users', 'twofa_secret')) {
		db.exec("ALTER TABLE users ADD COLUMN twofa_secret TEXT");
	}

	if (!columnExists('users', 'twofa_recovery_codes')) {
		db.exec("ALTER TABLE users ADD COLUMN twofa_recovery_codes TEXT");
	}

	if (!columnExists('users', 'avatar_mime')) {
		db.exec("ALTER TABLE users ADD COLUMN avatar_mime TEXT");
		db.exec("UPDATE users SET avatar_mime = 'image/svg+xml' WHERE avatar_mime IS NULL");
	}

	if (!columnExists('users', 'avatar_blob')) {
		db.exec("ALTER TABLE users ADD COLUMN avatar_blob BLOB");
		const defaultAvatar = loadDefaultAvatarBuffer();
		const stmt = db.prepare("UPDATE users SET avatar_blob = ? WHERE avatar_blob IS NULL");
		stmt.run(defaultAvatar);
	}

	if (!columnExists('users', 'avatar_updated_at')) {
		db.exec("ALTER TABLE users ADD COLUMN avatar_updated_at DATETIME");
		db.exec("UPDATE users SET avatar_updated_at = CURRENT_TIMESTAMP WHERE avatar_updated_at IS NULL");
	}

	if (!columnExists('users', 'avatar_remote_url')) {
		db.exec("ALTER TABLE users ADD COLUMN avatar_remote_url TEXT");
	}

	if (!columnExists('matches', 'game_mode')) {
		db.exec("ALTER TABLE matches ADD COLUMN game_mode TEXT NOT NULL DEFAULT 'local'");
		db.exec("UPDATE matches SET game_mode = 'local' WHERE game_mode IS NULL");
	}

	if (!columnExists('matches', 'duration_seconds')) {
		db.exec("ALTER TABLE matches ADD COLUMN duration_seconds INTEGER NOT NULL DEFAULT 0");
	}
}

try {
	if (!fs.existsSync(DB_PATH)) {
		console.log('Création de la base de données...');
	}
	initDatabase();
} catch (err) {
	console.error('Erreur initialisation DB:', err);
}

module.exports = db;
