# The phone keeps the Strength Session in progress and queues finished ones

**Status:** accepted, 2026-12-10.

A gym is often a basement without a network, and iOS may end the app between two Sets. A Strength Session in progress lived only in memory, and a finished one that could not be sent was lost with the app.

The phone keeps three things in SQLite, one database per User:

- The Exercise Catalog as last fetched, with when each Exercise was last used, so search works at once and offline.
- The Strength Session in progress, saved on every change and opened again when the app starts.
- A queue of finished Strength Sessions the api has not stored.

Finishing a Strength Session sends it. When the api cannot be reached or does not answer in 10 s, it joins the queue. The queue is sent when the phone comes back online, and again after 2 s, doubling up to about a minute, while the api fails. Queued Strength Sessions do not depend on each other, so one the api refuses stays in the queue with the reason and the next ones are sent.

A new Strength Session has no id the phone picks, so the api cannot tell a resend from a new one. Before it sends a queued one, the phone reads the Training Load of that Day and drops the queued one when a Strength Session with the same start is already there.

A Template or Planned Workout deleted before the Strength Session is sent does not block it: the phone sends it again without the missing reference, which is what deleting them after logging does.

## Consequences

- The check for a resend sees the latest 10 Strength Sessions up to the end of that week. An older one whose answer was lost could be stored twice.
- Templates, Planned Workouts and Previous Performance are not kept on the phone. Starting from a Template needs the network once after the app starts.
- The SQL stays in the mobile app, as in Nutrition ADR 0009. The store and the queue also live there, because the draft is the app's own type.

## Considered options

- An id the phone picks, as for a Food Entry (Nutrition ADR 0002): the better guard against a resend, but it changes the contract and the table. It should replace the check by start time when the contract changes next.
- Joining the queue first and sending from it every time: a Strength Session the api refuses at once would leave the screen before the User could correct it.
