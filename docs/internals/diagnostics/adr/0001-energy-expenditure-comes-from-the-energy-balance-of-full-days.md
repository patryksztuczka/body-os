# Energy Expenditure comes from the energy balance of Full Days

**Status:** accepted, 2026-12-06.

To set a Nutrition Goal for a Pace, the product needs to know how many Calories the User burns a day. The watch reports a number, but it is Garmin's model of resting and active burn, and nothing lets the product check it. A formula from height, weight and age with an activity factor gives a population average, not this User. What the User eats and what their weight does are measured, and over a few weeks they say how much the body burned: if Intake held steady and the Weight Trend fell, the body burned more than it got.

Diagnostics computes Energy Expenditure from the energy balance and nothing else:

- The window is the last 28 Days, today included. Only Full Days count toward Intake, because an incomplete Day under-reports what the User ate and would pull the result down.
- Energy Expenditure is the average Intake over the window's Full Days plus the Weight Trend's loss over the window in kilograms times 7 700 kcal, divided by the 28 Days of the window. A gain makes the second term negative. The result is rounded to 10 kcal.
- The Minimum Sample is 14 Full Days and 8 Weigh-ins in the window. Below either, Diagnostics gives no number, only how far the User has come, such as "5 z 14 dni". This is its own threshold, apart from the Minimum Sample of a Baseline.

A Goal Proposal for a Pace is the Energy Expenditure less the Pace times 7 700 kcal divided by 7 days, rounded to the nearest 50 kcal, with the chosen Protein Target at the current Weight Trend. Before the Minimum Sample is met, Diagnostics suggests a Starting Goal instead: the Weight Trend in kilograms times 30 kcal, rounded to the nearest 50.

For an average Intake of 2 385 kcal and a Weight Trend that fell 0.9 kg in 28 Days, Energy Expenditure is 2 385 + 0.9 × 7 700 / 28 = 2 632.5, shown as 2 630 kcal, and the Goal Proposal at −0.25 kg a week is 2 632.5 − 275 = 2 357.5, so 2 350 kcal. At 82 kg the Starting Goal suggestion is 2 460, so 2 450 kcal.

## Consequences

- Diagnostics reads Intake and Full Days through Nutrition's service and the Weight Trend and Weigh-ins through Body's. It writes to neither; setting a goal from a Goal Proposal is a call to Nutrition.
- A User who never closes a Day never gets an Energy Expenditure. The evening question "To wszystko na dziś?" exists for this.
- 7 700 kcal per kilogram is the energy in fat tissue. The first weeks of a cut lose water too, so early results run high; the 28-Day window and the Weight Trend's smoothing damp that, and nothing else corrects it.
- The watch's calories reach no rule and no number in Nutrition.

## Considered options

- The watch's calories: rejected, an estimate the product cannot verify, and the owner decided the watch plays no part here.
- A formula such as Mifflin-St Jeor times an activity factor: a population guess; it survives only as the 30 kcal/kg Starting Goal suggestion, labelled as typical.
- An adaptive estimate updated every Day with its own smoothing: closer to what commercial apps do, but harder to show behind "Pokaż liczby" than one average and one Weight Trend change.
- Counting every Day with a Food Entry: rejected, incomplete Days under-report Intake.
