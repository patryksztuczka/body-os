# Jedzenie

## What exists

Jedzenie (`id="tab-food"`, on the `glow` haze, no account orb) opens on `id="food-screen"` for today:

- **Header**: `id="food-day-previous"`, `id="food-day-title"` ("Dziś, 7 grudnia", "Wczoraj, …"), `id="food-day-subtitle"` (weekday and "dzień treningowy" from the Training Load), `id="food-day-next"` (disabled on today).
- **Hero**: its id carries the standing, `food-day-hero-open` ("Zostało na dziś"), `food-day-hero-over` ("Ponad cel o"), `food-day-hero-noGoal` or `food-day-hero-closed`. The number is `id="food-day-figure"`. "Zjedzone X z Y" (`id="food-day-eaten"`) is a button for the expenditure screen, a no-op until #53. A closed Day shows `id="food-day-reopen"` ("Cel 2 350 · otwórz ponownie").
- **Evening card** `id="food-day-evening"` from 20:00 today, or any time on a past Day, when the Day has an entry and is open: `id="food-day-close"` ("Tak, dzień pełny") and `id="food-day-evening-more"` ("Coś jeszcze", a no-op until #49).
- **No goal**: `id="food-day-goal-prompt"` with `id="food-day-set-goal"` (a no-op until #53).
- **Macros** `id="food-day-macros"`: `id="food-day-protein"`, `id="food-day-carbohydrates"`, `id="food-day-fat"`, `id="food-day-fibre"`.
- **Meals** `id="food-day-meals"`: one row per Meal, `id="food-day-meal-<breakfast|lunch|dinner|snack>"`, and "Dodaj <posiłek>" `id="food-day-add-<meal>"` (a no-op until #49).

The Meal screen (`id="food-meal-screen"`, back `id="food-meal-screen-back"`) lists `id="food-meal-entry-<FoodEntryId>"`. Swiping a row left reveals `id="food-meal-entry-delete-<id>"`; the row also has the accessibility action "Usuń". A deletion shows `id="food-undo-bar"` with `id="food-undo"` for 5 s and only then calls `DELETE /api/nutrition/food-entries/<id>`. "Zmień godzinę" `id="food-meal-change-time"` opens the time sheet `id="food-time-sheet"` (`id="food-time-clock"` text field, `id="food-time-done"`). "Zapisz jako przepis" `id="food-meal-save-recipe"` is a no-op until #52.

The Food Entry screen (`id="food-entry-screen"`) has `id="food-entry-favourite"`, `id="food-entry-less"` / `id="food-entry-more"`, `id="food-entry-quantity"`, unit chips `id="food-entry-unit-serving-<n>"` and `id="food-entry-unit-basis"`, `id="food-entry-change"`, `id="food-entry-when"` (the time sheet with Meal chips `id="food-time-meal-<meal>"`), `id="food-entry-delete"` and `id="food-entry-save"`.

Code: `apps/mobile/src/features/nutrition/`, `packages/client-runtime/src/nutrition/`.

## Seed

The app does not add food yet (#49). Sign in as the demo user with `curl -c` against `http://localhost:<api port>/api/auth/sign-in/email`, then with that cookie:

1. `PUT /api/nutrition/nutrition-goal` with `{"calories":2350,"proteinPerKilogram":2,"referenceWeight":82}`.
2. `POST /api/nutrition/personal-products` for a product to log, or use a barcode the catalog finds.
3. `POST /api/nutrition/food-entries` with `{"entries":[…]}` for today and yesterday, each with a client UUID as `id`, `food` and `amount`, `eatenAt` with the offset (`2026-12-07T07:55:00.000+01:00`) and a Meal.

`pnpm cli openapi` prints the exact bodies.

## Drive

1. Tap `tab-food`. Screenshot the hero, macros and meals of today.
2. Tap `food-day-previous`. Yesterday shows the evening card. Tap `food-day-close`: the hero turns to `food-day-hero-closed` with the lock. Tap `food-day-reopen`: the Day is open again. `.dev/logs/api.log` shows `PUT` and `DELETE /api/nutrition/food-days/<day>/closure`.
3. Go back to today, tap a Meal row. Tap an entry, tap `food-entry-more` twice, check `food-entry-change`, tap `food-entry-save`. The Meal screen shows the new amount; `PATCH /api/nutrition/food-entries/<id>`.
4. Swipe an entry left (`swipe` from the row's right edge to the left) and tap its delete button. Tap `food-undo` inside 5 s: the entry comes back and no `DELETE` reaches the api.
5. Delete it again and wait 5 s: the bar goes, the api logs `DELETE /api/nutrition/food-entries/<id>` and the Day's totals drop.
6. Tap `food-meal-change-time`, type `8:30`, tap `food-time-done`: `PUT /api/nutrition/food-days/<day>/meals/<meal>` and the rows read 8:30. `.dev/logs/api.log` and Postgres must show the wall clock you typed with the device's offset (`eatenAt` 07:30 UTC, `eatenAtOffsetMinutes` 60 in winter in Poland), not the same digits in UTC. The sheet closes with a tap above it (`press 195 80`); `id="food-time-close"` resolves to the sheet's centre.
