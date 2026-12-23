# UTM SE&AT – API Contract

Base URL (local): `http://localhost:3000`

All responses are JSON. Every response has a `success` field.
Error responses also have a `code` (for the app to check) and a `message` (for people to read):

```json
{ "success": false, "code": "SEAT_NOT_AVAILABLE", "message": "This seat is already held or booked." }
```

---

## Seat Management Subsystem

Owner: Muhammad Izdihar · Sprint 1 cards: IMP-03, IMP-04, IMP-05, TEST-02, TEST-03, TEST-04

> **Temporary (until User Management is ready):** the student is identified by `user_id`,
> sent in the JSON body for `POST` requests and as `?user_id=` for `GET` requests.
> Once login is available this will come from the logged-in user instead, and `user_id`
> will no longer be sent by the client.
>
> **GPS geofencing:** a student can hold a seat only when their device is within
> `geofence_radius` metres of the cafeteria. This is controlled by `GEOFENCE_ENABLED`
> in `.env`. Set it to `false` while developing away from campus: booking then skips
> the location check and `location_verified` is `false`.

### Seat statuses

| Status | Meaning |
|---|---|
| `available` | Free to book |
| `held` | A student has selected it and has a few minutes to confirm |
| `occupied` | Booking confirmed – a student is sitting there |
| `unavailable` | Taken out of use by an administrator |

### Booking statuses

| Status | Meaning |
|---|---|
| `held` | Seat is held, waiting for the student to confirm |
| `confirmed` | Student confirmed they are sitting at the seat |
| `cancelled` | Student cancelled the hold or booking |
| `released` | Hold expired before it was confirmed |
| `completed` | *(Sprint 2 – checkout)* |

### Booking rules

- A seat can have only **one** active hold or booking at a time.
- A student can have only **one** active hold or booking at a time.
- A hold expires after `HOLD_DURATION_MINUTES` (default **5**, set in `.env`). An expired hold becomes `released` and the seat is free again.
- A student can only confirm or cancel **their own** booking.
- When `GEOFENCE_ENABLED=true`, holding a seat requires `latitude` and `longitude` inside the cafeteria geofence.

---

### 1. Get seats of a cafeteria

`GET /api/cafeterias/:cafeteriaId/seats`

**Success – 200**

```json
{
  "success": true,
  "cafeteria": { "cafeteria_id": 1, "cafeteria_name": "Arked Meranti" },
  "summary": { "total": 12, "available": 9, "held": 1, "occupied": 1, "unavailable": 1 },
  "data": [
    { "seat_id": 1, "seat_number": "M01", "status": "held", "hold_seconds_left": 245 },
    { "seat_id": 2, "seat_number": "M02", "status": "available" },
    { "seat_id": 4, "seat_number": "M04", "status": "occupied" },
    { "seat_id": 12, "seat_number": "M12", "status": "unavailable" }
  ]
}
```

`hold_seconds_left` appears only for `held` seats.

**Errors**

| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_INPUT` | `cafeteriaId` is not a positive number |
| 404 | `CAFETERIA_NOT_FOUND` | Cafeteria does not exist or is inactive |

---

### 2. Verify location

`POST /api/cafeterias/:cafeteriaId/verify-location`

Checks whether the student is inside the cafeteria geofence. The app calls this
before showing the booking buttons. The distance is always calculated, even when
`GEOFENCE_ENABLED=false`.

**Request body**

```json
{ "latitude": 1.5586, "longitude": 103.639 }
```

**Success – 200**

```json
{
  "success": true,
  "message": "You are inside Arked Meranti.",
  "data": {
    "cafeteria_id": 1,
    "cafeteria_name": "Arked Meranti",
    "within_geofence": true,
    "distance_meters": 44,
    "geofence_radius_meters": 100,
    "geofence_enabled": true,
    "can_book": true
  }
}
```

`can_book` is `true` when the student is inside, or when the geofence is switched off.

**Errors**

| HTTP | code | When |
|---|---|---|
| 400 | `LOCATION_REQUIRED` | `latitude` or `longitude` missing |
| 400 | `INVALID_INPUT` | Bad `cafeteriaId` or coordinates out of range |
| 404 | `CAFETERIA_NOT_FOUND` | Cafeteria does not exist or is inactive |
| 409 | `GEOFENCE_NOT_CONFIGURED` | Cafeteria has no coordinates |

---

### 3. Hold a seat

`POST /api/bookings/hold`

**Request body**

```json
{
  "user_id": 1,
  "seat_id": 2,
  "latitude": 1.5582,
  "longitude": 103.639
}
```

`latitude` and `longitude` are required when `GEOFENCE_ENABLED=true`, optional when it is `false`.

**Success – 201**

```json
{
  "success": true,
  "message": "Seat held for 5 minutes. Please confirm before the time runs out.",
  "data": {
    "booking_id": 7,
    "user_id": 1,
    "seat_id": 2,
    "seat_number": "M02",
    "cafeteria_id": 1,
    "cafeteria_name": "Arked Meranti",
    "booking_status": "held",
    "location_verified": false,
    "hold_expires_at": "2026-11-24T13:22:06.000Z",
    "hold_seconds_left": 300,
    "created_at": "2026-11-24T13:17:06.000Z",
    "updated_at": "2026-11-24T13:17:06.000Z"
  }
}
```

**Errors**

| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_INPUT` | `user_id` / `seat_id` missing or not a number, or bad coordinates |
| 404 | `USER_NOT_FOUND` | User does not exist |
| 404 | `SEAT_NOT_FOUND` | Seat does not exist, or its cafeteria is inactive |
| 409 | `SEAT_NOT_AVAILABLE` | Seat is held, occupied or unavailable |
| 409 | `USER_HAS_ACTIVE_BOOKING` | The student already holds or booked another seat |
| 400 | `LOCATION_REQUIRED` | Geofence is on and no location was sent |
| 403 | `LOCATION_NOT_VERIFIED` | Geofence is on and the student is outside the cafeteria |
| 409 | `GEOFENCE_NOT_CONFIGURED` | Geofence is on and the cafeteria has no coordinates |

---

### 4. Confirm a held seat

`POST /api/bookings/:bookingId/confirm`

**Request body**

```json
{ "user_id": 1 }
```

**Success – 200** – same `data` shape as *Hold a seat*, with `"booking_status": "confirmed"`.
The seat now shows as `occupied`.

**Errors**

| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_INPUT` | Bad `bookingId` or `user_id` |
| 403 | `NOT_YOUR_BOOKING` | Booking belongs to another student |
| 404 | `BOOKING_NOT_FOUND` | Booking does not exist |
| 409 | `HOLD_EXPIRED` | The hold time ran out – hold the seat again |
| 409 | `INVALID_BOOKING_STATUS` | Booking is not `held` (already confirmed, cancelled, …) |

---

### 5. Cancel a booking

`POST /api/bookings/:bookingId/cancel`

Works for `held` and `confirmed` bookings. The seat becomes `available` again.

**Request body**

```json
{ "user_id": 1 }
```

**Success – 200** – same `data` shape, with `"booking_status": "cancelled"`.

**Errors** – same as *Confirm*, except `HOLD_EXPIRED`.

---

### 6. Get the student's current booking

`GET /api/bookings/active?user_id=1`

**Success – 200**

```json
{ "success": true, "data": { "booking_id": 7, "booking_status": "held", "...": "..." } }
```

`data` is `null` when the student has no active booking.

**Errors**

| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_INPUT` | `user_id` missing or not a number |

---

## Digital Waiting List (PB-09)

Owner: Muhammad Izdihar · Sprint 2 · Design: `docs/waiting-list-design.md`

> **Temporary:** like the booking API, the student is identified by `user_id`
> until login is ready.

### Rules

- A student can join only when the cafeteria has **no available seats**.
- One active entry per student, and not while holding or using a seat.
- Queue order is **first in, first out**.
- A freed seat is offered to the first `waiting` student and reserved for them
  for `WAITLIST_OFFER_MINUTES` (default **3**, set in `.env`).
- An unclaimed offer becomes `expired` and the seat goes to the next student.
- Claiming creates a normal seat **hold**; the student then confirms it with
  `POST /api/bookings/:bookingId/confirm`.
- A student who holds any seat is removed from the queue automatically.

### Entry statuses

| Status | Meaning |
|---|---|
| `waiting` | In the queue |
| `offered` | A seat is reserved for this student, waiting to be claimed |
| `claimed` | Offer accepted, a hold was created |
| `expired` | Offer not claimed in time |
| `cancelled` | Student left the queue |

While a seat is offered, the seat map shows it as `held`.

---

### 1. Join the waiting list

`POST /api/waitlist/join`

```json
{ "user_id": 1, "cafeteria_id": 3 }
```

**Success – 201**

```json
{
  "success": true,
  "message": "You joined the waiting list. Your position: 1.",
  "data": {
    "entry_id": 4,
    "user_id": 1,
    "cafeteria_id": 3,
    "cafeteria_name": "Arked Lestari",
    "entry_status": "waiting",
    "offered_seat_id": null,
    "offered_seat_number": null,
    "offer_expires_at": null,
    "booking_id": null,
    "queue_position": 1,
    "waiting_count": 1,
    "created_at": "2026-12-23T00:40:04.000Z",
    "updated_at": "2026-12-23T00:40:04.000Z"
  }
}
```

**Errors**

| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_INPUT` | `user_id` or `cafeteria_id` missing or not a number |
| 404 | `USER_NOT_FOUND` | User does not exist |
| 404 | `CAFETERIA_NOT_FOUND` | Cafeteria does not exist or is inactive |
| 409 | `SEATS_AVAILABLE` | The cafeteria still has free seats – book directly |
| 409 | `ALREADY_IN_WAITLIST` | The student already has an active entry |
| 409 | `USER_HAS_ACTIVE_BOOKING` | The student already holds or uses a seat |

---

### 2. My queue status

`GET /api/waitlist/me?user_id=1`

Also gives out any free seats first, so a new offer shows up here.

**Success – 200** – `data` is the active entry (`waiting` or `offered`), or `null`.

- `waiting`: includes `queue_position` and `waiting_count`.
- `offered`: includes `offered_seat_id`, `offered_seat_number` and `offer_seconds_left`.

```json
{
  "success": true,
  "data": {
    "entry_id": 4,
    "cafeteria_name": "Arked Lestari",
    "entry_status": "offered",
    "offered_seat_id": 26,
    "offered_seat_number": "L06",
    "offer_expires_at": "2026-12-23T00:43:04.000Z",
    "offer_seconds_left": 172,
    "...": "..."
  }
}
```

---

### 3. Leave the waiting list

`POST /api/waitlist/:entryId/leave`

```json
{ "user_id": 1 }
```

Works for `waiting` and `offered` entries (declining an offer).

**Success – 200** – `data` is the entry with `"entry_status": "cancelled"`.

**Errors**

| HTTP | code | When |
|---|---|---|
| 403 | `NOT_YOUR_ENTRY` | Entry belongs to another student |
| 404 | `ENTRY_NOT_FOUND` | Entry does not exist |
| 409 | `INVALID_ENTRY_STATUS` | Entry is no longer active |

---

### 4. Claim a seat offer

`POST /api/waitlist/:entryId/claim`

```json
{ "user_id": 1, "latitude": 1.5625, "longitude": 103.63 }
```

Location rules are the same as *Hold a seat* (`GEOFENCE_ENABLED`).

**Success – 201**

```json
{
  "success": true,
  "message": "Seat L06 is now held for you. Please confirm it before the time runs out.",
  "data": {
    "entry": { "entry_id": 4, "entry_status": "claimed", "booking_id": 9, "...": "..." },
    "booking": { "booking_id": 9, "seat_number": "L06", "booking_status": "held", "hold_seconds_left": 300, "...": "..." }
  }
}
```

**Errors**

| HTTP | code | When |
|---|---|---|
| 403 | `NOT_YOUR_ENTRY` | Entry belongs to another student |
| 404 | `ENTRY_NOT_FOUND` | Entry does not exist |
| 409 | `OFFER_EXPIRED` | The claim time ran out and the seat went to the next student |
| 409 | `INVALID_ENTRY_STATUS` | There is no offer to claim (still `waiting`, already claimed, …) |
| 400 / 403 | `LOCATION_REQUIRED` / `LOCATION_NOT_VERIFIED` | Geofence is on and the student is not at the cafeteria |

---

## Dining Session, Reminder & Overdue (PB-07, PB-08)

Owner: Muhammad Izdihar · Sprint 2 · Design: `docs/dining-session-design.md`

> **Temporary:** students and admins are identified by `user_id` until login
> is ready. Admin endpoints accept only users whose `role` is `admin`.

### Rules

- A dining session starts when a booking is **confirmed**.
- During a **peak period** (`peak_hour_schedules`, PB-06) the session has a time
  limit from `cafeteria_dining_settings` (default `DINING_TIME_LIMIT_MINUTES`, 30).
  Outside peak hours there is no limit.
- `reminder_minutes_before` minutes before the end, `reminder_due` becomes `true`.
- When the time is up the session becomes `overdue`. **The seat stays occupied**
  until the student checks out or staff release it.
- A seat freed by checkout or release is offered to the waiting list first.
- If `peak_hour_schedules` does not exist yet, every session is off-peak.

### Session statuses

| Status | Meaning |
|---|---|
| `active` | Student is using the seat |
| `overdue` | Time limit passed, not checked out |
| `completed` | Student checked out (or cancelled the confirmed booking) |
| `released` | Staff released the seat |

### Change to *Confirm a held seat*

`POST /api/bookings/:bookingId/confirm` now also returns the new session:

```json
{
  "success": true,
  "message": "Booking confirmed. It is peak hour, so you have 30 minutes. Enjoy your meal!",
  "data": {
    "booking_id": 7,
    "booking_status": "confirmed",
    "...": "...",
    "dining_session": {
      "is_peak_hour": true,
      "peak_period_name": "Lunch",
      "time_limit_minutes": 30
    }
  }
}
```

---

### 1. My dining session

`GET /api/dining/sessions/me?user_id=1`

**Success – 200** – `data` is the `active` or `overdue` session, or `null`.

```json
{
  "success": true,
  "data": {
    "session_id": 3,
    "booking_id": 7,
    "seat_number": "M05",
    "cafeteria_id": 1,
    "cafeteria_name": "Arked Meranti",
    "session_status": "active",
    "is_peak_hour": true,
    "peak_period_name": "Lunch",
    "time_limit_minutes": 30,
    "has_time_limit": true,
    "started_at": "2026-12-23T04:00:00.000Z",
    "ends_at": "2026-12-23T04:30:00.000Z",
    "seconds_left": 1500,
    "reminder_minutes_before": 5,
    "reminder_due": false,
    "reminder_sent_at": null,
    "overdue_at": null,
    "ended_at": null
  }
}
```

- `seconds_left` appears only when `has_time_limit` is `true` and the session is running.
- `overdue_minutes` appears only when `session_status` is `overdue`.

---

### 2. Check out

`POST /api/dining/sessions/:sessionId/checkout`

```json
{ "user_id": 1 }
```

Works for `active` and `overdue` sessions. The booking becomes `completed` and the seat `available`.

**Success – 200** – `data` is the session with `"session_status": "completed"`.

**Errors**

| HTTP | code | When |
|---|---|---|
| 403 | `NOT_YOUR_SESSION` | Session belongs to another student |
| 404 | `SESSION_NOT_FOUND` | Session does not exist |
| 409 | `INVALID_SESSION_STATUS` | Session has already ended |

---

### 3. Overdue sessions (staff)

`GET /api/admin/dining/overdue?user_id=3`
`GET /api/admin/dining/overdue?user_id=3&cafeteria_id=1`

**Success – 200**

```json
{
  "success": true,
  "count": 1,
  "data": [
    {
      "session_id": 3,
      "cafeteria_id": 1,
      "cafeteria_name": "Arked Meranti",
      "seat_id": 5,
      "seat_number": "M05",
      "user_id": 1,
      "full_name": "Test Student One",
      "student_id": "A24CS0001",
      "time_limit_minutes": 30,
      "started_at": "2026-12-23T04:00:00.000Z",
      "ends_at": "2026-12-23T04:30:00.000Z",
      "overdue_at": "2026-12-23T04:30:00.000Z",
      "overdue_minutes": 7
    }
  ]
}
```

**Errors**

| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_INPUT` | `user_id` or `cafeteria_id` not a number |
| 403 | `ADMIN_ONLY` | User is not an administrator |

---

### 4. Release a seat (staff)

`POST /api/admin/dining/sessions/:sessionId/release`

```json
{ "user_id": 3 }
```

Staff first confirm the seat is empty. Works for `active` and `overdue` sessions.
The session becomes `released` (`released_by` = admin), the booking `completed`,
the seat `available`, and the seat is offered to the waiting list.

**Success – 200**

```json
{
  "success": true,
  "message": "Seat M05 at Arked Meranti has been released.",
  "data": { "session_id": 3, "session_status": "released", "...": "..." }
}
```

**Errors**

| HTTP | code | When |
|---|---|---|
| 403 | `ADMIN_ONLY` | User is not an administrator |
| 404 | `SESSION_NOT_FOUND` | Session does not exist |
| 409 | `INVALID_SESSION_STATUS` | Session has already ended |

---

### Testing

Postman folders **TEST-06** and **TEST-07** need the test setup first:

```
database/dev/test-dining-setup.sql
```

It makes Arked Meranti a peak cafeteria all day with a 1 minute limit
(undo steps are at the bottom of that file). TC-07-06 waits 62 seconds.
