# The Exercise Catalog uses Garmin's taxonomy and matches watch sets in two stages

**Status:** accepted, 2026-12-10.

The watch names an exercise by a Garmin category and name, such as `SQUAT` and `BARBELL_BACK_SQUAT`. The first catalog had 22 Exercises and no link to those names, so a recorded set could not be tied to an Exercise and a Planned Workout could not name one on the watch.

The built-in catalog now holds Garmin's whole list with its Polish and English names, 1,814 Exercises in all. The 22 original Exercises kept their ids and names, so nothing logged before changed, and 21 of them got a Garmin category and name.

A set from the watch is matched in two stages. The first is the Planned Workout it was recorded for: the one the watch followed or, when it followed none, the only one planned that Day. The step the watch was on names the planned Exercise; without a step, planned Exercises with the same category and name are taken in order. Either way the category and name must agree with the plan. This keeps apart two Exercises that share a Garmin name.

The second stage looks outside the plan. The User's Exercise Alias for that category and name wins. Otherwise the Exercise with exactly that category and name is taken, the User's own before a built-in one. Anything else stays unmatched in the Workout Draft for the User to resolve, and their answer can be saved as an Exercise Alias.

## Consequences

- One Garmin category and name belongs to at most one built-in Exercise. A User's own Exercise may reuse it and then takes precedence.
- The Garmin category and name of a built-in Exercise cannot be changed or filled in, because every User shares it. A User who disagrees saves an Exercise Alias or makes their own Exercise.
- A category without a name is matched only through an Exercise Alias.
- A list of the catalog is long, so a client has to search it or start from the popular and favourite Exercises.

## Considered options

- Keeping a small catalog and a separate mapping table: every new exercise on the watch would need a mapping before its first set could be read.
- Guessing the closest name: a wrong match silently corrupts the e1RM of two Exercises.
