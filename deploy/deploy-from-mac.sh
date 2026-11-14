#!/usr/bin/env bash
# =============================================================================
# Deploy (or update) the platform on an Ubuntu server straight from this computer.
# No GitHub access is needed on the server: the tracked project files are
# streamed over SSH, then deploy/server-setup.sh runs there unattended.
#
# Required:
#   SERVER_IP       public IP of the server
#   SSH_KEY         private key file for the server (Oracle: the downloaded .key)
#   DOMAIN          e.g. mysalons.duckdns.org
# First install only (ignored when the server already has its .env):
#   ACME_EMAIL      contact email for Let's Encrypt
#   ADMIN_EMAIL     platform superadmin login
#   ADMIN_PASSWORD  at least 10 characters
# Optional:
#   DUCKDNS_TOKEN   if set, the DuckDNS name is pointed at SERVER_IP first
#   SSH_USER        default: ubuntu
#   DEMO            Y (default) or N: create the two demo salons
#
#   SERVER_IP=… SSH_KEY=… DOMAIN=… ACME_EMAIL=… ADMIN_EMAIL=… ADMIN_PASSWORD=… \
#     bash deploy/deploy-from-mac.sh
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

: "${SERVER_IP:?set SERVER_IP}" "${SSH_KEY:?set SSH_KEY}" "${DOMAIN:?set DOMAIN}"
SSH_USER="${SSH_USER:-ubuntu}"
chmod 600 "$SSH_KEY"
SSH=(ssh -i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 "$SSH_USER@$SERVER_IP")
say() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }

if [ -n "${DUCKDNS_TOKEN:-}" ] && [[ "$DOMAIN" == *.duckdns.org ]]; then
  say "Pointing ${DOMAIN} at ${SERVER_IP}"
  answer="$(curl -fsS "https://www.duckdns.org/update?domains=${DOMAIN%.duckdns.org}&token=${DUCKDNS_TOKEN}&ip=${SERVER_IP}")"
  [ "$answer" = "OK" ] || { echo "DuckDNS refused the update (answer: $answer). Check the name and token."; exit 1; }
  echo "DuckDNS updated."
fi

say "Checking SSH access"
"${SSH[@]}" true

say "Uploading project files (everything not git-ignored; secrets and caches stay here)"
git ls-files -z --cached --others --exclude-standard | COPYFILE_DISABLE=1 tar --null -T - --no-mac-metadata -czf - | "${SSH[@]}" 'mkdir -p ~/salon && tar -xzf - -C ~/salon 2>/dev/null'

say "Running server setup"
# Answers travel over SSH stdin into a private temp file (not on any command line).
{
  printf 'export SETUP_DOMAIN=%q\n' "$DOMAIN"
  printf 'export SETUP_ACME_EMAIL=%q\n' "${ACME_EMAIL:-}"
  printf 'export SETUP_ADMIN_EMAIL=%q\n' "${ADMIN_EMAIL:-}"
  printf 'export SETUP_ADMIN_PASSWORD=%q\n' "${ADMIN_PASSWORD:-}"
  printf 'export SETUP_DEMO=%q\n' "${DEMO:-Y}"
} | "${SSH[@]}" 'umask 077 && cat > ~/.salon-setup-answers'
"${SSH[@]}" 'cd ~/salon && . ~/.salon-setup-answers && rm -f ~/.salon-setup-answers && bash deploy/server-setup.sh < /dev/null'

say "Checking the live site"
for host in "app.$DOMAIN" "lumiere.$DOMAIN"; do
  for _ in $(seq 1 12); do
    if code="$(curl -s -o /dev/null -m 20 -w '%{http_code}' "https://$host/api/health/")" && [ "$code" = "200" ]; then
      echo "https://$host  OK"; break
    fi
    sleep 10
  done
done
