# TeleRelay

TeleRelay is a Node.js, TypeScript, Next.js (App Router), React, Tailwind CSS, and MySQL platform for managing Telegram accounts via official MTProto (`@mtcute/node`), extracting member IDs into strict single-column `Id` CSV files, and inviting eligible members with rate controls, FloodWait protection, and AES-256-GCM encrypted session storage.

---

## 1. Environment URLs (`.env`)

Configure `APP_URL` and `GOOGLE_CALLBACK_URL` in your `.env` file depending on the environment:

### Development / AI Studio Preview
```env
APP_URL=https://ais-dev-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app
GOOGLE_CALLBACK_URL=https://ais-dev-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app/api/auth/google/callback
TRUST_PROXY=1
```

### Shared Preview URL (AI Studio)
```env
APP_URL=https://ais-pre-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app
GOOGLE_CALLBACK_URL=https://ais-pre-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app/api/auth/google/callback
TRUST_PROXY=1
```

### Production (AlwaysData / Custom Domain)
```env
NODE_ENV=production
APP_URL=https://your-domain.alwaysdata.net
GOOGLE_CALLBACK_URL=https://your-domain.alwaysdata.net/api/auth/google/callback
TRUST_PROXY=1
```

### Full `.env` Variable Reference (see `.env.example`)
```env
NODE_ENV=production

DATABASE_HOST=mysql-youraccount.alwaysdata.net
DATABASE_PORT=3306
DATABASE_USER=your_mysql_user
DATABASE_NAME=your_mysql_db
DATABASE_PASSWORD=your_mysql_password

GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=https://your-domain.alwaysdata.net/api/auth/google/callback

ADMIN_EMAIL=admin@yourdomain.com

SMTP_HOST=smtp-youraccount.alwaysdata.net
SMTP_PORT=587
SMTP_USER=your_smtp_user
SMTP_PASS=your_smtp_password
SMTP_FROM=noreply@yourdomain.com

TELEGRAM_API_ID=12345678
TELEGRAM_API_HASH=your_telegram_api_hash
TELEGRAM_MTPROTO_TIMEOUT_MS=10000

# Optional Telegram Bot API variables from .env.example
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=

# Generate 32+ random bytes (64 hex chars)
SESSION_SECRET=
ENCRYPTION_KEY=
# Optional for key rotation:
# ENCRYPTION_KEY_PREVIOUS=

APP_URL=https://your-domain.alwaysdata.net
TRUST_PROXY=1
```

Generate `SESSION_SECRET` and `ENCRYPTION_KEY` locally with:
```bash
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'));"
```

---

## 2. User Authentication (Email/Password & Google OAuth 2.0)

TeleRelay supports standard user registration and sign-in via **Email & Password** (`scrypt` salted password hashing stored in MySQL `users.password_hash`) as well as **Google OAuth 2.0** (`google-auth-library`), strictly assigning `role = 'user'`. Neither method ever grants admin permissions; administrators authenticate separately via `/login-admin` using a single-use SMTP magic link sent only to `ADMIN_EMAIL`.

### Application Auth Endpoints
- **Register (Email & Password)**: `POST /api/auth/register`
- **Sign In (Email & Password)**: `POST /api/auth/login`
- **Initiate Google Sign-In**: `GET /api/auth/google`
- **Google OAuth Callback**: `GET /api/auth/google/callback`
- **Current Session Info**: `GET /api/auth/me`
- **Logout**: `POST /api/auth/logout`

### Google Cloud Console Configuration
1. Open [Google Cloud Console](https://console.cloud.google.com/) -> **APIs & Services** -> **Credentials**.
2. Configure the **OAuth consent screen** with scopes:
   - `openid`
   - `email`
   - `profile`
3. Create an **OAuth 2.0 Client ID** of type **Web application**.
4. Add **Authorized JavaScript origins**:
   - `https://ais-dev-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app`
   - `https://ais-pre-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app`
   - `https://your-domain.alwaysdata.net` (your production domain)
5. Add **Authorized redirect URIs**:
   - `https://ais-dev-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app/api/auth/google/callback`
   - `https://ais-pre-ptdikkn4erz6qok5453kgg-645875021006.europe-west3.run.app/api/auth/google/callback`
   - `https://your-domain.alwaysdata.net/api/auth/google/callback`
6. Copy the generated Client ID and Client Secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and ensure `SESSION_SECRET` and MySQL (`DATABASE_*`) are configured so OAuth state signing and user session creation succeed.

*(Note: If `GOOGLE_CALLBACK_URL` is omitted, `services/auth.service.ts` automatically falls back to `${APP_URL}/api/auth/google/callback`.)*

---

## 3. Build, Test & Run Instructions

### Prerequisites
- **Node.js 22.18+** (tested on `v22.23.5` for native TypeScript execution of `node server.ts`; for Node 20, run with `npx tsx server.ts`).
- **MySQL 8.0+** or **MariaDB 10.6+**.
- Telegram API credentials (`TELEGRAM_API_ID`, `TELEGRAM_API_HASH`) from `https://my.telegram.org/apps`.
- SMTP credentials for admin magic-link delivery.

### Install Dependencies
```bash
npm install
```

### Database Setup
Run the initial migration against your MySQL database (the app also checks/creates missing tables at startup if `CREATE` privileges are granted):
```bash
mysql -h <DATABASE_HOST> -u <DATABASE_USER> -p <DATABASE_NAME> < migrations/001_init.sql
```

### Verify Build, Lint & Unit Tests
```bash
# TypeScript + Next.js production build
npm run build

# ESLint check
npm run lint

# Security, crypto, and CSV unit tests (15 tests)
npx tsx --test lib/crypto.test.ts lib/csv.test.ts lib/security.test.ts
```

### Run the Server
- **Development**:
  ```bash
  npm run dev
  ```
- **Production (AlwaysData / custom Node HTTP server)**:
  ```bash
  npm run build
  npm start
  ```
  `server.ts` reads `process.env.PORT` (default `3000`), binds to `0.0.0.0`, initializes MySQL schema checks, recovers interrupted background jobs, applies `helmet` + proxy trust headers, and serves Next.js.

*(See `DEPLOYMENT.md` for step-by-step AlwaysData panel instructions.)*

---

## 4. Known Errors, Limitations & Current Project Issues

1. **Unconfigured Environment Variables in Default Preview Sandbox**:
   - Out of the box (without a populated `.env`), MySQL (`DATABASE_*`), Google OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), SMTP (`SMTP_*`), Telegram MTProto (`TELEGRAM_API_ID`, `TELEGRAM_API_HASH`), `ADMIN_EMAIL`, `SESSION_SECRET`, and `ENCRYPTION_KEY` are unset.
   - Consequently:
     - `GET /api/health` returns `status: "degraded"` (`configured: false`) until environment variables are supplied.
     - Clicking **Sign in with Google** redirects to `/?auth_error=oauth_not_configured` and displays `"إعدادات Google OAuth غير مكتملة على الخادم حاليًا."`.
     - Admin magic-link emails and Telegram MTProto operations remain inactive until those credentials are set.

2. **No Local MySQL Instance Inside Preview Container**:
   - The preview container does not have `mysql`/`mysqld` installed locally. Authenticated end-to-end flows that persist to MySQL (Google OAuth callback user creation, `/dashboard`, `/admin`, Telegram session encryption storage, extraction/invitation jobs) require connecting an external or AlwaysData MySQL database.

3. **Live MTProto & Google OAuth Flows Not Executed Live Without Credentials**:
   - Cryptography (`AES-256-GCM`), single-column CSV validation/generation, CSRF/SSRF/rate-limit security logic, `next build`, `eslint`, landing/admin-login rendering, auth route guards, and dark-mode hydration were verified directly. Live Telegram MTProto flows (`sendCode`, `signIn`, `checkPassword`, `iterChatMembers`, `addChatMembers`), live Google OAuth token exchange, and live SMTP email delivery have not been executed against live third-party servers because no live credentials were provided.

4. **Node.js Version Requirement for `npm start` (`node server.ts`)**:
   - `package.json` defines `"start": "node server.ts"`, which uses Node.js 22's built-in TypeScript stripping (verified on Node `v22.23.5`).
   - Running `node server.ts` on Node 20 or earlier will fail; select Node 22+ on AlwaysData or launch with `npx tsx server.ts`.
   - When executing `node server.ts` directly, Node prints a non-fatal `MODULE_TYPELESS_PACKAGE_JSON` warning because `"type": "module"` is not set in `package.json`.

5. **Single-Instance In-Memory SSE & Rate Limiting**:
   - Live job progress streams (`services/sse.service.ts`), rate-limiting buckets (`lib/security.ts`), and background worker `AbortController` handles (`services/extraction.service.ts`, `services/invitation.service.ts`) run in-process inside a single Node.js instance.
   - Multi-process/clustered deployments without sticky sessions or an external message broker (e.g., Redis) would split SSE events and rate-limit state across workers. On server restart, `server.ts` automatically marks interrupted `running`/`pending` jobs as `stopped`.

6. **Non-Blocking ESLint Warnings (`@next/next/no-img-element`)**:
   - `npm run lint` passes with `0` errors and `2` warnings in `components/dashboard/ExtractIdsPanel.tsx` and `components/dashboard/AddMembersPanel.tsx` for using `<img>` on inline base64 `data:image/jpeg;base64,...` Telegram chat avatars (where Next.js `<Image>` optimization does not apply without `unoptimized`).
