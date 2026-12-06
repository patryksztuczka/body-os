# Context

What the watch cannot see. Context keeps the Check-in a User logs in a few seconds a day: what happened, how much energy they had, how sore they were. Diagnostics reads it to explain the numbers the other contexts measured.

## Language

**Day**:
A Check-in describes one Day, so a Tag on Monday lines up with Tuesday's Night. Telemetry owns the [Day and the Night](../telemetry/GLOSSARY.md#days-and-activities).

**Check-in**:
The User's short record of one Day: its Tags, Energy, Soreness and a Note, each of them optional. A Day has at most one Check-in, and logging again changes it.
_Avoid_: Journal, diary, log, entry, survey
_Polski_: Check-in

**Tag**:
A one-tap label for something that happened on a Day and may show in the Night after it, such as a late dinner, caffeine in the afternoon, alcohol, work stress, a sauna or screens before bed. A Tag belongs to the Day it happened on, even when the User taps it the next morning. Six Tags are built in (`późna kolacja`, `kofeina >15:00`, `alkohol`, `stres praca`, `sauna`, `ekrany`); a User may log any other, and it is offered alongside the built-in ones from then on.
_Avoid_: Habit, factor, event, label, trigger
_Polski_: Tag

**Energy**:
How much energy the User says they had on a Day, from 1 (lowest) to 5 (highest).
_Avoid_: Mood, vitality, readiness, wellbeing
_Polski_: Energia

**Soreness**:
How sore the User's muscles felt on a Day, from 1 (not sore) to 5 (very sore).
_Avoid_: DOMS, pain, fatigue, recovery
_Polski_: Bolesność

**Note**:
A short line of free text in a Check-in, for what no Tag covers.
_Avoid_: Comment, description, journal entry
_Polski_: Notatka
