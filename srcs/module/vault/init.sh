#!/bin/sh
set -eu

# Basic paths/files shared with the backend container.
TOKENS_DIR=${TOKENS_DIR:-/vault/tokens}
UNSEAL_KEY_FILE="${TOKENS_DIR}/unseal.key"
ROOT_TOKEN_FILE="${TOKENS_DIR}/root.token"
BACKEND_TOKEN_FILE="${TOKENS_DIR}/backend.token"
INIT_JSON_FILE="${TOKENS_DIR}/init.json"

# Derive KV settings from VAULT_SECRET_PATH (expects v2 style: <mount>/data/<name>).
VAULT_SECRET_PATH=${VAULT_SECRET_PATH:-secret/data/backend}
case "$VAULT_SECRET_PATH" in
  */data/*)
    KV_MOUNT=${VAULT_SECRET_PATH%%/data/*}
    KV_SECRET=${VAULT_SECRET_PATH#*/data/}
    KV_ENGINE_TYPE="kv-v2"
    KV_POLICY_PATH="${KV_MOUNT}/data/${KV_SECRET}"
    ;;
  *)
    # Fallback to KV v1 syntax (<mount>/<name>)
    KV_MOUNT=${VAULT_SECRET_PATH%%/*}
    KV_SECRET=${VAULT_SECRET_PATH#*/} # portion after first slash
    KV_ENGINE_TYPE="kv"
    KV_POLICY_PATH="${KV_MOUNT}/${KV_SECRET}"
    ;;
esac
if [ -z "${KV_MOUNT}" ] || [ -z "${KV_SECRET}" ]; then
  echo "[vault-init] Invalid VAULT_SECRET_PATH: '${VAULT_SECRET_PATH}'" >&2
  exit 1
fi
KV_PUT_PATH="${KV_MOUNT}/${KV_SECRET}"
POLICY_NAME=${VAULT_POLICY_NAME:-transcendence-backend}

random_hex() {
  bytes=$1
  head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
}

read_kv_field() {
  field=$1
  vault kv get -field="$field" "$KV_PUT_PATH" 2>/dev/null || true
}

ensure_secret_value() {
  var_name=$1
  random_bytes=$2
  eval "var_value=\${$var_name:-}"
  if [ -n "${var_value:-}" ]; then
    printf '%s' "$var_value"
    return
  fi
  existing=$(read_kv_field "$var_name")
  if [ -n "$existing" ]; then
    printf '%s' "$existing"
    return
  fi
  echo "[vault-init] ${var_name} not provided; generating random value."
  random_hex "$random_bytes"
}

# Where Vault is reachable from this container
export VAULT_ADDR="${VAULT_ADDR:-http://vault:8200}"

echo "[vault-init] Waiting for Vault API at ${VAULT_ADDR}..."
until curl -s "${VAULT_ADDR}/v1/sys/health" >/dev/null 2>&1; do
  sleep 1
done

echo "[vault-init] Checking Vault status..."
STATUS_JSON=$(vault status -format=json || true)
if [ -z "$STATUS_JSON" ]; then
  echo "[vault-init] Unable to retrieve Vault status." >&2
  exit 1
fi
INITIALIZED=$(echo "$STATUS_JSON" | jq -r '.initialized // empty')
SEALED=$(echo "$STATUS_JSON" | jq -r '.sealed // empty')

if [ "$INITIALIZED" = "true" ]; then
  echo "[vault-init] Vault already initialized."
  if [ -r "$UNSEAL_KEY_FILE" ]; then
    UNSEAL_KEY=$(cat "$UNSEAL_KEY_FILE")
  elif [ -n "${VAULT_UNSEAL_KEY:-}" ]; then
    UNSEAL_KEY="$VAULT_UNSEAL_KEY"
    printf '%s\n' "$UNSEAL_KEY" > "$UNSEAL_KEY_FILE"
  else
    echo "[vault-init] Missing unseal key file (${UNSEAL_KEY_FILE})." >&2
    exit 1
  fi

  if [ -r "$ROOT_TOKEN_FILE" ]; then
    ROOT_TOKEN=$(cat "$ROOT_TOKEN_FILE")
  elif [ -n "${VAULT_ROOT_TOKEN:-}" ]; then
    ROOT_TOKEN="$VAULT_ROOT_TOKEN"
    printf '%s\n' "$ROOT_TOKEN" > "$ROOT_TOKEN_FILE"
  else
    echo "[vault-init] Missing root token file (${ROOT_TOKEN_FILE})." >&2
    exit 1
  fi
else
  echo "[vault-init] Vault not initialized. Initializing..."
  vault operator init -key-shares=1 -key-threshold=1 -format=json > "$INIT_JSON_FILE"
  UNSEAL_KEY=$(jq -r '.unseal_keys_b64[0]' "$INIT_JSON_FILE")
  ROOT_TOKEN=$(jq -r '.root_token' "$INIT_JSON_FILE")
  printf '%s\n' "$UNSEAL_KEY" > "$UNSEAL_KEY_FILE"
  printf '%s\n' "$ROOT_TOKEN" > "$ROOT_TOKEN_FILE"
fi

if [ "$SEALED" = "true" ]; then
  echo "[vault-init] Vault is sealed. Unsealing..."
  vault operator unseal "$UNSEAL_KEY"
else
  echo "[vault-init] Vault already unsealed."
fi

export VAULT_TOKEN="$ROOT_TOKEN"

echo "[vault-init] Ensuring KV engine '${KV_ENGINE_TYPE}' mounted at '${KV_MOUNT}/'..."
# Avoid triggering Vault server errors in logs by checking mount existence first
if ! vault secrets list -format=json | jq -e 'has("'"${KV_MOUNT}/"'")' >/dev/null 2>&1; then
  vault secrets enable -path="$KV_MOUNT" "$KV_ENGINE_TYPE" >/dev/null
else
  echo "[vault-init] KV engine already mounted at '${KV_MOUNT}/'"
fi

JWT_VALUE=$(ensure_secret_value JWT_SECRET 32)
DB_PASSWORD_VALUE=$(ensure_secret_value DB_PASSWORD 24)

echo "[vault-init] Writing backend secrets to '${KV_PUT_PATH}'..."
vault kv put "$KV_PUT_PATH" \
  JWT_SECRET="${JWT_VALUE}" \
  DB_PASSWORD="${DB_PASSWORD_VALUE}" \
  TOTP_ENCRYPTION_KEY="${TOTP_ENCRYPTION_KEY:-}" \
  OAUTH_42PARIS_CLIENT_ID="${OAUTH_42PARIS_CLIENT_ID:-}" \
  OAUTH_42PARIS_CLIENT_SECRET="${OAUTH_42PARIS_CLIENT_SECRET:-}" \
  OAUTH_42PARIS_REDIRECT_URI="${OAUTH_42PARIS_REDIRECT_URI:-}" \
  OAUTH_MICROSOFT_CLIENT_ID="${OAUTH_MICROSOFT_CLIENT_ID:-}" \
  OAUTH_MICROSOFT_CLIENT_SECRET="${OAUTH_MICROSOFT_CLIENT_SECRET:-}" \
  OAUTH_MICROSOFT_TENANT_ID="${OAUTH_MICROSOFT_TENANT_ID:-}" \
  OAUTH_MICROSOFT_REDIRECT_URI="${OAUTH_MICROSOFT_REDIRECT_URI:-}" \
  OAUTH_GITHUB_CLIENT_ID="${OAUTH_GITHUB_CLIENT_ID:-}" \
  OAUTH_GITHUB_CLIENT_SECRET="${OAUTH_GITHUB_CLIENT_SECRET:-}" \
  OAUTH_GITHUB_REDIRECT_URI="${OAUTH_GITHUB_REDIRECT_URI:-}" \
  OAUTH_GOOGLE_CLIENT_ID="${OAUTH_GOOGLE_CLIENT_ID:-}" \
  OAUTH_GOOGLE_CLIENT_SECRET="${OAUTH_GOOGLE_CLIENT_SECRET:-}" \
  OAUTH_GOOGLE_REDIRECT_URI="${OAUTH_GOOGLE_REDIRECT_URI:-}"

echo "[vault-init] Creating/refreshing backend read-only policy '${POLICY_NAME}'..."
vault policy write "$POLICY_NAME" - <<EOF
path "${KV_POLICY_PATH}" {
  capabilities = ["read"]
}
EOF

if [ ! -s "$BACKEND_TOKEN_FILE" ]; then
  echo "[vault-init] Creating backend token..."
  vault token create -policy="$POLICY_NAME" -format=json > "$BACKEND_TOKEN_FILE"
else
  echo "[vault-init] Backend token already exists. Skipping creation."
fi

echo "[vault-init] Done."
