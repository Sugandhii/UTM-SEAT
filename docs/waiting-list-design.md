# Digital Waiting List – Design (DES-05)

Sprint 2 · PB-09 Digital Waiting List for Seats · Owner: Muhammad Izdihar
Requirements: FR-22, FR-23, FR-24, FR-25

## 1. Purpose

When every seat in a cafeteria is taken, a student can join a digital
waiting list for that cafeteria instead of walking around looking for a seat.
When a seat becomes free, it is offered to the next student in the queue.

The waiting list is used **only** to allocate cafeteria seats.

## 2. Rules

| Rule | Detail |
|---|---|
| When can a student join? | Only when the cafeteria has **no available seats** (FR-22). If seats are free, the student books directly. |
| One entry per student | A student can be in only one active waiting list, and cannot join while holding or using a seat. |
| Queue order | **First in, first out (FIFO)**: whoever joined first is offered a seat first (FR-23). |
| Seat offer | When a seat becomes free, it is offered to the first student who is `waiting` (FR-24). The seat is reserved for that student during the offer. |
| Claim period | The student must claim the offer within a set time (`WAITLIST_OFFER_MINUTES`, default 3 minutes). |
| Unclaimed offer | The offer expires and the seat is offered to the next student in the queue (FR-25). |
| Claiming | Claiming creates a normal seat **hold**. The student then confirms the seat as usual (Sprint 1 flow). |
| Leaving | A student can leave the waiting list at any time. |

## 3. Entry statuses

```mermaid
stateDiagram-v2
    [*] --> waiting: student joins
    waiting --> offered: a seat becomes free\n(first in queue)
    waiting --> cancelled: student leaves
    offered --> claimed: student claims in time
    offered --> expired: claim time runs out
    offered --> cancelled: student leaves
    claimed --> [*]
    expired --> [*]
    cancelled --> [*]
```

| Status | Meaning |
|---|---|
| `waiting` | In the queue, waiting for a seat |
| `offered` | A seat is reserved for this student, waiting for them to claim it |
| `claimed` | Student accepted the seat (a hold was created) |
| `expired` | Student did not claim the offer in time |
| `cancelled` | Student left the waiting list |

`waiting` and `offered` are **active** statuses. The others are final.

## 4. Flow

```mermaid
flowchart TD
    A[Student opens cafeteria] --> B{Any seat available?}
    B -- Yes --> C[Book a seat normally]
    B -- No --> D[Join waiting list]
    D --> E[See queue position]
    E --> F{Seat becomes free?}
    F -- No --> E
    F -- Yes, student is first --> G[Seat offered to student\ncountdown starts]
    G --> H{Claimed in time?}
    H -- Yes --> I[Seat held for student\nconfirm as usual]
    H -- No --> J[Offer expires]
    J --> K[Seat offered to next student]
```

## 5. Database

New table `waiting_list_entries`:

| Column | Type | Notes |
|---|---|---|
| `entry_id` | INT, PK, auto increment | Also gives the FIFO order |
| `user_id` | INT, FK → users | Student in the queue |
| `cafeteria_id` | INT, FK → cafeterias | Cafeteria they are waiting for |
| `entry_status` | ENUM | `waiting`, `offered`, `claimed`, `expired`, `cancelled` |
| `offered_seat_id` | INT, FK → seats, NULL | Seat reserved during an offer |
| `offer_expires_at` | DATETIME, NULL | End of the claim period |
| `booking_id` | INT, FK → bookings, NULL | Hold created when the offer is claimed |
| `created_at`, `updated_at` | TIMESTAMP | |

## 6. API (planned)

| Method | Endpoint | Purpose | Day |
|---|---|---|---|
| POST | `/api/waitlist/join` | Join the waiting list of a cafeteria | 1 |
| GET | `/api/waitlist/me` | Current entry and queue position | 1 |
| POST | `/api/waitlist/:entryId/leave` | Leave the waiting list | 1 |
| POST | `/api/waitlist/:entryId/claim` | Claim a seat offer | 2 |

## 7. Notifications

The frontend is a Bootstrap web page, so offers are shown **inside the page**:
the page checks `/api/waitlist/me` every few seconds and shows a banner with a
countdown when a seat is offered.