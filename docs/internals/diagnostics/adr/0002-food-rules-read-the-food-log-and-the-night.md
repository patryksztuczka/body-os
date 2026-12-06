# Food rules read the food log and the Night

**Status:** accepted, 2026-12-07.

Nutrition records what the User ate and when. Diagnostics now turns that into Findings, the Food Day Guidance and the Adherence of Food Interventions. Every one of them follows a fixed rule, so the same food log and the same Nights always give the same answer. No model writes a sentence.

## Rules

- **Late Meal** (Well-being, `well_being_late_meal`). The Night of Day D ends on D's morning, so the meal it follows is the last Food Entry of D − 1. The rule fires when that entry came less than 3 hours before the Night's Sleep Onset and HRV or Sleep of the Night is at least 1 standard deviation below its Baseline. One low Signal gives watch, both give alert. Once D − 1 has Food Entries, the `późna kolacja` Tag no longer counts as a cause of a blocked Night; the food log does.
- **Too little protein** (Body Composition, `body_composition_low_protein`). The rule takes the last 7 Full Days with a Nutrition Goal within 28 Days. It fires as watch when protein stayed below 90% of the goal's Protein Target on 5 of them.
- **Pace drift** (Body Composition, `body_composition_pace_drift`). It fires when the Nutrition Goal held the same Pace for 3 weeks and the Weight Trend's weekly change over those weeks differs from the Pace by more than half of it (half of 0.25 kg for maintenance). The recommendation proposes the Calories of the Goal Proposal for that Pace (ADR 0001). Below the Minimum Sample of Energy Expenditure, it moves the current goal by the gap times 7 700 kcal over 7 days.
- The two older Body Composition rules, "surplus goes mostly to fat" and "a textbook cut", now quote kcal once Energy Expenditure is known.

## Meal Cutoff

The Meal Cutoff of Day D is the mean Sleep Onset of the 60 Nights before the Night after D, less 3 hours, rounded to 5 minutes. It needs 7 Nights with a Sleep Onset. Diagnostics measures each Sleep Onset in minutes from UTC midnight of its Night's Day, so onsets on both sides of midnight average correctly. It shows the time in the offset of the User's latest Food Entry, because Eaten At keeps the User's offset and the watch gives only UTC.

## Food Day Guidance

The hint is at most one sentence, taken in this order:

1. No Food Entry that Day and none in the last 30 Days: "Zacznij od jednego posiłku. Resztę policzę sam."
2. A Full Day: "Dzień pełny. Liczy się do wydatku."
3. Intake above the goal: "Jeden dzień nie zmienia tempa. Jutro ten sam cel, bez odrabiania."
4. At least one meal and protein at least 1 g short of the Protein Target: "Do celu białka brakuje 69 g.", followed by the two Recent Foods with the most protein per kcal, at least 0.05 g per kcal, and "do kolacji" when no dinner is logged yet.

Protein per kcal favours foods that close the protein gap without spending the Calories left. A ranking by grams per 100 g would pick nuts and cheese.

## Food Interventions

An Experiment may name a Food Intervention: `meal_cutoff` or `protein_target`. Its Adherence is computed when read, never stored. A Day keeps `meal_cutoff` when its last Food Entry came at least 3 hours before the next Night's Sleep Onset. It keeps `protein_target` when it is a Full Day and its protein reaches the target. A Day the food log cannot decide, such as one without a Sleep Onset, falls back to the Adherence the User logged. The answer says which with `source`.

## Consequences

- Diagnostics reads Food Day summaries through Nutrition's service for the 28 Days before a Period, and the Food Days of a food Experiment's whole Period. It writes nothing to Nutrition.
- A summary carries the Eaten At of its last Food Entry, so the Late Meal rule needs no second read.
- A DST change inside the 60-Night window shifts the UTC mean of the Sleep Onset by up to an hour for a while.
- Logging the Adherence of a Food Intervention is still allowed. It counts only on Days the food log cannot decide, so the mobile prompt does not need to know about Food Interventions.

## Considered options

- Storing the computed Adherence each night: rejected. A Food Entry edited later would leave a stale answer.
- Rejecting a logged Adherence for a Food Intervention with a new error: rejected. It would break every client that matches the error union exhaustively, and nothing would replace the answer on Days without data.
- A model writing the guidance: rejected by the product spec. Rules give the same sentence for the same data, and the User can check it.
