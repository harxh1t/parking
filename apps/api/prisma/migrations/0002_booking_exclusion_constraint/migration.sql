-- Enable btree_gist for exclusion constraints combining scalar (=) and range (&&) operators
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Prevent overlapping active bookings on the same slot using half-open [start_time, end_time) ranges
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap_active"
  EXCLUDE USING gist (
    "slot_id" WITH =,
    tstzrange("start_time", "end_time", '[)') WITH &&
  )
  WHERE ("status" IN ('PENDING_PAYMENT', 'RESERVED', 'CHECKED_IN', 'OVERSTAYED'));
