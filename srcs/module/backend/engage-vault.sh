#!/bin/sh
set -eu

VAULT_TOKEN_FILE=${VAULT_TOKEN_FILE:-/vault/tokens/backend.token}
if [ ! -r "${VAULT_TOKEN_FILE}" ]; then
	echo "Vault token file ${VAULT_TOKEN_FILE} is missing or unreadable." >&2
	exit 1
fi

exec "$@"
