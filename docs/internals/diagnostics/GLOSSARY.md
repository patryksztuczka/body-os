# Diagnostics

What the numbers mean. Diagnostics reads the other contexts, compares each Signal with the User's own Baseline, and turns what deviates into Findings in plain language. It owns the User's Experiments and nothing they measured: every value it reads belongs to another context.

## Language

### Baselines

**Signal**:
A series of values over Days that Diagnostics compares with a Baseline. It is a Core Metric from [Telemetry](../telemetry/GLOSSARY.md), the Weight Trend or Waist from [Body](../body/GLOSSARY.md), Energy or Soreness from [Context](../context/GLOSSARY.md), e1RM from [Training](../training/GLOSSARY.md), or Intake from [Nutrition](../nutrition/GLOSSARY.md).
_Avoid_: Metric (Telemetry's word), indicator, KPI, data series

**Baseline**:
The User's own typical value and spread for one Signal, computed from their recent history over a fixed window. The product spec sets the window.
_Avoid_: Norm, normal, average, reference, Lab Range (Body's word)
_Polski_: Twoja norma

**Deviation**:
How far one value of a Signal is from its Baseline, in standard deviations of that Baseline.
_Avoid_: Anomaly, outlier, z-score (in names), variance

**Minimum Sample**:
The fewest observations a Baseline, a Tag Correlation, an Experiment or Energy Expenditure needs before Diagnostics draws a conclusion from it. Below it the answer is "not enough data yet", never a guess.
_Avoid_: Threshold, min n, confidence
_Polski_: Za mało danych

**Trend**:
The direction and pace of a Signal over a Period, read from its exponentially weighted moving average instead of single Days. Body's [Weight Trend](../body/GLOSSARY.md#weight) is the Trend of weight.
_Avoid_: Slope, movement, trajectory
_Polski_: Trend

**Recovery**:
The state the body woke up in, judged from HRV, Resting Heart Rate and Night Stress against their Baselines.
_Avoid_: Readiness, Body Battery (a Secondary Metric), recharge, regeneration
_Polski_: Regeneracja

### Energy

**Energy Expenditure**:
How many Calories the User burns a day, worked out from their [Intake](../nutrition/GLOSSARY.md#the-day) on [Full Days](../nutrition/GLOSSARY.md#the-day) and how their Weight Trend moved over the same Days (Diagnostics ADR 0001). The watch's calorie estimate plays no part in it.
_Avoid_: TDEE, BMR, burn, calories out, maintenance calories, active calories
_Polski_: Wydatek; Spalasz dziennie około

**Energy Balance**:
Diagnostics' answer about eating against burning over a recent window: Intake per Day with whether it was a Full Day and the Nutrition Goal in force, the average Intake, the Weight Trend change, and the Energy Expenditure or how far the User is from its Minimum Sample.
_Avoid_: Calorie balance, deficit report, TDEE report
_Polski_: Wydatek i cel; Zbieram dane do wydatku

**Goal Proposal**:
The [Nutrition Goal](../nutrition/GLOSSARY.md#goal) Diagnostics suggests for one [Pace](../nutrition/GLOSSARY.md#goal): Calories from the Energy Expenditure less the Pace's daily deficit, and the Protein Target at the current Weight Trend, per kilogram as in the Nutrition Goal in force or 2.0 g/kg without one. Before the Minimum Sample, Diagnostics suggests a Starting Goal from the Weight Trend alone instead.
_Avoid_: Recommended goal, plan, Recommendation (a Finding's)
_Polski_: Cel na dzień; Ustaw cel; "przy 82 kg zwykle ok. 2 450"

### Rules and findings

**Diagnostic Rule**:
A fixed rule that reads Signals, Deviations and Tags and, when its condition holds, produces a Finding. The same data always gives the same Finding; no model decides.
_Avoid_: Alert rule, heuristic, detector, insight

**Pillar**:
One of the four goals a Diagnostic Rule serves: Health, Well-being, Training and Body Composition.
_Avoid_: Category, area, goal, domain
_Polski_: Zdrowie, Samopoczucie, Trening, Sylwetka

**Finding**:
What one Diagnostic Rule concluded about a Day or a Period: a verdict in plain language, its Severity, at most one Recommendation, and the Evidence behind it.
_Avoid_: Alert, insight, anomaly, warning, notification
_Polski_: Wniosek

**Severity**:
How much a Finding asks for attention: ok, watch or alert.
_Avoid_: Level, priority, risk
_Polski_: W normie, Uwaga, Odchylenie

**Recommendation**:
The one concrete thing a Finding suggests the User do, such as cutting working sets while keeping the weight.
_Avoid_: Advice, tip, suggestion, action item
_Polski_: Sugestia

**Evidence**:
The values, Baselines, Deviations and sample sizes a Finding rests on, shown one tap away.
_Avoid_: Details, raw data, debug info, explanation
_Polski_: Pokaż liczby

**Social Jetlag**:
How far the middle of Sleep on free days is from the middle of Sleep on work days.
_Avoid_: Sleep irregularity, rhythm shift
_Polski_: Social jetlag

**Sleep Debt**:
The Sleep the User fell short of their Sleep Baseline, summed over recent Nights.
_Avoid_: Sleep deficit, missing sleep
_Polski_: Dług senny

**Late Meal**:
The last Food Entry of a Day when the User ate it less than three hours before the Sleep Onset of the Night that follows. Its time comes from Eaten At, so the `późna kolacja` Tag matters only on Days without Food Entries.
_Avoid_: Late dinner (the Tag's word), late eating, night snack
_Polski_: Późny posiłek

**Meal Cutoff**:
The latest time to finish eating on a Day: the User's Sleep Onset Baseline less three hours, rounded to five minutes (Diagnostics ADR 0002).
_Avoid_: Eating window, curfew, last call
_Polski_: "Do 20:10 · 3 h przed snem"

### Correlations and experiments

**Tag Correlation**:
How a Signal differs in the Nights after Days with a Tag from the Nights after Days without it, with the count of each. Diagnostics shows one only past the Minimum Sample.
_Avoid_: Impact, effect, pattern, insight
_Polski_: Wzorzec

**Experiment**:
An N=1 trial the User runs on themselves: one Intervention for a planned Period, judged by chosen Signals against their Baselines from before it started.
_Avoid_: Trial, test, challenge, protocol
_Polski_: Eksperyment

**Intervention**:
The one change an Experiment tests, such as no screens after ten in the evening.
_Avoid_: Treatment, habit, action, change
_Polski_: Zmiana

**Food Intervention**:
An Intervention the food log can check by itself: the Meal Cutoff ("kolacja 3 h przed snem") or reaching the Protein Target on a Full Day ("białko co najmniej do celu"). An Experiment names at most one.
_Avoid_: Diet experiment, food challenge, nutrition plan
_Polski_: Zmiana w jedzeniu

**Adherence**:
Whether the User kept the Intervention on one Day of an Experiment. The User logs it, except for a Food Intervention: there the food log decides every Day it can, and a logged answer counts only on the other Days.
_Avoid_: Compliance, streak, check-off
_Polski_: Trzymanie się planu

**Experiment Report**:
The outcome of an Experiment: how each chosen Signal moved against its Baseline, the Adherence, and whether the Minimum Sample was met.
_Avoid_: Result, summary, conclusion
_Polski_: Wynik eksperymentu

### Answers

**Period**:
A range of whole Days, first and last included.
_Avoid_: Range, window, timeframe

**Daily Cockpit**:
Diagnostics' answer for one Day: how the body stands today, the Findings that matter, and which data is missing.
_Avoid_: Dashboard, daily summary, readiness score, overview
_Polski_: Dziś

**Food Day Guidance**:
Diagnostics' one-sentence hints for a [Food Day](../nutrition/GLOSSARY.md#the-day), picked by fixed rules: the Meal Cutoff, how much protein is missing and which Recent Foods would close it, and what to do the day after going over the goal.
_Avoid_: Tip, coaching, AI advice, Recommendation (a Finding's)
_Polski_: Podpowiedź

**Period Diagnosis**:
Diagnostics' answer for a Period in one result: the Trends, Deviations, Findings and Tag Correlations, with the training around them.
_Avoid_: Report, analysis, review
_Polski_: Analiza
