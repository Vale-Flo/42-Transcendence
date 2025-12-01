#!/bin/sh
set -e

enable_file="/etc/nginx/modsecurity-enable.conf"
raw_value="${MODSECURITY_ENABLED:-true}"
normalized_value="$(printf '%s' "$raw_value" | tr '[:upper:]' '[:lower:]')"

case "$normalized_value" in
    1|true|yes|on)
        directive="modsecurity on;"
        state="enabled"
        ;;
    0|false|no|off)
        directive="modsecurity off;"
        state="disabled"
        ;;
    *)
        echo "warning: unrecognized MODSECURITY_ENABLED value '$raw_value'; defaulting to enabled" >&2
        directive="modsecurity on;"
        state="enabled"
        ;;
esac

printf '%s\n' "$directive" > "$enable_file"
echo "ModSecurity ${state} (MODSECURITY_ENABLED=${raw_value})"

exec nginx -g "daemon off;"
