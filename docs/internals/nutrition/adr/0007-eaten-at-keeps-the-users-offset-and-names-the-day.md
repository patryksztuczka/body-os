# Eaten At keeps the User's UTC offset, and its local date is the Food Entry's Day

**Status:** accepted, 2026-12-06.

A Food Entry has to show "19:30" on the phone, default its Meal from the hour, belong to the User's Day, and later be compared with the Night's sleep onset, which Telemetry stores as an instant in UTC. The api knows no time zone for the User: other contracts default "today" to UTC. A bare local time on a Day ("19:30" on 2026-12-06) is enough for the screen but cannot be compared with an instant. A bare instant compares well, but the api cannot tell which Day or Meal it falls in without the zone.

Eaten At is an instant with the UTC offset the phone had when the User ate, sent as ISO 8601 such as `2026-12-06T19:30:00+01:00` and stored as a `timestamptz` plus the offset in minutes. Its date in that offset is the Food Entry's Day, and its hour in that offset picks the default Meal: Breakfast from 04:00, Lunch from 11:00, Dinner from 16:00, Snack from 22:00. Moving an entry to another time can move it to another Day. Moving a whole Meal keeps the gaps between its entries and refuses a time that would push one of them off the Day. When the caller leaves Eaten At out, it is now in UTC, as "today" is elsewhere in the api.

## Consequences

- Diagnostics compares a Food Entry with a Night as two instants. The late-meal rule needs no zone of its own.
- A Day can hold entries with two offsets, after a flight or on the night clocks change. Each shows the time the User saw then.
- An assistant that does not send the User's offset logs in UTC, and near midnight the entry can land on the wrong Day. The contract tells it to send the offset.

## Considered options

- A local time on a Day: the screen and the default Meal work, but the late-meal rule cannot line it up with sleep onset.
- A time zone stored on the User: the phone knows its zone better than a setting the User forgets to change when travelling, and no other context keeps one.
- An instant in UTC only: needs a zone to show the time, pick the Meal and name the Day.
