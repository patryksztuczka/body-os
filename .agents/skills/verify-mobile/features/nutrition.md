# Jedzenie

## What exists

Jedzenie (`id="tab-food"`, on the `glow` haze, no account orb) opens on `id="food-screen"` for today:

- **Header**: `id="food-day-previous"`, `id="food-day-title"` ("Dziś, 7 grudnia", "Wczoraj, …"), `id="food-day-subtitle"` (weekday and "dzień treningowy" from the Training Load), `id="food-day-next"` (disabled on today).
- **Hero**: its id carries the standing, `food-day-hero-open` ("Zostało na dziś"), `food-day-hero-over` ("Ponad cel o"), `food-day-hero-noGoal` or `food-day-hero-closed`. The number is `id="food-day-figure"`. "Zjedzone X z Y" (`id="food-day-eaten"`) opens the expenditure screen. A closed Day shows `id="food-day-reopen"` ("Cel 2 350 · otwórz ponownie").
- **Evening card** `id="food-day-evening"` from 20:00 today, or any time on a past Day, when the Day has an entry and is open: `id="food-day-close"` ("Tak, dzień pełny") and `id="food-day-evening-more"` ("Coś jeszcze", a no-op until #49).
- **No goal**: `id="food-day-goal-prompt"` with `id="food-day-set-goal"`, which opens the expenditure screen with the "Cel na start" sheet when the Minimum Sample is not met.
- **Hint** (today only): `id="food-day-hint-<FirstUse|DayClosed|OverGoal|ProteinMissing>"` from `GET /api/diagnostics/food-day-guidance`. With a Meal Cutoff, `food-day-add-dinner` reads "Do 20:10 · 3 h przed snem".
- **Macros** `id="food-day-macros"`: `id="food-day-protein"`, `id="food-day-carbohydrates"`, `id="food-day-fat"`, `id="food-day-fibre"`.
- **Meals** `id="food-day-meals"`: one row per Meal, `id="food-day-meal-<breakfast|lunch|dinner|snack>"`, and "Dodaj <posiłek>" `id="food-day-add-<meal>"`, which opens the add-food sheet. The Meal screen's "Dodaj do <posiłku>" is `id="food-meal-add"`.

The Meal screen (`id="food-meal-screen"`, back `id="food-meal-screen-back"`) lists `id="food-meal-entry-<FoodEntryId>"`. Swiping a row left reveals `id="food-meal-entry-delete-<id>"`; the row also has the accessibility action "Usuń". A deletion shows `id="food-undo-bar"` with `id="food-undo"` for 5 s and only then calls `DELETE /api/nutrition/food-entries/<id>`. "Zmień godzinę" `id="food-meal-change-time"` opens the time sheet `id="food-time-sheet"` (`id="food-time-clock"` text field, `id="food-time-done"`). "Zapisz jako przepis" `id="food-meal-save-recipe"` is a no-op until #52.

The Food Entry screen (`id="food-entry-screen"`) has `id="food-entry-favourite"`, `id="food-entry-less"` / `id="food-entry-more"`, `id="food-entry-quantity"`, unit chips `id="food-entry-unit-serving-<n>"` and `id="food-entry-unit-basis"`, `id="food-entry-change"`, `id="food-entry-when"` (the time sheet with Meal chips `id="food-time-meal-<meal>"`), `id="food-entry-delete"` and `id="food-entry-save"`.

The expenditure screen (`id="food-expenditure"`, back `id="food-expenditure-back"`) reads `GET /api/diagnostics/energy-balance?day=<day>`. Its hero is `id="food-expenditure-collecting"` ("5 z 14 dni") before the Minimum Sample and `id="food-expenditure-estimated"` ("Spalasz dziennie około …") after it, with the number in `id="food-expenditure-figure"`. The chart card `id="food-expenditure-intake"` has `id="food-expenditure-chart"`, `id="food-expenditure-legend"`, `id="food-expenditure-numbers"` (opens `id="food-expenditure-table"` with `id="food-expenditure-row-<day>"`), `id="food-expenditure-average"`, `id="food-expenditure-trend"` and `id="food-expenditure-full-days"`. Estimated: the Pace chips `id="food-expenditure-pace-<0|25|50>"`, `id="food-expenditure-goal-calories"`, `id="food-expenditure-goal-protein"` and `id="food-expenditure-set-goal"`. Collecting: `id="food-expenditure-starting-card"` with `id="food-expenditure-change-goal"`, which opens `id="food-starting-goal-sheet"` (`id="food-starting-goal-less"` / `id="food-starting-goal-more"`, `id="food-starting-goal-calories"`, `id="food-starting-goal-hint"`, chips `id="food-starting-goal-protein-<16|18|20|22>"`, `id="food-starting-goal-protein"`, `id="food-starting-goal-save"`, `id="food-starting-goal-close"`). Saving a goal sends `PUT /api/nutrition/nutrition-goal` and goes back to the Day.

The add-food sheet is the modal stack `FoodAdd`. B1 `id="food-add-sheet"`: header `id="food-add-meal"`, `id="food-add-when"` (the time sheet), `id="food-add-close"`; search `id="food-add-search"` with `id="food-add-search-clear"`; tiles `id="food-add-barcode"`, `id="food-add-label"` (no-ops until #50 and #51) and `id="food-add-yesterday"`; tabs `id="food-add-tab-<recent|favourites|recipes>"`; rows `id="food-add-<tab>-catalog-<barcode>"` (or `-personal-<id>`, `-recipe-<id>`) with "+" at `…-add`; empty Ulubione `id="food-add-favourites-empty"`. After an add, `id="food-added-bar"` shows `id="food-added-summary"`, `id="food-added-undo"` and `id="food-added-done"`; it hides while the search has focus.

Search (B2) lists `id="food-search-<recipes|personal|eaten|catalog>-…"` rows, `id="food-search-catalog-title"` ("Baza Open Food Facts · N"), `id="food-search-catalog-loading"`, `id="food-search-empty"` with `id="food-search-empty-scan"` / `id="food-search-empty-create"`, `id="food-search-failed"` with `id="food-search-retry"`, and while typing the bar `id="food-search-create-bar-own"` / `id="food-search-create-bar-scan"` above the keyboard. A Recent Food shows under "Jadłeś wcześniej", not in the catalog section.

The serving screen (B3) is `id="food-serving-screen"`: `id="food-serving-screen-title"` opens the time sheet, `id="food-serving-favourite"`, `id="food-serving-less"` / `id="food-serving-more"`, unit chips `id="food-serving-unit-serving-<n>"`, `id="food-serving-unit-basis"` (Gramy, then the field `id="food-serving-amount"`), `id="food-serving-unit-new"` (the "Nowa porcja" sheet: `id="food-new-serving-name"`, `id="food-new-serving-amount"`, `id="food-new-serving-save"`), `id="food-serving-after"`, `id="food-serving-correct"` (a no-op until #50) and `id="food-serving-add"`. The chips scroll sideways: `swipe 320 364 40 364` shows the "+" chip. "Skopiuj z wczoraj" (B6) is `id="food-copy-sheet"` with `id="food-copy-meal-<meal>"`, rows `id="food-copy-entry-<FoodEntryId>"` and `id="food-copy-add"`.

Code: `apps/mobile/src/features/nutrition/`, `packages/client-runtime/src/nutrition/`, `packages/client-runtime/src/diagnostics/` (energy balance, guidance).

## Seed

The local catalog starts empty. Fill it from the fixture with an absolute path: `pnpm cli nutrition import-off "$PWD/apps/cli/src/nutrition/fixtures/openfoodfacts-products.jsonl.gz"` (259 products sold in Poland, among them "Naturalny twaróg półtłusty" 20858063 and "Twaróg Chudy" 20858087 from Pilos). For Recent Foods and "Wczoraj", sign in as the demo user with `curl -c` against `http://localhost:<api port>/api/auth/sign-in/email`, then with that cookie:

1. `PUT /api/nutrition/nutrition-goal` with `{"calories":2350,"proteinPerKilogram":2,"referenceWeight":82}`.
2. `POST /api/nutrition/personal-products` for a product to log, or use a barcode the catalog finds.
3. `POST /api/nutrition/food-entries` with `{"entries":[…]}` for today and yesterday, each with a client UUID as `id`, `food` and `amount`, `eatenAt` with the offset (`2026-12-07T07:55:00.000+01:00`) and a Meal.

`pnpm cli openapi` prints the exact bodies.

For the expenditure screen, skip step 1 (no goal shows the first-use Day). Log and close (`PUT /api/nutrition/food-days/<day>/closure`) 5 past Days and post 5 Weigh-ins with `POST /api/body/measurements` (`{"weighIns":[{"takenAt":"…","weightKg":82.4,"source":"manual"}]}`) for the collecting state. Then add Full Days and Weigh-ins until the last 28 Days hold 14 and 8 for the estimated state.

## Drive

1. Tap `tab-food`. Screenshot the hero, macros and meals of today.
2. Tap `food-day-previous`. Yesterday shows the evening card. Tap `food-day-close`: the hero turns to `food-day-hero-closed` with the lock. Tap `food-day-reopen`: the Day is open again. `.dev/logs/api.log` shows `PUT` and `DELETE /api/nutrition/food-days/<day>/closure`.
3. Go back to today, tap a Meal row. Tap an entry, tap `food-entry-more` twice, check `food-entry-change`, tap `food-entry-save`. The Meal screen shows the new amount; `PATCH /api/nutrition/food-entries/<id>`.
4. Swipe an entry left (`swipe` from the row's right edge to the left) and tap its delete button. Tap `food-undo` inside 5 s: the entry comes back and no `DELETE` reaches the api.
5. Delete it again and wait 5 s: the bar goes, the api logs `DELETE /api/nutrition/food-entries/<id>` and the Day's totals drop.
6. Tap `food-meal-change-time`, type `8:30`, tap `food-time-done`: `PUT /api/nutrition/food-days/<day>/meals/<meal>` and the rows read 8:30. `.dev/logs/api.log` and Postgres must show the wall clock you typed with the device's offset (`eatenAt` 07:30 UTC, `eatenAtOffsetMinutes` 60 in winter in Poland), not the same digits in UTC. The sheet closes with a tap above it (`press 195 80`); `id="food-time-close"` resolves to the sheet's centre.
7. Expenditure, collecting: on a Day without a goal tap `food-day-set-goal`. The sheet `food-starting-goal-sheet` opens over "5 z 14 dni". Tap `food-starting-goal-more`, a protein chip, `food-starting-goal-save`: the Day shows the goal from today.
8. Expenditure, estimated: tap `food-day-eaten`. Tap each `food-expenditure-pace-*`: the goal and protein change and the solid line moves. Tap `food-expenditure-set-goal`: `PUT /api/nutrition/nutrition-goal` with that Pace; today keeps its goal and `GET /api/nutrition/food-days/<tomorrow>` returns the new one.
9. Tap `food-day-add-<meal>` (or `food-meal-add`). The sheet shows the Meal and time. Tap "+" on a Recent Food: `POST /api/nutrition/food-entries` and the bar reads "Dodane: <name> · <kcal> kcal". Postgres has the Meal, the sheet's time with the device's offset, and the last serving of that food.
10. Type `twar` in `food-add-search`: "Jadłeś wcześniej" and "Baza Open Food Facts · N" with the matched letters highlighted. Type `qqqzzz`: `food-search-empty`. Open a catalog row, tap `food-serving-unit-basis`, type `325`: the button reads "Dodaj 325 g · 312 kcal" above the number pad. Tap it: a 325 g entry, no serving.
11. On the serving screen, tap `food-serving-unit-new`, name "Miseczka", 180 g, `food-new-serving-save`: `POST /api/nutrition/servings` and the chip "Miseczka · 180 g" is picked. Tap `food-serving-screen-title`, pick Kolacja, type `20:15`, `food-time-done`, then `food-serving-add`: an entry in dinner at 20:15 with serving "Miseczka" × 1. Tap `food-added-undo`: `DELETE /api/nutrition/food-entries/<id>`.
12. Tap `food-add-yesterday`, switch `food-copy-meal-dinner`, untick one row, tap `food-copy-add`: one new entry, with a new id, in the sheet's Meal and time.

`keyboard enter` can leave the runner stuck for a minute on this sheet; relaunch the app with `open … --relaunch` instead of waiting.
