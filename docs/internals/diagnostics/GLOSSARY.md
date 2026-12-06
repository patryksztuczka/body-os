# Diagnostics

What the numbers mean. Diagnostics reads the other contexts, compares each Signal with the User's own Baseline, and turns what deviates into Findings in plain language. It owns the User's Experiments and nothing they measured: every value it reads belongs to another context.

## Language

### Baselines

**Signal**:
A series of values over Days that Diagnostics compares with a Baseline. It is a Core Metric from [Telemetry](../telemetry/GLOSSARY.md), the Weight Trend or Waist from [Body](../body/GLOSSARY.md), Energy or Soreness from [Context](../context/GLOSSARY.md), or e1RM from [Training](../training/GLOSSARY.md).
_Avoid_: Metric (Telemetry's word), indicator, KPI, data series

**Baseline**:
The User's own typical value and spread for one Signal, computed from their recent history over a fixed window. The product spec sets the window.
_Avoid_: Norm, normal, average, reference, Lab Range (Body's word)
_Polski_: Twoja norma

**Deviation**:
How far one value of a Signal is from its Baseline, in standard deviations of that Baseline.
_Avoid_: Anomaly, outlier, z-score (in names), variance

**Minimum Sample**:
The fewest observations a Baseline, a Tag Correlation or an Experiment needs before Diagnostics draws a conclusion from it. Below it the answer is "not enough data yet", never a guess.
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

**Adherence**:
Whether the User kept the Intervention on one Day of an Experiment, as they logged it.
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

**Period Diagnosis**:
Diagnostics' answer for a Period in one result: the Trends, Deviations, Findings and Tag Correlations, with the training around them.
_Avoid_: Report, analysis, review
_Polski_: Analiza
