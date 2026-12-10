# Training

The gym. Training keeps the Exercise Catalog, the Templates the User trains from and the workouts they plan and every Set they log, and derives e1RM and Weekly Volume from those Sets.

## Language

### Plans

**Exercise**:
A movement the User can log Sets of, such as a back squat, with the Muscle Groups it trains.
_Avoid_: Lift, movement, drill, Activity (Telemetry's word)
_Polski_: Ćwiczenie

**Exercise Catalog**:
Every Exercise the User can pick from.
_Avoid_: Library, exercise database, list
_Polski_: Katalog ćwiczeń

**Muscle Group**:
A part of the body Training counts volume for, such as the chest or the quadriceps.
_Avoid_: Muscle, body part, Body Site (Body's word)
_Polski_: Partia

**Template**:
A saved plan for a Strength Session: its Exercises in order, each with target Sets, reps and RIR.
_Avoid_: Routine, program, workout plan, plan
_Polski_: Szablon

**Planned Workout**:
A strength workout set for a Day, made from a Template or from scratch, with its own target Sets and Loads. It may repeat every week or every second week, and it can be sent to the watch.
_Avoid_: Scheduled session, calendar event, Template (the plan it is made from)
_Polski_: Zaplanowany trening

**Exercise Alias**:
The User's saved answer to which Exercise the watch means by a category and a name, learned when they correct a Workout Draft.
_Avoid_: Mapping (the Exercise's own Garmin category and name), synonym
_Polski_: Dopasowanie zegarka

### Logging

**Strength Session**:
One visit to the gym the User logged, made of Sets, usually started from a Template. It may point to the [Activity](../telemetry/GLOSSARY.md#days-and-activities) the watch recorded at the same time.
_Avoid_: Session (alone; Identity owns Session), workout, training (as a noun)
_Polski_: Trening

**Workout Draft**:
A Strength Session made from what the watch recorded that the User has not confirmed yet. Until they do, it counts toward no e1RM, Weekly Volume, Previous Performance or Finding. One the User dismisses does not come back from the same Activity.
_Avoid_: Import, pending session, unconfirmed workout
_Polski_: Szkic treningu

**Set**:
One continuous bout of one Exercise within a Strength Session, logged as Load × reps, with RIR when the User gives it.
_Avoid_: Series, round, bout
_Polski_: Seria

**Load**:
The weight lifted in a Set, in kilograms.
_Avoid_: Weight (Body's word), resistance, kg
_Polski_: Ciężar

**RIR**:
Reps in reserve: how many more reps the User could have done when they ended the Set. Half steps are allowed. It is optional: a Set recorded by the watch has none.
_Avoid_: RPE (a different scale), effort, intensity
_Polski_: RIR

**Perceived Exertion**:
How hard a whole Strength Session felt, from 1 to 10, as rated on the watch or entered by the User.
_Avoid_: RIR (rates one Set), Energy (Context's word), intensity
_Polski_: Odczuwany wysiłek (RPE)

**Working Set**:
A Set done for the training effect. A **Warm-up Set** prepares for the Working Sets and counts toward nothing.
_Avoid_: Hard set, effective set, top set
_Polski_: Seria robocza, seria rozgrzewkowa

### Progress

**e1RM**:
Estimated one-rep max: the heaviest single rep a Set implies, from its Load, reps and RIR (Training ADR 0001). An Exercise's e1RM over Strength Sessions is how Training measures strength progress.
_Avoid_: 1RM (unless tested), max, PR, strength score
_Polski_: e1RM

**Weekly Volume**:
The number of Working Sets per Muscle Group in one week (Training ADR 0002).
_Avoid_: Volume (alone), tonnage, sets per week
_Polski_: Serie robocze w tygodniu

**Previous Performance**:
The Sets of an Exercise from the latest Strength Session that has it, with their best e1RM, shown while the User logs the same Exercise again.
_Avoid_: Last workout, history, PR
_Polski_: Poprzedni wynik
