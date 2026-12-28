#!/bin/sh
# Writes Secrets.xcconfig with the Supabase URL, publishable key and API address, and nothing else.
#   configure.sh                 the hosted sandbox (made-up bank data), read from its /api/config
#   configure.sh https://…       another hosted copy of the web app
#   configure.sh local [file]    a web app on this Mac (port 4180), settings from .env.plaid-live
set -eu
dir=$(cd "$(dirname "$0")/.." && pwd)
target=${1:-https://expense-web-sandbox.gurjinderpalsingh72.workers.dev}

if [ "$target" = local ]; then
  env_file=${2:-$dir/../../.env.plaid-live}
  value() { sed -n "s/^$1=//p" "$env_file" | tail -n 1 | tr -d "\"'\r"; }
  url=$(value SUPABASE_URL)
  key=$(value SUPABASE_PUBLISHABLE_KEY)
  api=http://127.0.0.1:4180
else
  api=${target%/}
  case "$api" in https://*) ;; *) echo "A hosted address must start with https://" >&2; exit 1 ;; esac
  config=$(curl -fsS "$api/api/config")
  value() { printf '%s' "$config" | sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p"; }
  url=$(value url)
  key=$(value key)
fi

case "$key" in
  sb_publishable_*|eyJ*) ;;
  *) echo "No publishable key found." >&2; exit 1 ;;
esac
# A legacy JWT key must be the anon key, never the service role key.
case "$key" in
  eyJ*) printf '%s' "$key" | cut -d. -f2 | tr '_-' '/+' | awk '{ while (length($0) % 4) $0 = $0 "="; print }' |
          base64 -d 2>/dev/null | grep -q '"role":"anon"' || { echo "That key is not the anon key." >&2; exit 1; } ;;
esac

# "//" starts a comment in an xcconfig file, hence the $() between the slashes.
escape() { printf '%s' "$1" | sed 's|//|/$()/|'; }
printf 'SUPABASE_URL = %s\nSUPABASE_PUBLISHABLE_KEY = %s\nAPI_BASE_URL = %s\n' \
  "$(escape "$url")" "$key" "$(escape "$api")" > "$dir/Secrets.xcconfig"
echo "Wrote $dir/Secrets.xcconfig for $api"
