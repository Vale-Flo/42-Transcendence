#!/usr/bin/env bash
set -euo pipefail

# Simple smoke-test to verify whether the ModSecurity WAF is blocking traffic.
# Sends a deliberately suspicious payload and inspects the HTTP status code.

BASE_URL="${BASE_URL:-https://127.0.0.1:8443}"
ENDPOINT="${ENDPOINT:-/api/ping}"
EXPECTATION="${1:-}"

usage() {
	cat <<'EOF'
Usage: check-waf.sh [expected-state]

expected-state:
  enabled   - expect the WAF to block the request (HTTP 403); exit non-zero if it does not.
  disabled  - expect the WAF to allow the request (2xx/3xx); exit non-zero if it does not.
  (omit)    - do not assert, just report observed behaviour.

Environment overrides:
  BASE_URL   - base URL to probe (default: https://127.0.0.1:8443)
  ENDPOINT   - relative endpoint to hit (default: /api/ping)
EOF
}

if [[ "${EXPECTATION}" == "-h" || "${EXPECTATION}" == "--help" ]]; then
	usage
	exit 0
fi

case "${EXPECTATION}" in
	""|"enabled"|"disabled") ;;
	*)
		echo "error: unsupported expectation '${EXPECTATION}'" >&2
		usage
		exit 2
		;;
esac

TMP_BODY="$(mktemp)"
trap 'rm -f "$TMP_BODY"' EXIT

# Known-malicious payload: directory traversal + proto pollution keys.
PAYLOAD='{"id":"../../../../etc/passwd","__proto__":{"polluted":"yes"}}'

HTTP_CODE="$(curl -sk \
		-o "${TMP_BODY}" \
		-w '%{http_code}' \
		-H 'Content-Type: application/json' \
		--data "${PAYLOAD}" \
		"${BASE_URL}${ENDPOINT}" || true)"

BODY="$(cat "${TMP_BODY}")"

if [[ ! "${HTTP_CODE}" =~ ^[0-9]{3}$ ]]; then
	echo "error: curl did not provide an HTTP status (got '${HTTP_CODE}')" >&2
	exit 3
fi

case "${HTTP_CODE}" in
	403)
		OBSERVED_STATE="enabled"
		DESCRIPTION="blocked (HTTP ${HTTP_CODE})"
		;;
	2??|3??)
		OBSERVED_STATE="disabled"
		DESCRIPTION="allowed (HTTP ${HTTP_CODE})"
		;;
	*)
		OBSERVED_STATE="indeterminate"
		DESCRIPTION="unexpected status ${HTTP_CODE}"
		;;
esac

echo "WAF probe against ${BASE_URL}${ENDPOINT}: ${DESCRIPTION}"
echo "Response body (truncated to 400 bytes):"
printf '%s\n' "${BODY:0:400}"

if [[ -n "${EXPECTATION}" && "${EXPECTATION}" != "${OBSERVED_STATE}" ]]; then
	echo "error: expected WAF state '${EXPECTATION}', but observed '${OBSERVED_STATE}'" >&2
	exit 4
fi
