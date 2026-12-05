# Key Design Decisions (Viva Reference)

## 1. Preventing Double-Booking Under Concurrency
Instead of relying solely on application-level `SELECT ...` checks (which suffer from race conditions under simultaneous requests), we enforce a **PostgreSQL GiST exclusion constraint** in `apps/api/prisma/migrations/0002_booking_exclusion_constraint/migration.sql`:
```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap_active"
  EXCLUDE USING gist (
    "slot_id" WITH =,
    tstzrange("start_time", "end_time", '[)') WITH &&
  )
  WHERE ("status" IN ('PENDING_PAYMENT', 'RESERVED', 'CHECKED_IN', 'OVERSTAYED'));
```
- **Half-open ranges `[)`** allow a booking ending at `12:00` and the next starting at `12:00` without conflict.
- **Partial `WHERE` clause** ensures `COMPLETED`, `CANCELLED`, and `EXPIRED` bookings never block future reservations.
- If two concurrent requests target the same slot and overlapping window, PostgreSQL commits one and rejects the other with SQLSTATE `23P01`, which our service translates to HTTP `409 Conflict`.

## 2. Single Booking State Machine
All status transitions pass through `transitionBookingState()` in `apps/api/src/modules/bookings/stateMachine.ts`. It validates allowed transitions, rejects invalid/terminal transitions, and writes an immutable audit row to `booking_state_history`.

## 3. Physical Occupancy & Overstay Conflict Resolution
A `CHECKED_IN` or `OVERSTAYED` vehicle physically occupies its slot even past `endTime`. Our `resolvePhysicalOccupancyConflicts()` service checks upcoming `RESERVED` bookings on that slot:
1. Moves the upcoming booking to a free compatible slot in the same lot and notifies the driver.
2. If none exists, cancels the upcoming booking with a **100% refund** and notifies the driver.

## 4. Money & Timezone Integrity
- **Money:** Calculated server-side and stored as **integer paise** (`100 paise = ₹1`) to eliminate IEEE-754 floating-point rounding bugs.
- **Time:** Stored in PostgreSQL as `timestamptz` (**UTC**) and formatted in **Asia/Kolkata (IST)** on the UI and in CSV/PDF reports.

## 5. Auth, Refresh Rotation & Signed QR
- **Access tokens** are short-lived JWTs stored **in memory** on the frontend (never `localStorage`, preventing XSS token theft).
- **Refresh tokens** are opaque random strings stored as SHA-256 hashes in PostgreSQL and sent in `httpOnly` cookies, with **rotation and reuse detection** (presenting a revoked token revokes all tokens for that user).
- **QR Passes** contain a signed JWT (`bookingId`, `lotId`, `qrJti`) with **zero personal data**; `entryUsedAt` and `exitUsedAt` enforce single-use entry and single-use exit.

## 6. Background Jobs Without Redis (`pg-boss`)
Using `pg-boss` lets us run reliable, retry-safe scheduled jobs (5-min payment hold expiry, 15-min no-show release, expiring-soon alerts, overstay detection, and 10-min waitlist offer cascades) directly on PostgreSQL, keeping the modular monolith simple to deploy.
