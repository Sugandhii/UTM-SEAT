# Dining Session, Reminder & Overdue – Design (DES-04)

Sprint 2 · PB-07 Dining Session & Time Limit Management · PB-08 Dining Reminder & Overdue Management
Owner: Muhammad Izdihar · Requirements: FR-16 to FR-21

## 1. Purpose

During peak hours, students may only use a seat for a limited time so that more
students can eat. The system records each dining session, shows the remaining
time, reminds the student before the time ends, and marks sessions that run
over as **overdue** so staff can follow up.

## 2. Rules

| Rule | Detail |
|---|---|
| When does a session start? | When the student **confirms** a booking (Sprint 1 flow). |
| When is there a time limit? | Only during a **peak period** of that cafeteria (peak hours are managed by PB-06, table `peak_hour_schedules`). Outside peak hours the session has no limit. |
| How long is the limit? | Set per cafeteria in `cafeteria_dining_settings.dining_time_limit_minutes` (FR-15). Default: `DINING_TIME_LIMIT_MINUTES` in `.env`, 30 minutes. |
| Remaining time | The student sees a countdown (FR-17). |
| Reminder | `reminder_minutes_before` minutes before the end (default 5), the student is reminded (FR-18). |
| Overdue | When the time is up the session becomes `overdue` (FR-19). **The seat is not released automatically.** |
| Releasing the seat | The student checks out, or a staff member confirms the seat is empty and releases it (FR-20, FR-21). A released seat goes to the waiting list first. |

## 3. Session statuses

```mermaid
stateDiagram-v2
    [*] --> active: booking confirmed
    active --> overdue: time limit reached\n(peak hours only)
    active --> completed: student checks out
    overdue --> completed: student checks out
    active --> released: staff releases the seat
    overdue --> released: staff releases the seat
    completed --> [*]
    released --> [*]
```

| Status | Meaning |
|---|---|
| `active` | Student is using the seat |
| `overdue` | Time limit passed, student has not checked out yet |
| `completed` | Student checked out |
| `released` | Staff released the seat |

## 4. Flow

```mermaid
flowchart TD
    A[Student confirms seat] --> B{Peak period now?}
    B -- No --> C[Session with no time limit]
    B -- Yes --> D[Session with time limit\nends_at = now + limit]
    D --> E[Countdown shown]
    E --> F{Reminder time reached?}
    F -- Yes --> G[Reminder shown]
    G --> H{Time up?}
    H -- Yes --> I[Session marked OVERDUE\nseat stays occupied]
    I --> J[Admin sees overdue list]
    J --> K[Staff checks seat is empty\nand releases it]
    C --> L[Student checks out]
    E --> L
    I --> L
    K --> M[Seat free → offered to waiting list]
    L --> M
```

## 5. Database

**`cafeteria_dining_settings`** – one row per cafeteria (FR-15):

| Column | Type | Notes |
|---|---|---|
| `cafeteria_id` | INT, PK, FK → cafeterias | |
| `dining_time_limit_minutes` | INT | Limit during peak hours |
| `reminder_minutes_before` | INT | When to remind the student |

**`dining_sessions`** – one row per confirmed booking (FR-16):

| Column | Type | Notes |
|---|---|---|
| `session_id` | INT, PK | |
| `booking_id` | INT, FK → bookings, unique | |
| `user_id`, `seat_id`, `cafeteria_id` | INT, FK | |
| `is_peak_hour` | BOOLEAN | Was the session started in a peak period? |
| `peak_period_name` | VARCHAR, NULL | e.g. "Lunch" |
| `time_limit_minutes` | INT, NULL | NULL = no limit |
| `started_at`, `ends_at` | DATETIME | `ends_at` NULL when there is no limit |
| `reminder_sent_at` | DATETIME, NULL | When the reminder was first shown |
| `session_status` | ENUM | `active`, `overdue`, `completed`, `released` |
| `overdue_at`, `ended_at` | DATETIME, NULL | |
| `released_by` | INT, FK → users, NULL | Staff member who released the seat |

## 6. API (planned)

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/dining/sessions/me` | Student's current session and remaining time |
| POST | `/api/dining/sessions/:sessionId/checkout` | Student leaves the seat |
| GET | `/api/admin/dining/overdue` | Overdue sessions for staff (FR-20) |
| POST | `/api/admin/dining/sessions/:sessionId/release` | Staff releases the seat (FR-21) |

## 7. Dependency on PB-06 (peak hours)

Peak periods come from `peak_hour_schedules`, created by the Peak-Hour Schedule
module (Achmad). Until that branch is merged, the table may not exist: the
dining code then treats every time as **off-peak** (no limit) instead of failing.

For testing, `database/dev/test-dining-setup.sql` creates the same table and
makes Arked Meranti a peak cafeteria all day with a short limit.
