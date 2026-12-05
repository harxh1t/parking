# SmartPark — Smart Parking Management System

A production-style, software-only **Smart Parking Management System** built as a modular monolith with TypeScript (strict mode), React, Express, PostgreSQL, Prisma, Socket.IO, and `pg-boss`.

Drivers search lots and book slots on an aerial live bay map, receive signed QR passes, pay via Razorpay (or built-in Mock mode), and join waitlists. Attendants scan QR passes at entry/exit, handle walk-ins and cash payments, and monitor/block bays in real time. Admins manage lots, floors, slots, rates, and attendants, and view analytics dashboards with CSV/PDF reports.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router, Tailwind CSS, TanStack Query, React Hook Form, Zod |
| Backend | Node.js (LTS), Express, REST API, OpenAPI / Swagger UI (`/api/docs`) |
| Database | PostgreSQL 16, Prisma ORM, raw SQL `btree_gist` exclusion constraint |
| Real-time & Jobs | Socket.IO (lot & user rooms), `pg-boss` (PostgreSQL-backed job queue, no Redis) |
| Auth & Security | `argon2`, short-lived JWT access tokens (in-memory), rotating `httpOnly` refresh cookies, Helmet, CORS, rate limiting |
| Payments & QR | Razorpay test mode + automatic Mock provider fallback, `qrcode`, `html5-qrcode` |
| Charts & Exports | Recharts, CSV export, PDFKit |
| Testing & Tooling | Vitest, Supertest, Playwright, pnpm workspaces (`shared`, `api`, `web`), ESLint, Prettier, GitHub Actions |

---

## Prerequisites

1. **Node.js** `>= 22` (`node -v`)
2. **pnpm** `>= 9`:
   ```powershell
   corepack enable
   # or: npm install -g pnpm
   ```
3. **PostgreSQL 16** (either local PostgreSQL 16 or Docker Desktop)

---

## Step-by-Step Setup & How to Run

### 1. Clone & Install Dependencies
```powershell
git clone https://github.com/harxh1t/parking.git
cd parking
pnpm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the project root:
```powershell
Copy-Item .env.example .env
```
If your PostgreSQL password is not `postgres`, update `DATABASE_URL` in `.env`:
```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/smart_parking?schema=public"
```
> **Note:** `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` can be left blank—when absent, the app automatically uses the built-in **Mock Payment Provider**.

### 3. Start PostgreSQL & Create Database
- **Option A — Docker Desktop:**
  ```powershell
  docker compose up -d
  ```
- **Option B — Local PostgreSQL 16 (Windows):**
  Ensure the `postgresql-x64-16` service is running, then create the `smart_parking` database:
  ```powershell
  & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -c "CREATE DATABASE smart_parking;"
  ```

### 4. Build Shared Package, Generate Prisma Client, Migrate & Seed
```powershell
pnpm --filter @smart-parking/shared build
pnpm --filter @smart-parking/api db:generate
pnpm db:migrate
pnpm db:seed
```
This applies all Prisma migrations (including the raw SQL `btree_gist` exclusion constraint in `apps/api/prisma/migrations/0002_booking_exclusion_constraint/migration.sql`) and seeds **5 Bengaluru parking lots** plus demo accounts for all 3 roles.

### 5. Run the Application
```powershell
pnpm dev
```
- **Frontend Web App:** `http://localhost:5173`
- **Backend REST API:** `http://localhost:4000/api/v1`
- **Swagger / OpenAPI Docs:** `http://localhost:4000/api/docs`

---

## Demo Accounts (Seed Data)

You can use the quick-fill buttons on the `/login` page or sign in manually:

| Role | Email | Password |
|---|---|---|
| **Admin (Lot Owner)** | `admin@smartpark.in` | `Admin@1234` |
| **Attendant** | `attendant@smartpark.in` | `Attendant@1234` |
| **Driver** | `driver@smartpark.in` | `Driver@1234` |

*(Drivers can also self-register on `/register`.)*

---

## Testing & Verification

```powershell
# Lint all workspaces
pnpm lint

# Typecheck all workspaces
pnpm typecheck

# Production build (shared + api + web)
pnpm build

# Run unit + PostgreSQL integration tests (requires PostgreSQL running)
pnpm test

# Run Playwright E2E tests (with pnpm dev running)
pnpm --filter @smart-parking/web exec playwright test
```

---

## Project Structure

```text
parking/
├── packages/shared/       # Shared Zod schemas, TypeScript types & domain constants
├── apps/api/              # Express modular monolith, Prisma, Socket.IO, pg-boss
│   ├── prisma/            # Schema, SQL migrations (btree_gist), seed script
│   ├── src/modules/       # auth, lots, vehicles, bookings, payments, gate, waitlist, notifications, analytics
│   └── tests/             # Vitest + Supertest unit & PostgreSQL integration tests
├── apps/web/              # React + Vite SPA, Tailwind CSS, aerial bay map, QR scanner, Recharts
│   └── e2e/               # Playwright end-to-end tests
├── docs/
│   ├── VIVA_DESIGN_DECISIONS.md
│   └── DEPLOYMENT.md
├── docker-compose.yml
└── .github/workflows/ci.yml
```

For architecture and viva defense explanations (exclusion constraints, booking state machine, integer paise, UTC/IST handling, rotating refresh tokens, and `pg-boss`), see [docs/VIVA_DESIGN_DECISIONS.md](docs/VIVA_DESIGN_DECISIONS.md).
