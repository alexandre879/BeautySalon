# Salon Studio — Beauty Salon Website & Management Platform

A multi-tenant SaaS platform for beauty salons, hair and nail studios, and aesthetic clinics. Each salon gets:

- **A premium website** in a "liquid glass" design, in **Georgian, English and Russian**. The salon's own colours, typography, photos and content drive the design.
- **Real-time online booking.** The server computes availability from schedules, breaks, holidays, time off and service buffers. Double bookings are impossible: a database constraint enforces it even under concurrent requests.
- **An admin dashboard** with:
  - calendar, appointments, customers and services
  - team schedules and website content (CMS)
  - analytics, settings and an audit log
  - roles for owner, manager and specialist
- **Notifications** by email, Telegram (staff alerts) and the WhatsApp Business Cloud API, sent by a background worker.
- **A platform console** for the operator (you). From it you create salons, assign plans, connect custom domains and suspend accounts.

Two demonstration salons are included: **Lumière Beauty Atelier** (full-service) and **Studio Nº7** (nail & brow studio, Georgian + English only). They show how one platform adapts to different businesses.

---

## Quick start — local development

**Prerequisites:** Python 3.12+, Node.js 20.9+, PostgreSQL 14+.

### 1. Backend (Django + DRF)

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt

# Database (adjust user/password as you like)
psql postgres -c "CREATE ROLE beautysalon WITH LOGIN PASSWORD 'devpassword' CREATEDB;"
psql postgres -c "CREATE DATABASE beautysalon OWNER beautysalon;"

cat > .env <<'EOF'
DJANGO_DEBUG=true
DATABASE_URL=postgres://beautysalon:devpassword@localhost:5432/beautysalon
PLATFORM_ROOT_DOMAIN=localhost
DEFAULT_TENANT_SLUG=lumiere
EMAIL_DELIVERY=console
EOF

.venv/bin/python manage.py migrate
.venv/bin/python manage.py createcachetable
.venv/bin/python manage.py seed_demo --superadmin-email admin@platform.example --superadmin-password "PlatformAdmin2026!"
.venv/bin/python manage.py runserver 127.0.0.1:8000
```

In a second terminal, start the notification worker:

```bash
cd backend && .venv/bin/python manage.py run_worker
```

### 2. Frontend (Next.js 16)

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000
```

The Next.js server proxies `/api/*` and `/media/*` to Django at `BACKEND_INTERNAL_URL` (default `http://127.0.0.1:8000`).

### 3. Open it

| What | URL |
|---|---|
| Lumière website (Georgian) | http://localhost:3000/ka · or http://lumiere.localhost:3000/en |
| Studio Nº7 website | http://studio7.localhost:3000/ka |
| Online booking | http://localhost:3000/en/book |
| Admin dashboard | http://localhost:3000/en/admin |
| Platform console (superadmin) | http://localhost:3000/en/admin/platform |
| API docs (staff users) | http://127.0.0.1:8000/api/docs/ |

Browsers resolve `*.localhost` to your machine, so each demo salon has its own host locally.

**Demo accounts** (demo salons only; development password `LumiereDemo2026!`):

| Role | Email |
|---|---|
| Owner | owner@lumiere.example |
| Manager | manager@lumiere.example |
| Specialist (Nino) | nino@lumiere.example |
| Studio Nº7 owner | owner@studio7.example |
| Platform superadmin | admin@platform.example / `PlatformAdmin2026!` |

> Change or remove these accounts before showing the system on a public server (`seed_demo --password …`).

---

## Quick start — Docker (production-style)

```bash
cp .env.example .env            # fill in secrets: DJANGO_SECRET_KEY, FIELD_ENCRYPTION_KEY, POSTGRES_PASSWORD …
docker compose up -d --build
```

The stack has five services: PostgreSQL, Django (gunicorn), the notification worker, Next.js, and Caddy, which issues automatic HTTPS for every salon domain. For a local demo over plain HTTP, set `CADDYFILE=Caddyfile.local`, `AUTH_COOKIE_SECURE=false`, `PUBLIC_SITE_SCHEME=http` and `SEED_DEMO=1`. Then open http://localhost.

Full guide: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**. It covers DNS, custom domains, backups, upgrades and the demo reset.

---

## Tests

```bash
cd backend && .venv/bin/pytest          # 57 tests
cd frontend && npx tsc --noEmit && npm run build
```

The backend suite covers:

- **Authentication:** cookie refresh and rotation, logout, password reset, no user enumeration
- **Authorization:** the owner, manager and specialist role matrix
- **Tenant isolation:** cross-salon reads, writes and foreign-key injection
- **Availability:** hours, breaks, buffers, holidays, time off, notice, booking window, overrides
- **Double-booking prevention:** sequential, partial overlap, the database constraint, and a 6-thread race test
- **Bookings and management:** cancellation policy, appointment and service management, schedules, payments and revenue, image upload security, notification delivery and encrypted secrets, reminders, platform provisioning, and demo-data safety

---

## Documentation

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — how it works: tenancy, booking engine, data model, security, i18n, design decisions and assumptions.
- **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** — servers, domains, HTTPS, environment variables, backups, operations.
- **[docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md)** — setting up SMTP, Telegram and WhatsApp, and which credentials each salon needs.
- **[.env.example](.env.example)** — every configuration variable, documented.

## Repository layout

```
backend/            Django project
  apps/core         tenancy, permissions, translated fields, images, audit log
  apps/tenants      salons, domains, plans, settings, hours, holidays
  apps/accounts     users, memberships (roles), authentication API
  apps/catalog      service categories, services, offers & pricing
  apps/staff        specialists, weekly schedules, breaks, time off
  apps/booking      customers, appointments, payments, availability engine
  apps/cms          media library, homepage sections, gallery, reviews, FAQ, SEO
  apps/notifications outbox, channels (SMTP/Telegram/WhatsApp), worker
  apps/analytics    dashboard & business analytics
  apps/platform_admin superadmin API
  apps/demo         demo content, licensed photos, seed command
  tests/            pytest suite
frontend/           Next.js 16 (App Router, TypeScript, Tailwind v4)
  src/app/[locale]/(site)   public salon website
  src/app/[locale]/admin    admin dashboard & platform console
  src/i18n                  ka/en/ru messages (type-checked for completeness)
deploy/             Caddy configuration
docker-compose.yml
```
