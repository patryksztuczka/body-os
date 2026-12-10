# Garmin workout sync uses a dedicated port and lap-button steps

**Status:** accepted, 2026-12-10.

Training sends Planned Workouts to the watch and reads back the sets the watch recorded. Both go through Garmin Connect, which Telemetry already reads. Adding the calls to the Telemetry Provider would give a read-only port, one we want to be able to swap for another source, the power to write to the User's calendar.

Training owns its own port, `WorkoutSyncProvider`. The Garmin package implements it next to the Telemetry Provider and shares one authorized session between them. Where Garmin is not configured, a layer that fails every call with `WorkoutSyncUnavailableError` takes its place, so planning and logging work without a watch.

Every step of a workout on the watch ends with the lap button, and the rep range and Load are text in the step. The User tried this on their watch and confirmed it. A step that ends by counted reps holds one rep count, while a Planned Workout has a range.

## Consequences

- The database is the source of truth. A push overwrites the copy on the watch, and an edit made in Garmin Connect is lost.
- A Planned Workout remembers a hash of what was last sent, so only a changed one is sent again. Confirming a Strength Session can change the next Load, so it marks later Planned Workouts with the same Exercises as out of date.
- The id of a workout created in Garmin Connect is saved before it is scheduled. A push that stops halfway continues with that workout and does not create a second one.
- An adapter treats deleting or unscheduling something already gone as success, because a retry repeats those calls.
- Removing a Planned Workout succeeds even when Garmin cannot be reached. Its copy then stays on the watch until the User deletes it there.
- With automatic sending on, every change to the plan pushes after it is saved, and so does the scheduled Sync. A push that fails is logged and never fails the change.
- One push runs per User at a time, under a lease in the database that expires on its own. Two at once would create the same workout twice.
- A workout that was deleted in Garmin Connect is created again when it is next updated or scheduled.
- Skipping or completing a Planned Workout takes its copy off the watch, and so does leaving the window of Days a push covers. When Garmin cannot be reached the workout keeps its Garmin ids, and the next push tries again.
- A call that creates something in Garmin Connect is never repeated after a failure, because Garmin may have created it before the answer was lost. Only an expired authorization (401), which Garmin refuses before it does any work, is followed by one more try.
- After a Sync that stored Activities, the api pulls Workout Drafts on its own. A pull that fails is logged and does not fail the Sync.
- A refusal of one workout (403 or another 4xx) does not mark the Garmin connection expired, so it cannot stop Telemetry.
- Garmin allows 50 steps in a workout, which the adapter checks before it sends one. The watch holds 25 workouts, so a push covers a rolling window of Days (14 by default).

## Considered options

- Extending the Telemetry Provider: ties a swappable read port to one vendor's calendar.
- Steps that end after a number of reps: cannot hold a rep range.
- Importing sets straight into Strength Sessions: the watch often misses the Exercise or the Load, so a Workout Draft waits for the User.
