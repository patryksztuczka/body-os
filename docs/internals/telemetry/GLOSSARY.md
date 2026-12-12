# Telemetry

What the watch measured. Telemetry fetches a User's data from Garmin Connect through a Telemetry Provider and keeps it as one Daily Telemetry record per Day and one Activity per recorded workout. It stores what the watch said and judges none of it; Diagnostics does the judging.

## Language

### Sources and syncing

**Telemetry Provider**:
A service Telemetry reads a User's watch data from, behind one interface so another can replace it without touching any other context. Garmin Connect is the provider in use; Intervals.icu is the fallback the interface leaves room for.
_Avoid_: Integration, connector, data source, Garmin client
_Polski_: Źródło danych

**Provider Connection**:
A User's stored, encrypted authorization to one Telemetry Provider, which lets Telemetry fetch their data without asking them to sign in again.
_Avoid_: Garmin account, Garmin session, Garmin token, link
_Polski_: Połączenie z Garmin

**Sync**:
One run that fetches new and changed data for one User from their Telemetry Provider and stores it. It runs on a schedule and when the User asks for it.
_Avoid_: Import, ingest, fetch, refresh, pull
_Polski_: Synchronizacja

**Backfill**:
A Sync over a past date range, run to load history the scheduled Syncs never saw.
_Avoid_: Import, history load, reimport

### Days and activities

**Day**:
A calendar date in the User's time zone. Every other context dates its records by Day.
_Avoid_: Date (as a domain term), calendar day, 24h
_Polski_: Dzień

**Night**:
The sleep that ends on a Day's morning. It belongs to that Day, so Tuesday's Night is the one from Monday evening to Tuesday morning.
_Avoid_: Sleep session, overnight, evening
_Polski_: Noc

**Daily Telemetry**:
Everything the watch measured for one User on one Day, in Telemetry's own shape rather than the provider's.
_Avoid_: Daily summary, daily stats, wellness data, day record

**Activity**:
One workout the watch recorded, such as a run, a walk or a strength workout, with its type, start, duration, heart rate and Training Load. What the User logged at the gym is Training's [Strength Session](../training/GLOSSARY.md), which may point to the Activity the watch recorded for it.
_Avoid_: Workout, exercise, session, training
_Polski_: Aktywność

**Training Load**:
The provider's estimate of how hard an Activity was on the body.
_Avoid_: Strain, effort, TRIMP, intensity
_Polski_: Obciążenie treningowe

### Metrics

**Metric**:
One kind of quantity Telemetry stores per Day or per Night, such as HRV or Steps. Diagnostics reads a Metric as a [Signal](../diagnostics/GLOSSARY.md).
_Avoid_: Stat, measurement, data point, biomarker

**Core Metric**:
A Metric Diagnostics may raise a Finding from: HRV, Resting Heart Rate, Night Stress, Sleep, Skin Temperature Deviation, Respiration Rate, Steps and Training Load.
_Avoid_: Primary metric, key metric, alert metric

**Secondary Metric**:
A Metric Telemetry keeps and the app shows as context, which never raises a Finding on its own: sleep stages, Garmin's Body Battery, Sleep Score, watch-estimated active kilocalories, moderate and vigorous intensity minutes, high stress duration and sleep awake count.
_Avoid_: Auxiliary metric, extra, bonus data

**HRV**:
Heart rate variability over a Night: its average and the samples behind it.
_Avoid_: Heart rate variance, HRV score
_Polski_: HRV

**Resting Heart Rate**:
The lowest steady heart rate the watch saw on a Day.
_Avoid_: RHR (in code), resting pulse, min HR
_Polski_: Tętno spoczynkowe

**Stress**:
The watch's stress level, derived from heart rate variability, measured through the whole Day. **Night Stress** is its average over the Night, and the one recovery rules read.
_Avoid_: Strain, tension, load
_Polski_: Stres, stres nocny

**Sleep**:
How long the User slept in a Night, with its Sleep Onset (when they fell asleep) and Wake Time (when they woke up). Its regularity across Nights is the circadian rhythm.
_Avoid_: Rest, bedtime (for Sleep Onset), time in bed
_Polski_: Sen, zaśnięcie, pobudka

**Skin Temperature Deviation**:
How far the Night's skin temperature was from the watch's own reference for the User, in degrees Celsius. It is a difference, never an absolute temperature.
_Avoid_: Body temperature, fever, temperature
_Polski_: Odchylenie temperatury skóry

**Respiration Rate**:
The average number of breaths per minute over a Night.
_Avoid_: Breathing rate, RR
_Polski_: Oddech

**Steps**:
The number of steps on one Day, the product's measure of everyday movement outside workouts (NEAT).
_Avoid_: Activity (Activity is a workout), movement, NEAT (as a field name)
_Polski_: Kroki
