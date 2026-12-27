#!/bin/sh
# Copies the Supabase URL and publishable key, and nothing else, into Secrets.xcconfig.
set -eu
dir=$(cd "$(dirname "$0")/.." && pwd)
env_file=${1:-$dir/../../.env.plaid-live}

value() {
  sed -n "s/^$1=//p" "$env_file" | tail -n 1 | tr -d "\"'\r"
}

url=$(value SUPABASE_URL)
key=$(value SUPABASE_PUBLISHABLE_KEY)
case "$key" in
  sb_publishable_*|eyJ*) ;;
  *) echo "No publishable key found in $env_file" >&2; exit 1 ;;
esac
# A legacy JWT key must be the anon key, never the service role key.
case "$key" in
  eyJ*) printf '%s' "$key" | cut -d. -f2 | tr '_-' '/+' | awk '{ while (length($0) % 4) $0 = $0 "="; print }' |
          base64 -d 2>/dev/null | grep -q '"role":"anon"' || { echo "That key is not the anon key." >&2; exit 1; } ;;
esac

printf 'SUPABASE_URL = https:/$()/%s\nSUPABASE_PUBLISHABLE_KEY = %s\n' "${url#https://}" "$key" > "$dir/Secrets.xcconfig"
echo "Wrote $dir/Secrets.xcconfig"
