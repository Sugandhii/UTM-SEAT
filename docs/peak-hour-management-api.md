# Peak-Hour Management API

Project: UTM SE&AT
Subsystem: Cafeteria Information
Product Backlog: PB-06
Developer: Achmad Sugandhi

## Base URL

http://localhost:3000/api

## Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | /cafeterias/:id/peak-hours | Get active schedules for students |
| GET | /cafeterias/:id/peak-hours/manage | Get all schedules for management |
| POST | /cafeterias/:id/peak-hours | Create a schedule |
| PUT | /cafeterias/:id/peak-hours/:peakHourId | Update a schedule |
| PATCH | /cafeterias/:id/peak-hours/:peakHourId/status | Activate or deactivate a schedule |

## Schedule Request Fields

- day_of_week: Integer, 1=Monday to 7=Sunday
- period_name: String, maximum 50 characters
- start_time: Time in HH:mm format
- end_time: Time in HH:mm format
- description: Optional string, maximum 255 characters
- is_active: Boolean

## Business Rules

1. End time must be later than start time.
2. Duplicate cafeteria, day and period name combinations are not allowed.
3. Active schedules on the same cafeteria and day cannot overlap.
4. Inactive schedules remain visible in management.
5. Student view only displays active schedules.
6. Deactivation preserves the schedule record.

## Example: Create Schedule

POST /cafeterias/1/peak-hours

{
  "day_of_week": 3,
  "period_name": "Morning Peak",
  "start_time": "09:30",
  "end_time": "11:00",
  "description": "Morning peak period",
  "is_active": true
}

## Example: Update Schedule

PUT /cafeterias/1/peak-hours/2

{
  "day_of_week": 2,
  "period_name": "Afternoon Peak",
  "start_time": "15:30",
  "end_time": "17:00",
  "description": "Updated schedule",
  "is_active": true
}

## Example: Change Schedule Status

PATCH /cafeterias/1/peak-hours/2/status

{
  "is_active": false
}

## Testing Evidence

- GET management: Passed
- GET student schedules: Passed
- POST create: Passed
- PUT update: Passed
- PATCH deactivate: Passed
- PATCH activate: Passed
- Invalid time validation: Passed
- Duplicate schedule validation: Passed
- Overlapping schedule validation: Passed
- Reactivation conflict validation: Passed

## Security Note

Management endpoints are currently under local development
and still require Admin authentication and authorization middleware
before production deployment.