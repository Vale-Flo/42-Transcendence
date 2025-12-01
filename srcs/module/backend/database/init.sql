-- backend/database/init.sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;

-- USERS
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY,
	username TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (username = TRIM(username)),
	email TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (email = TRIM(email)),
	password_hash TEXT NOT NULL,
	twofa_enabled INTEGER NOT NULL DEFAULT 0 CHECK (twofa_enabled IN (0,1)),
	twofa_secret TEXT,
	twofa_recovery_codes TEXT,
	avatar_blob BLOB,
	avatar_mime TEXT NOT NULL DEFAULT 'image/svg+xml',
	avatar_remote_url TEXT,
	avatar_updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	last_login DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- MATCH HISTORIES
CREATE TABLE IF NOT EXISTS matches (
	id INTEGER PRIMARY KEY,
	player1_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
	player2_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
	player1_score INTEGER NOT NULL CHECK (player1_score >= 0),
	player2_score INTEGER NOT NULL CHECK (player2_score >= 0),
	winner_id INTEGER REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
	game_mode TEXT NOT NULL DEFAULT 'local' CHECK (game_mode IN ('local', 'remote', 'tournament')),
	duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
	played_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CHECK (player1_id <> player2_id),
	CHECK (winner_id IS NULL OR winner_id IN (player1_id, player2_id))
);

-- ENFORCE IMMUTABILITY FOR MATCHES
CREATE TRIGGER IF NOT EXISTS matches_immutable_delete
BEFORE DELETE ON matches
BEGIN
	SELECT RAISE(ABORT, 'match history cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS matches_immutable_update
BEFORE UPDATE ON matches
BEGIN
	SELECT RAISE(ABORT, 'match history cannot be modified');
END;

-- CHAT MESSAGES
CREATE TABLE IF NOT EXISTS messages (
	id INTEGER PRIMARY KEY,
	sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
	receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
	content TEXT NOT NULL,
	is_read BOOLEAN DEFAULT 0,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (sender_id) REFERENCES users(id),
	FOREIGN KEY (receiver_id) REFERENCES users(id)
);

CREATE TRIGGER IF NOT EXISTS messages_immutable_delete
BEFORE DELETE ON messages
BEGIN
	SELECT RAISE(ABORT, 'message history cannot be deleted');
END;

CREATE TRIGGER IF NOT EXISTS messages_immutable_update
BEFORE UPDATE ON messages
BEGIN
	SELECT RAISE(ABORT, 'message history cannot be modified');
END;

-- BLOCKED USERS
CREATE TABLE IF NOT EXISTS blocked_users (
	id INTEGER PRIMARY KEY,
	blocker_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
	blocked_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
	blocked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	UNIQUE(blocker_id, blocked_id),
	CHECK (blocker_id <> blocked_id)
);

-- GAME INVITATIONS
CREATE TABLE IF NOT EXISTS game_invitations (
	id INTEGER PRIMARY KEY,
	inviter_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
	invitee_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
	status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
	room_id TEXT,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	expires_at DATETIME NOT NULL,
	responded_at DATETIME,
	CHECK (inviter_id <> invitee_id),
	CHECK ((status = 'pending' AND responded_at IS NULL)
		OR (status IN ('accepted', 'declined', 'cancelled', 'expired') AND responded_at IS NOT NULL)),
	CHECK (status = 'accepted' OR room_id IS NULL)
);

-- OAuth2.0
CREATE TABLE IF NOT EXISTS oauth_accounts (
	id INTEGER PRIMARY KEY,
	user_id INTEGER NOT NULL UNIQUE,
	provider TEXT NOT NULL,
	provider_user_id TEXT NOT NULL,
	access_token TEXT,
	refresh_token TEXT,
	token_expires_at DATETIME,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	UNIQUE(provider, provider_user_id),
	FOREIGN KEY (user_id) REFERENCES users(id)
);

-- FRIENDSHIPS
CREATE TABLE IF NOT EXISTS friendships (
	id INTEGER PRIMARY KEY,
	requester_id INTEGER NOT NULL,
	addressee_id INTEGER NOT NULL,
	status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'declined')),
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
	FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
	FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
	UNIQUE(requester_id, addressee_id),
	CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_friend_pair ON friendships (
	CASE WHEN requester_id < addressee_id THEN requester_id ELSE addressee_id END,
	CASE WHEN requester_id < addressee_id THEN addressee_id ELSE requester_id END
);

CREATE TRIGGER IF NOT EXISTS trg_oauth_accounts_updated
AFTER UPDATE ON oauth_accounts
FOR EACH ROW BEGIN
  UPDATE oauth_accounts SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_friendships_updated
AFTER UPDATE ON friendships
FOR EACH ROW BEGIN
  UPDATE friendships SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;
-- INDEX (NOT REALLY NECESSARY)
CREATE INDEX IF NOT EXISTS idx_matches_p1 ON matches(player1_id, played_at);
CREATE INDEX IF NOT EXISTS idx_matches_p2 ON matches(player2_id, played_at);
CREATE INDEX IF NOT EXISTS idx_matches_winner ON matches(winner_id, played_at);
CREATE INDEX IF NOT EXISTS idx_messages_sender_created ON messages(sender_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_receiver_created ON messages(receiver_id, created_at);
CREATE INDEX IF NOT EXISTS idx_invites_invitee_pending
ON game_invitations(invitee_id, expires_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_invites_inviter_pending
ON game_invitations(inviter_id, created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_oauth_accounts_user ON oauth_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_blocked_users_blocker ON blocked_users(blocker_id);
CREATE INDEX IF NOT EXISTS idx_blocked_users_blocked ON blocked_users(blocked_id);
CREATE INDEX IF NOT EXISTS idx_blocked_users_pair ON blocked_users(blocker_id, blocked_id);
CREATE INDEX IF NOT EXISTS idx_game_invitations_inviter ON game_invitations(inviter_id);
CREATE INDEX IF NOT EXISTS idx_game_invitations_invitee ON game_invitations(invitee_id);
CREATE INDEX IF NOT EXISTS idx_game_invitations_status ON game_invitations(status);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_receiver ON messages(receiver_id);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS idx_friendships_requester ON friendships(requester_id);
CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships(addressee_id);
CREATE INDEX IF NOT EXISTS idx_friendships_status ON friendships(status);
