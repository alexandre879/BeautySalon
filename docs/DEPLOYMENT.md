# Deployment guide

The platform ships as a Docker Compose stack that runs on any Linux server with Docker (2 vCPU / 4 GB RAM is plenty to start).

| Service | Purpose |
|---|---|
| `db` | PostgreSQL 16 (volume `pgdata`) |
| `backend` | Django API (gunicorn). Runs migrations on start. |
| `worker` | Delivers notifications and schedules reminders |
| `frontend` | Next.js server (standalone build) |
| `caddy` | Edge proxy with automatic HTTPS, serves `/media` |

## 1. DNS

Pick a platform domain, e.g. `salons.example.com`, and point these records at the server:

- `A  salons.example.com` and `A  *.salons.example.com`. Every salon automatically gets `<slug>.salons.example.com`.
- Optionally `A  app.salons.example.com` for the admin. Any salon host also serves `/…/admin`.

**A salon with its own domain** (e.g. `lumiere.ge`) points its domain's A record (or CNAME) at your server. You then add the domain in **Platform → salon → Domains**. Caddy requests a certificate on the first visit, but only after the backend confirms the domain belongs to a salon (`/api/tls-check/`).

## 2. Configure

```bash
git clone <your repo> salon && cd salon
cp .env.example .env
```

Fill in at least these values in `.env`:

- **Secrets:**
  - `POSTGRES_PASSWORD`
  - `DJANGO_SECRET_KEY`: `python -c "import secrets; print(secrets.token_urlsafe(50))"`
  - `FIELD_ENCRYPTION_KEY`: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. **Back this key up** — it decrypts salon integration tokens.
- **Domains:**
  - `PLATFORM_ROOT_DOMAIN=salons.example.com`
  - `PLATFORM_HOSTS=app.salons.example.com`
  - `FRONTEND_URL=https://app.salons.example.com`
  - leave `DEFAULT_TENANT_SLUG` empty
- **Email:** `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL` (see [NOTIFICATIONS.md](NOTIFICATIONS.md))
- **HTTPS:** `ACME_EMAIL` (Let's Encrypt contact) and `CADDYFILE=Caddyfile`
- **Platform admin:** `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` for the first start. Remove the password from `.env` afterwards.

## 3. Start

```bash
docker compose up -d --build
docker compose ps            # all services healthy
docker compose logs -f backend worker
```

Sign in at `https://app.salons.example.com/ka/admin` with the superadmin account. Then open **Platform → New salon** to create a salon and its owner account. The new salon starts with trilingual default sections and navigation, ready to customise.

## Free hosting: Oracle Cloud Always Free + DuckDNS

Runs the whole stack above on a free server with a free domain. Good for demos and the first salons. Free tiers come with no guarantees, so move to a paid server (a few dollars a month) once salons depend on it.

1. **Domain.** Sign in at [duckdns.org](https://www.duckdns.org) and create a name, e.g. `mysalons` → `mysalons.duckdns.org`. DuckDNS also resolves every sub-name (`lumiere.mysalons.duckdns.org`), which is exactly what salon addresses need.
2. **Server.** In the Oracle Cloud console, create a Compute instance:
   - **Image:** Ubuntu 24.04
   - **Shape:** `VM.Standard.A1.Flex` (Ampere, ARM), 2 OCPU and 12 GB memory, within the Always Free limit. If Oracle reports "out of capacity", try another availability domain or retry later.
   - Download the SSH private key Oracle offers and note the instance's **public IP**.
3. **Open the ports in Oracle's network.** Instance → Subnet → Security List → *Add Ingress Rules*. Add source `0.0.0.0/0`, TCP, destination ports `80` and `443`.
4. **Point the domain at the server.** On duckdns.org, put the public IP into your domain's *current ip* field and click *update ip*.
5. **Get the code onto the server.**
   - Connect: `ssh -i <key-file> ubuntu@<public-ip>`
   - For a private repository, first create a read-only deploy key: run `ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519` and `cat ~/.ssh/id_ed25519.pub`. Add the printed key under GitHub repo → Settings → Deploy keys.
   - Then clone: `git clone <repo-ssh-url> salon && cd salon`
6. **Install and start:** `bash deploy/server-setup.sh`. The script does the following:
   - adds swap and installs Docker
   - opens ports 80/443 in the server's own firewall (Oracle images block them by default)
   - asks for your domain and the admin account, then writes `.env` with new random secrets
   - builds and starts everything, then prints your addresses:
     - `https://app.<domain>/en/admin`: the platform admin
     - `https://lumiere.<domain>` and `https://studio7.<domain>`: the demo salons, if chosen

**Shortcut: deploy from your own computer.** Steps 4–6 can be replaced by one command run in the project folder on your computer. It updates DuckDNS (with your DuckDNS token), streams the project files over SSH (the server needs no GitHub access), and runs the setup unattended:

```bash
SERVER_IP=<public-ip> SSH_KEY=~/Downloads/ssh-key-XXXX.key DOMAIN=mysalons.duckdns.org \
DUCKDNS_TOKEN=<token> ACME_EMAIL=<email> ADMIN_EMAIL=<email> ADMIN_PASSWORD='<password>' \
  bash deploy/deploy-from-mac.sh
```

Run the same command again to deploy updates. It keeps the server's existing `.env` and data.

Notes:

- Oracle may reclaim Always Free instances that sit idle for a long time. Upgrading the account to *Pay As You Go* keeps the free resources free and stops reclamation. Set a budget alert to be safe.
- Updates: `git pull && sudo docker compose up -d --build`.

## 4. Local demo with Docker (no HTTPS)

Set the following in `.env`, then run `docker compose up -d --build`:

- `CADDYFILE=Caddyfile.local`
- `AUTH_COOKIE_SECURE=false`
- `PUBLIC_SITE_SCHEME=http`
- `PLATFORM_ROOT_DOMAIN=localhost`
- `DEFAULT_TENANT_SLUG=lumiere`
- `EMAIL_DELIVERY=console`
- `SEED_DEMO=1`
- `DEMO_PASSWORD=…`

Then open:

- http://localhost (Lumière)
- http://studio7.localhost

This exact setup was verified end to end:

- migrations and demo seed on first boot
- salon resolution by host
- media served through Caddy
- a browser booking
- worker email delivery
- admin login, refresh and logout

## Operations

**Backups** (daily, off-site):

```bash
docker compose exec -T db pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > backup-$(date +%F).dump
docker run --rm -v salon_media:/m -v "$PWD":/b alpine tar czf /b/media-$(date +%F).tgz -C /m .
```

Keep `FIELD_ENCRYPTION_KEY` and `.env` with the backups (stored securely).

**Upgrades:** `git pull && docker compose up -d --build`. Migrations run automatically on backend start.

**Demo salon reset** (e.g. nightly on a public demo server):

```bash
docker compose exec backend python manage.py seed_demo --reset --password "$DEMO_PASSWORD"
```

Only salons flagged `is_demo` are ever touched.

**Scaling:**
- Increase gunicorn workers (`backend` command).
- Run several `worker` replicas; they coordinate with row locks.
- To run several backend hosts, move media to S3-compatible storage and the cache to Redis or a managed database.

**Monitoring:**
- `GET /api/health/` checks the database.
- Container health checks are built in.
- Logs go to stdout.

## Security checklist before going live

- [ ] Strong unique values for all secrets; `.env` not committed.
- [ ] `DJANGO_DEBUG=false`, `AUTH_COOKIE_SECURE=true`.
- [ ] Demo accounts removed or demo password changed (`seed_demo` uses `DEMO_PASSWORD`).
- [ ] Superadmin password rotated and removed from `.env`.
- [ ] Backups scheduled and restore tested.
- [ ] SMTP configured (password reset and booking emails depend on it).
