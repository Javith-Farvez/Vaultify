# Vaultify – Production Deployment Guide

Vaultify uses a split cloud architecture separating the static React/Vite SPA from the blind Node.js/Express API and managed PostgreSQL database:

- **Frontend:** Vercel (`frontend/vercel.json`)
- **Backend API:** Render (`render.yaml`) or Railway (`backend/Dockerfile`)
- **Database:** Neon PostgreSQL or Supabase PostgreSQL (`sslmode=require`)

---

## 1. Database Setup (Neon or Supabase PostgreSQL)

1. Provision a PostgreSQL 16+ database with TLS enforced (`?sslmode=require`).
2. Copy the direct/pooled connection string into `DATABASE_URL`.
3. Validate schema and apply production migrations from `backend/`:

```bash
cd backend
npx prisma validate
npx prisma generate
npx prisma migrate deploy
```

> **Never run `prisma migrate reset` or `prisma db push --force-reset` against production.**

---

## 2. Backend Deployment (Render or Railway)

### Option A: Render Blueprint (`render.yaml`)
1. Connect the GitHub repository to Render and select `render.yaml`.
2. Provide secret environment variables in the Render dashboard (see `.env.production.example`):
   - `NODE_ENV=production`
   - `PORT=5000`
   - `DATABASE_URL=<Neon/Supabase URL with sslmode=require>`
   - `FRONTEND_URL=https://<your-vercel-domain>`
   - `COOKIE_SAME_SITE=lax` *(use `none` only if frontend & backend are on separate domains over HTTPS)*
   - `SESSION_SECRET`, `AUTH_PROTOCOL_SECRET`, `TOTP_ENCRYPTION_KEY` *(generate each with `openssl rand -hex 32`)*
3. Build command: `npm install && npx prisma generate && npm run build`
4. Start command: `npx prisma migrate deploy && npm start`
5. Health check path: `/api/health`

### Option B: Railway / Docker (`backend/Dockerfile`)
1. Point service root to `backend/` (uses `backend/Dockerfile` running as non-root `USER node`).
2. Set the same environment variables in Railway Variables.
3. Verify `GET https://<backend-domain>/api/health` returns `200 OK`:
   ```json
   { "success": true, "message": "Vaultify API is running", "version": "1.0.0" }
   ```

---

## 3. Frontend Deployment (Vercel)

1. Import the repository in Vercel and set **Root Directory** to `frontend`.
2. Framework preset: **Vite** (`frontend/vercel.json` handles SPA rewrites and security headers).
3. Configure Environment Variable:
   - `VITE_API_BASE_URL=https://<your-backend-domain>/api`
4. Deploy. Production builds strip source maps (`sourcemap: false`), exclude `/crypto-demo`, and contain zero `localhost` URLs.

---

## 4. Custom Domain, HTTPS & Cookie Guidance

- **Recommended First-Party Setup:** Host `vaultify.example.com` (frontend) and `api.vaultify.example.com` (backend), or rewrite `/api/*` via a reverse proxy on the same site. This preserves strict `SameSite=Lax` first-party `HttpOnly; Secure` session cookies despite third-party cookie restrictions.
- **Cross-Site Fallback:** If hosting frontend (`*.vercel.app`) and backend (`*.onrender.com`) on different eTLD+1 domains, set `COOKIE_SAME_SITE=none` (requires HTTPS) and exact `FRONTEND_URL=https://<your-app>.vercel.app`.
- **HTTPS Enforcement:** When `NODE_ENV=production`, Express enforces `trust proxy = 1` and rejects plain HTTP API traffic (except internal `/api/health` platform probes) with `403 HTTPS_REQUIRED`.

---

## 5. Local Docker Compose Stack

```bash
cp .env.production.example .env
# Populate real secrets in .env (never commit .env)
docker compose up --build -d
```
