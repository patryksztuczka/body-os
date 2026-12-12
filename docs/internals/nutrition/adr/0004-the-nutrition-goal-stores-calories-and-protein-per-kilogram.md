# The Nutrition Goal stores Calories and protein per kilogram; the rest is derived

**Status:** accepted, 2026-12-06. Its effective-day rule is extended by Nutrition ADR 0010, 2026-12-12: an explicit revision applies from today and clears goals queued for later Days.

A protein target in grams per kilogram needs a body weight, which Body owns. If Nutrition read the Weight Trend every time it showed a Day, Nutrition would depend on Body, a past Day's protein target would change with every Weigh-in, and the User would see last month's numbers drift. A goal that changed today would also rewrite today's Remaining halfway through the Day's meals.

A Nutrition Goal stores four things: the daily Calories, the Protein Target in grams per kilogram, the Reference Weight it was set at, and the first Day it applies to. It also keeps the Pace it was set for, when it came from a Goal Proposal, so Diagnostics can compare the Weight Trend with the Pace the User chose. The client sends the Reference Weight, taken from Body's Weight Trend; Nutrition never reads Body. A new Nutrition Goal applies from the next Day, and every Day keeps the goal that was in force on it. The Starting Goal is the exception: with no goal before it, it applies from the Day it is set.

The Derived Targets follow from the goal and are never stored:

- Protein Target in grams: grams per kilogram times the Reference Weight.
- Fat: 0.9 g per kilogram of Reference Weight.
- Carbohydrates: the Calories left after protein and fat, at 4 kcal per gram of protein and 9 per gram of fat, divided by 4.
- Fibre: 30 g.

Each is rounded to the nearest 5 g, and Carbohydrates are computed from the rounded protein and fat, so the targets on the screen add up to the Calories. For 2 350 kcal, 2.0 g/kg and 82 kg this gives 165 g protein, 75 g fat, 255 g carbohydrates and 30 g fibre.

## Consequences

- The Protein Target in grams changes only when the User sets a new Nutrition Goal. A User who lost 5 kg keeps the old grams until they do; the goal screen offers a new Goal Proposal at the current Weight Trend.
- Changing a Derived Target rule changes every past Day's targets the next time it is read, since none is stored. Calories and protein, the numbers the User chose, never move.
- The User cannot set fat or carbohydrates by hand.

## Considered options

- Read the Weight Trend from Body on every read: rejected, it couples Nutrition to Body and moves past targets.
- Store protein in grams only: loses the per-kilogram choice the goal screen offers (1.6 to 2.2 g/kg).
- Let the User set every Macronutrient: more choices on the goal screen for little gain; protein is the one that matters for the silhouette.
