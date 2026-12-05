# HeartLoop

**Love. Connect. Repeat.**

HeartLoop is a privacy-first **18+ verified** dating web and mobile platform built with **Django 5 + Channels (Daphne)**, **Next.js 15**, and **React Native (Expo)**. Designed in a midnight-navy dark UI, HeartLoop combines strict age verification, DPDP-aligned privacy controls, interest-ranked mutual matching, real-time WebSocket chat, consent-gated WebRTC 1:1 calls, and transparent **₹5 / 30-minute Group Connect** rooms.

---

## Core Values & Safety Guarantees

- **Strict 18+ Verification:** Government ID + liveness check gate (`apps.verification`) required before discovery, matching, chat, or calling. Under-18 registration is blocked at account creation.
- **DPDP Act Compliance & Data Minimization:** Consent tracking (`DPDP_POLICY_VERSION`), salted hashing for IP/document references (`PRIVACY_HASH_SALT`), Fernet field-level encryption at rest (`FIELD_ENCRYPTION_KEY`), full data export/deletion workflows, and immutable audit logging (`apps.audit`).
- **Consent-First, Non-Recorded Calls:** Every 1:1 WebRTC audio/video call and Group Connect room requires explicit participant consent and is strictly **non-recorded**.
- **Transparent Group Connect Pricing:** One-time **₹5 per 30-minute** session (up to 6 mutual matches) via Razorpay — **zero subscriptions, zero auto-renewal**, server-enforced 30-minute countdown timer, and cryptographic HMAC signature verification.
- **Mutual-Only Safety Controls:** Chat and calls are restricted to mutual matches, with one-tap Block, Report, and MFA-protected admin moderation (`apps.moderation`).

---

## Architecture & Completed Phases (1–7)

```text
Heart loop/
├── backend/                # Django 5 + DRF + Channels (Daphne ASGI) + PostgreSQL/Redis
│   ├── apps/
│   │   ├── accounts/       # Custom UUID User, Argon2, JWT + rotating refresh sessions, MFA
│   │   ├── audit/          # Immutable security & DPDP compliance audit trail
│   │   ├── verification/   # 18+ ID + liveness age verification workflow
│   │   ├── profiles/       # Adult profiles, interests, S3-compatible media uploads
│   │   ├── discovery/      # Interest-ranked discovery deck, likes/passes, mutual matches
│   │   ├── moderation/     # User blocks, safety reports, MFA-gated admin panel
│   │   ├── notifications/  # Match, message, call & group-invite notifications
│   │   ├── chat/           # Match-gated REST + WebSocket real-time chat
│   │   ├── calls/          # Consent-gated 1:1 WebRTC audio/video signaling (STUN/TURN)
│   │   ├── payments/       # Razorpay one-time ₹5 orders, HMAC verification & webhooks
│   │   └── group_calls/    # Paid 30-min Group Connect rooms (max 6 mutual matches)
│   ├── config/             # ASGI/WSGI, URL routing, dev & hardened prod settings
│   └── Dockerfile          # Python 3.12-slim non-root Daphne container
├── web/                    # Next.js 15 (App Router, React 19, Tailwind CSS v4, Framer Motion)
│   ├── src/                # Midnight-navy UI for Auth, Verify, Discover, Matches, Chat, Calls, Group Connect
│   └── Dockerfile          # Multi-stage Node 22 Alpine non-root container
├── mobile/                 # React Native (Expo, TypeScript) iOS & Android client
│   └── src/                # Theme, API client, AuthContext, Navigation & full feature screens
├── .github/workflows/ci.yml# GitHub Actions CI (Backend Ruff+Pytest, Web TSC+Build, Mobile TSC)
└── docker-compose.yml      # Full-stack Postgres 16 + Redis 7 + Backend + Web orchestration
```

| Phase | Scope | Highlights |
| :--- | :--- | :--- |
| **Phase 1** | Core Auth, DPDP & 18+ Verification | UUID `User`, Argon2, JWT session rotation, ID + liveness verification, audit logs |
| **Phase 2** | Profiles & Interest-Ranked Discovery | Profiles, shared-interest scoring, Like/Pass engine, mutual match creation |
| **Phase 3** | Safety, Moderation & Notifications | Block/Report APIs, MFA-protected admin moderation panel, in-app notifications |
| **Phase 4** | Real-Time Chat & 1:1 WebRTC Calls | Django Channels WebSockets, JWT WS middleware, consent-gated 1:1 audio/video signaling |
| **Phase 5** | Group Connect & ₹5 Razorpay Payments | One-time ₹5/30-min Razorpay orders & webhooks, host-invited group rooms (max 6) |
| **Phase 6** | React Native Expo Mobile App | Full TypeScript Expo client with Auth, Verify, Discover, Matches, Chat, 1:1 & Group Calls |
| **Phase 7** | Production Hardening, Docker & CI/CD | Hardened `prod.py`, Dockerfiles, full-stack `docker-compose.yml`, GitHub Actions CI, docs |

---

## Quick Start

### 1. Full Stack with Docker Compose

```bash
docker compose up --build
```

- **Web App:** `http://localhost:3000`
- **Backend API & Health Probe:** `http://localhost:8000/health/` (also `/api/v1/health/`)
- **PostgreSQL:** `localhost:5432`
- **Redis:** `localhost:6379`

> In production, set `DJANGO_ENV=prod`, a strong `DJANGO_SECRET_KEY`, a Fernet `FIELD_ENCRYPTION_KEY`, and live `RAZORPAY_*` keys (or explicitly set `RAZORPAY_SANDBOX=True` for staging).

### 2. Local Backend (Django + Daphne)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements/dev.txt
cp .env.example .env
python manage.py migrate
daphne -b 127.0.0.1 -p 8000 config.asgi:application
```

*(SQLite and `InMemoryChannelLayer` are used automatically in dev when `DATABASE_URL` and `REDIS_URL` are unset.)*

### 3. Local Web App (Next.js 15)

```bash
cd web
npm ci
npm run dev
```

Open `http://localhost:3000`. By default, the web client connects to `http://127.0.0.1:8000/api/v1` and `ws://127.0.0.1:8000`.

### 4. Local Mobile App (Expo / React Native)

```bash
cd mobile
npm install
npx expo start
```

Configure `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WS_URL` (pointing to your machine's LAN IP when testing on a physical device).

---

## Key API & WebSocket Endpoints

### REST API (`/api/v1/...`)

| Prefix | Purpose |
| :--- | :--- |
| `GET /health/`, `GET /api/v1/health/` | Service liveness probe (`status`, `service`, `version`, `phase`) |
| `/api/v1/auth/` | Register (18+ gate), login, JWT refresh/logout, sessions, MFA, DPDP data export/delete |
| `/api/v1/verification/` | Submit & inspect 18+ ID + liveness verification status |
| `/api/v1/profiles/` | View/update profile, interests, and S3-compatible media uploads |
| `/api/v1/discovery/` | Interest-ranked discovery feed, Like/Pass actions, mutual matches |
| `/api/v1/chat/` | Match conversations & message history |
| `/api/v1/calls/` | Create/consent/end 1:1 WebRTC audio & video calls, ICE/TURN config |
| `/api/v1/payments/` | Create one-time ₹5 Razorpay orders, verify HMAC signatures, webhook receiver |
| `/api/v1/group-calls/` | Create paid 30-min rooms, invite up to 6 mutual matches, accept/decline/join/end |
| `/api/v1/notifications/` | List notifications, mark single or all as read |
| `/api/v1/safety/` | Block users and file safety reports |
| `/api/v1/admin-panel/` | MFA-gated moderator/admin report review & account actions |

### WebSockets (`ws://` / `wss://`, authenticated via `?token=<jwt>`)

| Route | Purpose |
| :--- | :--- |
| `ws/chat/<conversation_id>/` | Real-time match chat messaging & typing/read updates |
| `ws/calls/<call_id>/` | 1:1 WebRTC SDP offer/answer & ICE candidate signaling |
| `ws/group-calls/<room_id>/` | Group Connect signaling, participant roster & 30-minute timer sync |

---

## Environment Variables Reference

### Backend (`backend/.env`)

| Variable | Default (Dev) | Required in Prod | Description |
| :--- | :--- | :---: | :--- |
| `DJANGO_ENV` | `dev` | Yes (`prod`) | Settings module selector (`dev` or `prod`) |
| `DJANGO_SECRET_KEY` | `dev-only-...` | **Yes** | Cryptographic signing key (must not start with `dev-only-`) |
| `DJANGO_DEBUG` | `False` | No (`False`) | Forced `False` in `prod.py` |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | **Yes** | Comma-separated allowed hostnames |
| `DATABASE_URL` | SQLite fallback | **Yes** | PostgreSQL connection URL (`postgres://...`) |
| `REDIS_URL` | In-memory fallback | **Yes** | Redis URL for Channels layer (`redis://...`) |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000,...` | **Yes** | Allowed frontend origins |
| `FIELD_ENCRYPTION_KEY` | `""` | **Yes** | Fernet 32-byte URL-safe base64 key for PII encryption |
| `PRIVACY_HASH_SALT` | dev salt | **Yes** | Salt for DPDP IP/document reference hashing |
| `AGE_VERIFICATION_PROVIDER` | `sandbox` | **Yes** | Age verification provider adapter |
| `RAZORPAY_SANDBOX` | `True` (dev) / `False` (prod) | No | Enables sandbox verification; defaults to `False` in `prod.py` |
| `RAZORPAY_KEY_ID` | sandbox default | **Yes** (if live) | Live Razorpay Key ID |
| `RAZORPAY_KEY_SECRET` | sandbox default | **Yes** (if live) | Live Razorpay Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | sandbox default | **Yes** (if live) | Live Razorpay Webhook HMAC secret |
| `SECURE_SSL_REDIRECT` | `True` (prod) | No | Redirect HTTP to HTTPS in production |
| `S3_BUCKET_NAME` / `S3_*` | `""` | Recommended | S3-compatible media storage credentials |
| `TURN_URLS` / `TURN_*` | `""` | Recommended | WebRTC TURN relay credentials for symmetric NAT |

### Web (`web/.env.local`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8000/api/v1` | Backend REST API base URL |
| `NEXT_PUBLIC_WS_URL` | `ws://127.0.0.1:8000` | Backend WebSocket base URL |

---

## Verification & CI Commands

All checks run automatically on `push` and `pull_request` to `main` via [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

```bash
# Backend lint & tests
cd backend
ruff check .
pytest -q

# Web type-check & production build
cd web
npx tsc --noEmit
npm run build

# Mobile type-check
cd mobile
npx tsc --noEmit
```
