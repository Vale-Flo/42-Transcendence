# 🏓 ft_transcendence

**Transcendence** est le projet final du tronc commun de l'école 42. Il s'agit d'une application web full-stack permettant de jouer à Pong en ligne, avec un système de chat, de gestion d'utilisateurs, et d'authentification sécurisée.

![42 Project](https://img.shields.io/badge/42-Project-00babc?style=flat-square&logo=42)
![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=node.js&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-009639?style=flat-square&logo=nginx&logoColor=white)

---

## 📋 Table des matières

- [🎯 Caractéristiques](#-caractéristiques)
- [🏗️ Architecture](#️-architecture)
- [🔒 Sécurité](#-sécurité)
- [🚀 Installation](#-installation)
- [📦 Structure du projet](#-structure-du-projet)
- [🎮 Fonctionnalités](#-fonctionnalités)
- [🛠️ Technologies utilisées](#️-technologies-utilisées)
- [📝 API Routes](#-api-routes)

---

## 🎯 Caractéristiques

### Jeu Pong
- 🎮 **Mode Local** : Jouer contre un autre joueur sur le même navigateur
- 🌐 **Mode En Ligne** : Affronter d'autres joueurs via WebSocket en temps réel
- 🏆 **Système de Tournoi** : Organiser et participer à des tournois
- 📊 **Statistiques** : Suivi détaillé des performances (victoires, défaites, historique des matchs)

### Gestion d'Utilisateurs
- 👤 **Système d'Inscription/Connexion** : Avec hachage bcrypt des mots de passe
- 🔐 **Authentification 2FA** : Utilisant TOTP (Time-based One-Time Password) avec QR codes
- 🌍 **OAuth 2.0** : Connexion via 42Paris, Microsoft, GitHub et Google
- 🖼️ **Avatars personnalisés** : Upload et stockage d'avatars (max 2MB)
- 🌐 **Internationalisation** : Support multilingue (FR, EN, etc.)

### Chat & Social
- 💬 **Chat en temps réel** : Messagerie instantanée via WebSocket
- 👥 **Système d'amis** : Envoyer/accepter/refuser des demandes d'amitié
- 🚫 **Blocage d'utilisateurs** : Gestion des utilisateurs bloqués
- 🎮 **Invitations de jeu** : Défier des amis directement depuis le chat

### Sécurité & Performance
- 🛡️ **WAF (Web Application Firewall)** : Protection ModSecurity avec règles OWASP CRS
- 🔐 **HashiCorp Vault** : Gestion sécurisée des secrets et chiffrement Transit
- 🔒 **HTTPS/TLS 1.3** : Certificats auto-signés avec support HTTP/2
- ⚡ **Rate Limiting** : Protection contre les abus (10 req/s sur `/api/`)
- 🔑 **JWT Tokens** : Authentification stateless sécurisée

---

## 🏗️ Architecture

Le projet utilise une architecture **containerisée** avec Docker Compose :

```
┌─────────────────────────────────────────────────────────┐
│                    WAF (NGINX + ModSecurity)            │
│              https://localhost:8443 (entrée unique)     │
└───────────────────┬─────────────────────────────────────┘
                    │
        ┌───────────┴───────────┐
        │                       │
┌───────▼────────┐     ┌────────▼──────┐
│   Frontend     │     │   Backend     │
│  (Nginx + TS)  │     │  (Fastify +   │
│   Port: 80     │     │   WebSocket)  │
└────────────────┘     │   Port: 3000  │
                       └────────┬──────┘
                                │
                       ┌────────▼──────┐
                       │  Vault        │
                       │  (Secrets)    │
                       │  Port: 8200   │
                       └───────────────┘
```

### Services Docker

| Service | Description | Port | Image |
|---------|-------------|------|-------|
| **waf** | Reverse proxy NGINX avec ModSecurity WAF | 8443 (externe) | `waf:42` |
| **frontend** | Application SPA TypeScript servie par NGINX | 80 (interne) | `frontend:42` |
| **backend** | API REST + WebSocket avec Fastify | 3000 (interne) | `backend:42` |
| **vault** | HashiCorp Vault pour la gestion des secrets | 8200 (interne) | `vault:42` |
| **vault-init** | Initialisation et unsealing automatique de Vault | - | `vault-init:42` |

---

## 🔒 Sécurité

### 1. Gestion des Secrets avec HashiCorp Vault

**Vault** stocke et chiffre tous les secrets sensibles :

- **Secrets stockés** :
  - `JWT_SECRET` : Signature des tokens d'authentification
  - `TOTP_ENCRYPTION_KEY` : Chiffrement des secrets 2FA
  - `DB_PASSWORD` : Mot de passe base de données
  - OAuth Client IDs/Secrets (42Paris, Microsoft, GitHub, Google)

- **Fonctionnalités** :
  - ✅ Chiffrement Transit pour les données sensibles (`*_CIPHERTEXT`)
  - ✅ Token backend dédié avec politique d'accès restreinte
  - ✅ Unsealing automatique au démarrage
  - ✅ Stockage fichier persistant (`/vault/data`)

**Exemple d'utilisation** :
```javascript
// Le backend charge les secrets depuis Vault au démarrage
const secret = await loadBackendSecrets();
// Secret déchiffré automatiquement via Transit
const jwtSecret = secret.jwtSecret;
```

### 2. Authentification à Deux Facteurs (2FA)

Implémentation **TOTP RFC 6238** avec :

- **Génération de QR code** pour configuration dans Google Authenticator / Authy
- **Chiffrement AES-256-GCM** des secrets TOTP (avec dérivation de clé Argon2)
- **Codes de récupération** (8 codes hachés avec Argon2id)
- **Fenêtre de validation** : ±1 intervalle (30s par défaut)

**Flux d'activation** :
1. L'utilisateur active 2FA → génération d'un secret unique
2. QR code affiché → scan avec app authenticator
3. Vérification du premier code → activation confirmée
4. Codes de récupération générés et affichés (à sauvegarder)

### 3. Web Application Firewall (WAF)

**ModSecurity 3** avec règles **OWASP Core Rule Set (CRS)** :

- ✅ Protection contre XSS, SQL Injection, Path Traversal
- ✅ Détection d'anomalies et patterns malveillants
- ✅ Désactivé sur les assets statiques et OAuth pour performance
- ✅ Headers de sécurité (CSP, X-Frame-Options, etc.)

**Configuration** :
```nginx
# Activation conditionnelle par variable d'environnement
modsecurity on;
modsecurity_rules_file /etc/modsecurity.d/main.conf;
```

### 4. OAuth 2.0 Multi-Providers

Support de **4 providers OAuth** :

| Provider | Flux | Scope demandé |
|----------|------|---------------|
| **42Paris** | Authorization Code | `public` |
| **Microsoft** | Authorization Code + PKCE | `openid email profile` |
| **GitHub** | Authorization Code | `user:email` |
| **Google** | Authorization Code + PKCE | `openid email profile` |

**Mesures de sécurité** :
- ✅ Validation du paramètre `state` (anti-CSRF)
- ✅ PKCE (Proof Key for Code Exchange) pour Microsoft/Google
- ✅ Vérification des signatures JWT (OpenID Connect)
- ✅ Pas de stockage des tokens OAuth côté client

### 5. Autres Mesures de Sécurité

- 🔐 **Hachage Bcrypt** : Mots de passe hachés avec salt (cost factor: 10)
- 🔑 **JWT Tokens** : Signature HMAC-SHA256, expiration configurable
- 🚫 **CORS configuré** : Restriction des origines autorisées
- 🛡️ **Headers de sécurité** :
  - `Content-Security-Policy` : Restriction des sources de contenu
  - `X-Frame-Options: SAMEORIGIN` : Protection contre clickjacking
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
- 📊 **Rate Limiting** : 10 req/s sur `/api/` (burst: 20)
- ✅ **Validation des entrées** : Sanitisation côté backend
- 🔒 **HTTPS uniquement** : TLS 1.2/1.3 avec ciphers sécurisés

---

## 🚀 Installation

### Prérequis

- **Docker** >= 20.10
- **Docker Compose** >= 2.0
- **Make** (optionnel, pour les raccourcis)

### Configuration

1. **Cloner le dépôt** :
```bash
git clone <repository_url>
cd trans
```

2. **Créer le fichier `.env`** dans `srcs/` :
```bash
# srcs/.env

# Server Configuration
HC_INTERVAL=5s
HC_RETRY=3

# TLS Configuration
TLS_COMMON_NAME=localhost
TLS_ALT_NAMES=DNS:localhost,IP:127.0.0.1

# Vault Configuration (optionnel, valeurs par défaut)
VAULT_ADDR=http://vault:8200
VAULT_SECRET_PATH=secret/data/backend
VAULT_TOKEN_PATH=/vault/tokens/backend.token
```

3. **Configurer les secrets dans Vault** :

Les secrets doivent être ajoutés manuellement dans Vault lors de la première initialisation. Voici un exemple de secrets requis :

```bash
# Après le démarrage de Vault, unsealer et configurer :
vault kv put secret/backend \
  JWT_SECRET="votre-secret-jwt-super-long-et-aleatoire" \
  TOTP_ENCRYPTION_KEY="votre-cle-chiffrement-totp-32-chars-min" \
  DB_PASSWORD="password" \
  OAUTH_42PARIS_CLIENT_ID="your-42-client-id" \
  OAUTH_42PARIS_CLIENT_SECRET="your-42-client-secret" \
  OAUTH_42PARIS_REDIRECT_URI="https://localhost:8443/oauth/callback" \
  # ... autres secrets OAuth
```

### Lancement

```bash
# Build les images
make build

# Démarrer tous les services
make up

# Voir les logs en temps réel
make logs

# Arrêter les services
make down

# Nettoyage complet (images + volumes)
make fclean

# Rebuild complet
make re
```

L'application sera accessible sur : **https://localhost:8443**

⚠️ **Note** : Le certificat TLS est auto-signé, votre navigateur affichera un avertissement de sécurité (cliquez sur "Avancé" → "Accepter le risque").

---

## 📦 Structure du projet

```
trans/
├── Makefile                          # Commandes Docker Compose
├── README.md                         # Ce fichier
└── srcs/
    ├── .env                          # Variables d'environnement (à créer)
    ├── docker-compose.yml            # Orchestration des services
    ├── package.json                  # Dépendances et scripts de build
    ├── tsconfig.*.json               # Configurations TypeScript
    │
    ├── module/
    │   ├── backend/                  # 🔧 API Backend (Node.js + Fastify)
    │   │   ├── server.js             # Point d'entrée du serveur
    │   │   ├── database/
    │   │   │   ├── connection.js     # SQLite3 (better-sqlite3)
    │   │   │   └── init.sql          # Schéma de base de données
    │   │   ├── game/
    │   │   │   └── Game.js           # Logique du jeu Pong
    │   │   ├── middleware/
    │   │   │   ├── auth.js           # Middleware JWT
    │   │   │   └── wsAuth.js         # Auth WebSocket
    │   │   ├── models/               # Modèles de données
    │   │   ├── routes/
    │   │   │   ├── api.js            # Routes REST (users, matches, stats)
    │   │   │   └── auth.js           # Routes auth (login, register, 2FA, OAuth)
    │   │   ├── security/
    │   │   │   ├── vault.js          # Client Vault (KV + Transit)
    │   │   │   ├── OAuth.js          # Implémentation OAuth 2.0
    │   │   │   └── twoFactorAuthentication.js  # TOTP + chiffrement
    │   │   ├── services/             # Services métier
    │   │   └── websocket/
    │   │       ├── WebSocketManager.js  # Gestion des connexions WS
    │   │       └── handlers/         # Handlers WS (chat, game, friends, etc.)
    │   │
    │   ├── frontend/                 # 🎨 Application Frontend (TypeScript SPA)
    │   │   ├── index.html            # Page HTML principale
    │   │   ├── app.ts                # Point d'entrée de l'app
    │   │   ├── router.ts             # Client-side routing
    │   │   ├── style.css             # Styles (Tailwind CSS)
    │   │   ├── components/           # Pages/Components (About, Game, Chat, etc.)
    │   │   ├── game/
    │   │   │   ├── GameRenderer.ts   # Canvas renderer pour Pong
    │   │   │   ├── LocalGame.ts      # Logique du jeu local
    │   │   │   └── OnlineGameHandlers.ts  # Gestion du jeu en ligne
    │   │   ├── services/
    │   │   │   ├── WebSocketService.ts   # Client WebSocket
    │   │   │   ├── i18n.ts           # Internationalisation
    │   │   │   └── *.ts              # Autres services (Chat, Friends, etc.)
    │   │   └── public/
    │   │       └── assets/           # Images et assets statiques
    │   │
    │   ├── vault/                    # 🔐 HashiCorp Vault
    │   │   ├── config.hcl            # Configuration Vault
    │   │   ├── init.sh               # Script d'initialisation/unsealing
    │   │   ├── Dockerfile.vault      # Image Vault
    │   │   └── Dockerfile.vault-init # Image d'initialisation
    │   │
    │   └── waf/                      # 🛡️ WAF (Nginx + ModSecurity)
    │       ├── nginx.conf            # Config NGINX principale
    │       ├── conf.d/
    │       │   └── waf.conf          # Reverse proxy + règles WAF
    │       └── modsecurity.d/
    │           ├── modsecurity.conf  # Config ModSecurity
    │           └── custom-rules.conf # Règles personnalisées
    │
    └── scripts/
        └── check-waf.sh              # Script de test du WAF
```

---

## 🎮 Fonctionnalités

### 🏓 Jeu Pong

#### Mode Local
- Deux joueurs sur le même navigateur
- Contrôles : **W/S** (joueur 1) et **↑/↓** (joueur 2)
- Score jusqu'à 5 points
- Physique de balle réaliste avec rebonds angulaires

#### Mode En Ligne
1. **Inviter un joueur** : Via le chat ou la liste d'amis
2. **Accepter l'invitation** : Popup de notification
3. **Redirection automatique** : Vers la salle de jeu
4. **Synchronisation temps réel** : État du jeu via WebSocket
5. **Sauvegarde du match** : Historique dans la base de données

**WebSocket Events** :
```javascript
// Client → Server
{ type: 'game:move', direction: 'up' | 'down' }
{ type: 'game:start' }

// Server → Client
{ type: 'game:state', data: { ball, pad1, pad2, score1, score2 } }
{ type: 'game:end', winner: 'Player 1' | 'Player 2' }
```

### 💬 Chat

- **Conversations privées** : Un-à-un avec historique persistant
- **Notifications en temps réel** : Badge de messages non lus
- **Liste d'utilisateurs** : Tous les utilisateurs avec statut en ligne
- **Filtrage** : Par nom d'utilisateur
- **Blocage** : Les utilisateurs bloqués n'apparaissent plus dans le chat

### 👥 Système d'Amis

- **Envoyer une demande** : Depuis le profil utilisateur
- **Accepter/Refuser** : Liste des demandes en attente
- **Liste d'amis** : Voir tous ses amis avec statut en ligne
- **Invitations de jeu** : Défier directement un ami

### 📊 Statistiques

- **Dashboard personnel** :
  - Total de matchs joués
  - Nombre de victoires/défaites
  - Ratio de victoire (%)
  - Graphiques (Chart.js) : évolution dans le temps

- **Historique des matchs** :
  - Liste complète avec adversaire, score, date
  - Filtres : victoires, défaites, tous
  - Détails de chaque match (durée, mode de jeu)

---

## 🛠️ Technologies utilisées

### Backend
- **Node.js 20** : Runtime JavaScript
- **Fastify** : Framework web ultra-rapide (alternative à Express)
- **@fastify/websocket** : Support WebSocket natif
- **better-sqlite3** : Base de données SQLite3 synchrone
- **jsonwebtoken** : Génération et validation de JWT
- **bcrypt** : Hachage des mots de passe
- **otplib** : Génération TOTP pour 2FA
- **qrcode** : Génération de QR codes
- **node-vault** : Client HashiCorp Vault
- **argon2** : Dérivation de clés et hachage sécurisé

### Frontend
- **TypeScript** : Superset typé de JavaScript
- **Vanilla TS** : Pas de framework (SPA custom)
- **Tailwind CSS 4** : Framework CSS utility-first
- **Chart.js** : Bibliothèque de graphiques
- **WebSocket API** : Communication temps réel

### Infrastructure
- **Docker & Docker Compose** : Containerisation
- **Nginx** : Reverse proxy et serveur web
- **ModSecurity 3** : WAF (Web Application Firewall)
- **HashiCorp Vault** : Gestion des secrets
- **OpenSSL** : Génération de certificats TLS

### Base de données
- **SQLite3** : Base de données relationnelle embarquée
- **Triggers SQL** : Protection de l'intégrité (matches/messages immutables)
- **PRAGMA foreign_keys** : Contraintes d'intégrité référentielle
- **WAL mode** : Write-Ahead Logging pour meilleures performances

---

## 📝 API Routes

### 🔐 Authentification (`/api/auth`)

| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| POST | `/register` | Inscription (username, email, password) | ❌ |
| POST | `/login` | Connexion (email, password, totpCode?) | ❌ |
| GET | `/profile` | Récupérer le profil utilisateur | ✅ |
| PUT | `/profile` | Modifier le profil | ✅ |
| PUT | `/profile/avatar` | Upload avatar (multipart/form-data) | ✅ |
| GET | `/oauth/:provider` | Redirection OAuth (42paris, microsoft, github, google) | ❌ |
| POST | `/oauth/callback` | Callback OAuth 2.0 | ❌ |
| **2FA** | | | |
| POST | `/2fa/setup` | Générer secret + QR code | ✅ |
| POST | `/2fa/verify-setup` | Activer 2FA avec premier code | ✅ |
| POST | `/2fa/disable` | Désactiver 2FA | ✅ |

### 👤 Utilisateurs (`/api`)

| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/users` | Liste tous les utilisateurs | ✅ |
| GET | `/users/:username` | Profil public d'un utilisateur | ✅ |
| GET | `/avatar/:userId` | Récupérer l'avatar (BLOB ou redirect) | ❌ |

### 🏆 Matchs & Stats (`/api`)

| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/stats` | Statistiques du joueur connecté | ✅ |
| GET | `/matches` | Historique des matchs (avec filtres) | ✅ |
| GET | `/matches/:id` | Détails d'un match spécifique | ✅ |
| GET | `/stats/:username` | Stats publiques d'un autre joueur | ✅ |

### 👥 Amis (`/api/friends`)

| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/` | Liste des amis | ✅ |
| GET | `/requests` | Demandes en attente | ✅ |
| POST | `/request` | Envoyer une demande | ✅ |
| PUT | `/requests/:id` | Accepter/refuser une demande | ✅ |

### 🚫 Blocage (`/api/blocked`)

| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/` | Liste des utilisateurs bloqués | ✅ |
| POST | `/block` | Bloquer un utilisateur | ✅ |
| DELETE | `/unblock/:userId` | Débloquer un utilisateur | ✅ |

### 🎮 Invitations de Jeu (`/api/game-invitations`)

| Méthode | Endpoint | Description | Auth |
|---------|----------|-------------|------|
| GET | `/` | Invitations reçues (pending) | ✅ |
| POST | `/send` | Envoyer une invitation | ✅ |
| PUT | `/:id/respond` | Accepter/refuser une invitation | ✅ |
| DELETE | `/:id` | Annuler une invitation | ✅ |

### 🔌 WebSocket (`/ws`)

**Connexion** : `wss://localhost:8443/ws?token=<JWT_TOKEN>`

**Events** :

| Type | Direction | Payload | Description |
|------|-----------|---------|-------------|
| `connected` | S→C | `{ userId, message }` | Connexion établie |
| `authError` | S→C | `{ error }` | Token invalide |
| `sessionConflict` | S→C | - | Session dupliquée détectée |
| `chat:message` | C→S | `{ receiverId, content }` | Envoyer un message |
| `chat:newMessage` | S→C | `{ message }` | Nouveau message reçu |
| `game:invite` | C→S | `{ inviteeId }` | Inviter à jouer |
| `game:inviteReceived` | S→C | `{ invitation }` | Invitation reçue |
| `game:respondInvite` | C→S | `{ inviteId, accept }` | Répondre à une invitation |
| `game:join` | C→S | `{ roomId }` | Rejoindre une salle |
| `game:move` | C→S | `{ direction }` | Mouvement du paddle |
| `game:state` | S→C | `{ ball, pad1, pad2, score }` | État du jeu (60 FPS) |
| `game:end` | S→C | `{ winner, matchId }` | Fin de partie |
| `friend:request` | C→S | `{ addresseeId }` | Demande d'ami |
| `friend:requestReceived` | S→C | `{ request }` | Demande reçue |
| `block:user` | C→S | `{ blockedId }` | Bloquer un utilisateur |

---
