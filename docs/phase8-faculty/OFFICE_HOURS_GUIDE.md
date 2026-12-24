# Office Hours Scheduler Guide — Module 4

## Architecture & Timezone Handling

- Slots (`office_hour_slots`) and bookings (`office_hour_bookings`) store timestamps in timezone-aware PostgreSQL `TIMESTAMPTZ` columns.
- Display timezone defaults to `process.env.APP_TIMEZONE || 'Asia/Kolkata'`, validated via `Intl.DateTimeFormat`. Each slot stores its own `timezone`.
- Every confirmed booking generates a stable, calendar-ready event UID (`skillbridge-oh-<bookingId>@skillbridge.local`) returned under `booking.calendarEvent`:
  - `uid`, `summary`, `startsAt`, `endsAt`, `timezone`, `meetingUrl`, `status`.
- **Module 6 boundary:** No general-purpose iCal `.ics` subscription connector is implemented in Module 4; `calendar_event_uid` and `TIMESTAMPTZ` metadata keep the schema directly ready for Module 6.

## Concurrency & Double-Booking Prevention

All booking mutations run inside explicit PostgreSQL transactions with **sequential `await`** calls (no overlapping `Promise.all` on transaction clients):

1. **Per-faculty advisory transaction lock:**
   ```sql
   SELECT pg_advisory_xact_lock(hashtext('office_hours_faculty:' || $facultyId));
   ```
   Serializes concurrent slot creation, bookings, cancellations, and reschedules for the same faculty member.
2. **Row-level locking:** `SELECT ... FROM office_hour_slots WHERE id = $1 FOR UPDATE` prevents stale seat-count reads.
3. **Server-side guards executed inside the lock:**
   - Authorized college check (`college_enrollments` approved OR `faculty_student_assignments` active) → `403`.
   - `is_blocked === true` or `status IN ('cancelled', 'completed')` → `409`.
   - `starts_at <= NOW()` (expired/past slot) → `409`.
   - Duplicate active booking by the same student on the same slot → `409`.
   - Live active count `>= capacity` → `409`.
   - Student overlapping active booking window → `409`.
   - Faculty overlapping active booking across slots (when `capacity === 1`) → `409`.
4. **Atomic seat bookkeeping:** Updates `booked_count` from live `COUNT(*)` and switches slot `status` between `'open'` and `'full'`.
5. **Deadlock-free rescheduling:** `rescheduleOfficeHourBooking` acquires advisory locks for `[oldFacultyId, newFacultyId]` in sorted order, checks overlap & capacity on the target slot, cancels the old booking, reopens the old slot if future and unblocked, inserts the new booking with a fresh `calendar_event_uid`, and updates the new slot count atomically.

## Notifications

Booking creation, cancellation, slot blocking/cancellation, rescheduling, and completion emit non-blocking notifications via `dispatchPlacementNotification(..., category: 'mentoring')`. In-app rows persist in `notifications`, and BullMQ email jobs are queued **only** when `SMTP_HOST` is configured so no false "email sent" state is ever recorded.
