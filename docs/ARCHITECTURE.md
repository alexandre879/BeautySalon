# Architecture

## Overview

```
Browser ──► Caddy (HTTPS, on-demand certificates per salon domain)
              ├── /api/*, /django-admin/*  ──► Django + DRF (gunicorn) ──► PostgreSQL
              ├── /media/*                 ──► shared media volume (static files)
              └── everything else          ──► Next.js (SSR) ──► Django internal API
Notification worker (Django management command) ──► PostgreSQL outbox ──► SMTP / Telegram / WhatsApp
```

- **Backend:** Django 5.2 LTS, Django REST Framework, SimpleJWT, PostgreSQL, Pillow, Argon2.
- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Motion, Lucide, Recharts.

No Redis or Celery: notifications use a transactional **outbox** in PostgreSQL, processed by a small worker. That means fewer moving parts for salon deployments. It can be swapped for Celery later without changing the data model.

## Multi-tenancy and isolation

- **Model:** a shared database. Every salon-owned row carries a `tenant` foreign key (`TenantOwnedModel`).
- **Public website:** the salon is resolved from the hostname. The Next.js server forwards it as `X-Tenant-Host`. A hostname matches in one of three ways:
  - a custom domain (`Domain` table)
  - `<slug>.<PLATFORM_ROOT_DOMAIN>`
  - `DEFAULT_TENANT_SLUG`, in development only

  Public endpoints expose only public data, so a host-based selector is safe.
- **Admin API:** the salon comes from the authenticated user's **memberships**. Users with several salons pick one with `X-Tenant`. The backend verifies membership on every request and never trusts the host for authorization.
- **Enforcement:** salon scoping is enforced in shared base classes, not left to individual views:
  - Every admin queryset is filtered by tenant (`TenantModelViewSet`).
  - Every relational input is restricted to the acting salon (`TenantScopedPrimaryKeyRelatedField`). This blocks cross-tenant foreign-key injection, such as booking another salon's specialist by guessing an ID.
  - Suspended salons go offline, and their staff cannot sign in.
- **Tests:** isolation is covered in `tests/test_permissions_and_isolation.py`.

## Roles and permissions

Permissions are a single matrix in `apps/core/permissions.py`. The frontend receives the resolved list to hide UI; the backend enforces every check.

| Permission | Owner | Manager | Specialist |
|---|:-:|:-:|:-:|
| Dashboard (bookings) | ✓ | ✓ | — |
| Revenue & analytics | ✓ | — | — |
| All appointments: view / create / edit / cancel | ✓ | ✓ | — |
| Own appointments: view, confirm, complete, no-show | ✓ | ✓ | ✓ |
| Customers: view | ✓ | ✓ | — |
| Customers: edit notes / delete | ✓ | — | — |
| Services, offers, specialists, schedules | ✓ | ✓ | — |
| Payments | ✓ | ✓ | — |
| Website content (CMS), settings, notifications | ✓ | — | — |
| Staff accounts, audit log | ✓ | — | — |

The **platform superadmin** (`is_superuser`) manages salons, plans and domains, and can act on any salon.

**Customers** book as guests; no account is needed, which is the norm for salon booking. They view and cancel a booking through a private link in their confirmation. The link holds a 256-bit token that is stored hashed, plus an encrypted copy so reminders can repeat the link. *Assumption:* customer user accounts are not required for v1. The data model (`Customer`, phone-keyed) supports adding them later.

## Booking engine (`apps/booking/availability.py`, `services.py`)

Availability is computed **only on the server**. Its inputs:

- salon business hours and holidays (one-off and yearly)
- each specialist's weekly working windows (split shifts allowed) and recurring breaks
- specialist time off
- existing time-blocking appointments (pending, confirmed, completed), including each service's **buffer time**
- service duration, with optional per-specialist price and duration overrides
- the slot interval, minimum notice and maximum booking window (per salon)

Start times align to the salon's clock grid (e.g. :00/:15/:30/:45) in the **salon's timezone**.

**Double-booking protection** has two layers:

1. Bookings run in a transaction that locks the candidate specialists (`SELECT … FOR UPDATE`, in a stable order) and re-validates the slot.
2. A PostgreSQL **exclusion constraint** (`btree_gist`) forbids overlapping `[start, end + buffer)` ranges for the same specialist across time-blocking statuses. Overlapping bookings are impossible even with raw SQL or concurrent writers. A 6-thread race test verifies that exactly one booking wins.

**"Any specialist"** assigns the least-loaded available specialist that day.

**Staff bookings** may override schedules (e.g. a special request). Overlap protection still applies.

**Statuses and transitions:**
- Statuses: `pending → confirmed → completed`, plus `cancelled` and `no_show`.
- Transitions are validated.
- Specialists may only confirm, complete or mark a no-show on their own appointments.
- Customers may cancel online only before the salon's cancellation deadline.

## Money

- An appointment stores a **price snapshot**: the original price, the final price, and the offer that was applied.
- Pricing order: the specialist's price override or the service price, then the promo price, then the best running offer.
- **Revenue is computed exclusively from `Payment` rows** with status `paid`. Bookings alone are never revenue.
- Analytics flags completed appointments without a recorded payment.
- `Payment` has `provider` / `provider_reference` fields, ready for card-payment integrations (e.g. TBC, BOG, Stripe).

## Content and internationalisation

- **Languages:** Georgian (`ka`), English (`en`) and Russian (`ru`). Each salon chooses which languages to publish and a default language.
- **Translated content:** salon-entered text is stored as `{"ka": …, "en": …, "ru": …}` in a JSON field (`TranslatedField`). This is a deliberate exception to "avoid JSON": translations of one text value are not relational data, and adding a language needs no migration. Public APIs resolve one language, falling back to the salon default and then any filled language. The admin edits all languages side by side, with completeness dots.
- **UI strings:** the frontend message files are **type-checked**. Georgian and Russian must match the English structure, so a missing translation fails the build.
- **Slugs:** generated with Georgian and Russian transliteration (`მანიკური` → `manikuri`).
- **Formatting:** money, dates and plurals are formatted deterministically, so server and browser output always match. Russian plurals use CLDR rules. Georgian never gets forced uppercase, which would switch it to Mtavruli.
- **Fonts:** every typography preset pairs Latin/Cyrillic families with Noto Sans/Serif Georgian fallbacks.

## Website rendering, SEO and performance

- **Rendering:** public pages are server-rendered per request, because the host decides the salon. Fetches are deduplicated per request, and responses are fast because all queries are tenant-scoped and indexed.
- **SEO:**
  - per-page titles and descriptions (editable)
  - Open Graph images (JPEG renditions)
  - canonical URLs and `hreflang` alternates
  - `sitemap.xml` and `robots.txt` per host
  - JSON-LD `BeautySalon` and `Service` structured data
- **Demo salons** are `noindex`.
- **Images:** every upload is decoded, verified and re-encoded by Pillow. This strips metadata and any payload. It is then resized into WebP variants (640/1280/2048) plus a JPEG social rendition. The frontend serves `srcset` with lazy loading and a dominant-colour placeholder.
- **Accessibility:** semantic landmarks, a skip link, focus rings, labelled controls, `aria-live` regions in the booking flow, dialogs with Escape handling, and reduced-motion support.

## Design system

- **Public site:** a "liquid glass" material (`.glass`, `.glass-dark`, `.glass-strong` in `globals.css`):
  - frosted, saturated backdrop with a rim highlight and a pointer-following specular sheen
  - an ambient colour field derived from each salon's brand accent (OKLCH relative colours)
  - generous radii and pill buttons
- **Per-salon theming:** primary, accent, background, surface and text colours become CSS variables at runtime. Text on primary colours automatically switches between black and white for contrast.
- **Admin:** a calm SaaS palette with light and dark themes (no flash on load). Chart colours were validated for colour-blind separation and contrast in both themes.

## Security

- **Passwords:** hashed with Argon2, with Django's password validators (min. 10 characters).
- **JWT:**
  - The access token (15 min) lives **in memory only**.
  - The refresh token (14 days, rotated, blacklisted on use and logout) is an **httpOnly, SameSite=Lax cookie** scoped to `/api/auth/`.
  - Cookie endpoints require the `X-Requested-With` header (CSRF defence).
- **Rate limits:** login, password reset, booking creation, booking management, and global anon/user throttles. Behind SSR the client IP is forwarded.
- **Password reset:** links use a configured `FRONTEND_URL`, never the request host, which prevents link poisoning. Responses are identical whether or not an account exists.
- **Shared accounts:** owners cannot reset passwords of accounts shared with another salon, which prevents cross-salon takeover. A salon always keeps at least one owner.
- **Integration secrets:** SMTP, Telegram and WhatsApp credentials are **encrypted at rest** (Fernet) and write-only in the API.
- **Uploads:** size, pixel-count and type checks; re-encoding; random paths per salon; no SVG.
- **Links:** owner-entered links reject `javascript:`/`data:` URLs.
- **Audit log:** records creates, updates and deletes with diffs, status changes, sign-ins, failed sign-ins and security events (with IP), per salon.
- **Headers:** security headers are set by Next.js and Django. HTTPS and HSTS are enforced at the edge (Caddy). Admin and platform pages are `noindex`.

## Demo data

`manage.py seed_demo [--reset]` builds two salons flagged `is_demo`:

- trilingual content
- 5 + 3 specialists with schedules and 28 services
- licensed photography from Pexels (`apps/demo/assets/LICENSE.md`)
- about 1,400 realistic appointments with payments

The command **refuses to modify any tenant that is not flagged as demo**. Demo customers use `example.com` addresses, so nobody is ever contacted.

## Assumptions and decisions

| Topic | Decision |
|---|---|
| Customer accounts | Guest booking + private manage link (v1); customer login can be added later. |
| One service per appointment | Matches the spec's flow; multi-service visits would be a booking "basket" on top. |
| Phone matching | Customers are matched by the last 9 digits of the phone (Georgian subscriber number), so `+995 555…` and `555…` are the same person. |
| Buffers | Defined per service (cleanup/processing time), must fit inside working hours. |
| Business vs specialist hours | A specialist is bookable where their own hours intersect salon hours. |
| WhatsApp | Business-initiated messages require Meta-approved templates; the platform sends template messages with five documented parameters. |
| Payments | Recorded manually (cash, card, transfer, gift card); online payment providers plug into `Payment.provider`. |
| Storage | Local media volume served by Caddy; switch Django's `STORAGES["default"]` to S3-compatible storage when scaling horizontally. |
