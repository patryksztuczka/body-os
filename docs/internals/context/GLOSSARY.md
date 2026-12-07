# Context

What the watch cannot see. Context keeps the Check-in a User logs in a few seconds a day: what happened, how much energy they had, how sore they were, and the Drinks they mark with one tap during the day. Diagnostics reads it to explain the numbers the other contexts measured.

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

### Drinks

**Drink**:
A one-tap mark that the User drank something at a moment: a coffee, a serving of alcohol or a glass of water. It has a Drink Kind and a Drunk At and nothing else: no product, amount or calories, so it is never a [Food Entry](../nutrition/GLOSSARY.md#the-day) (Context ADR 0001).
_Avoid_: Beverage, quick log, Food Entry, Tag (a Tag has no time)
_Polski_: Szybkie wpisy

**Drink Kind**:
What a Drink was: coffee, which stands for any drink with caffeine, alcohol, one serving of any alcoholic drink, or water, one glass.
_Avoid_: Type, category, caffeine (as a kind)
_Polski_: Kawa, Alkohol, Woda

**Drunk At**:
The moment the User drank a Drink, with the UTC offset their phone had then. Its date in that offset is the Drink's Day, as with [Eaten At](../nutrition/GLOSSARY.md#the-day).
_Avoid_: Timestamp, logged at, time (alone)
_Polski_: Godzina

**Water Goal**:
How many glasses of water a day the User aims for and how many ml one glass holds. It is one setting for every Day; before the User sets it, it is 8 glasses of 250 ml.
_Avoid_: Hydration target, water target, Nutrition Goal (Nutrition's)
_Polski_: Cel na dzień, Jedna szklanka
