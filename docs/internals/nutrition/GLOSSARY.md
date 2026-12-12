# Nutrition

What the User eats. Nutrition keeps a copy of Open Food Facts, the User's own Products, Servings, Favourites and Recipes, every Food Entry they log, and their Nutrition Goal. It adds up a Day and knows which Days are Full. What the eating means, such as how much the User burns or whether a dinner came too late, is Diagnostics' answer.

## Language

### Products

**Food**:
Anything a Food Entry can be made from: a Catalog Product, a Personal Product or a Recipe.
_Avoid_: Item, source (alone), dish, meal (a Meal is something else)

**Product**:
A Catalog Product or a Personal Product: a food sold or made as one thing, with its own Nutrition Values.
_Avoid_: Item, ingredient (an Ingredient is a Food inside a Recipe), food (Food also covers Recipes)
_Polski_: Produkt

**Catalog**:
Nutrition's own copy of curated verified basic foods and the products Open Food Facts lists as sold in Poland, refreshed by a Catalog Import (Nutrition ADR 0001, Nutrition ADR 0005). The User searches it and scans Barcodes against it, never the Open Food Facts API.
_Avoid_: OFF API, external database, food database, Exercise Catalog (Training's)
_Polski_: Baza produktów, baza

**Catalog Product**:
One product in the Catalog, either a curated verified basic food keyed by a stable slug or a packaged product from Open Food Facts keyed by its Barcode, with its name, brand, Nutrition Values and catalog Servings. It carries its Attribution wherever it is shown.
_Avoid_: OFF product, database product, global product
_Polski_: Produkt z bazy

**Catalog Import**:
One run that refreshes part of the Catalog: loading an Open Food Facts dump (adding new products, updating changed ones, dropping those not sold in Poland and skipping those without Calories) while preserving verified products, or loading the curated verified basic foods while preserving Open Food Facts products.
_Avoid_: Sync (Telemetry's word), refresh, seed, scrape

**Attribution**:
The source line under a Catalog Product's name, such as "Open Food Facts", "ANSES Ciqual 2025" or "USDA FoodData Central", naming where its Nutrition Values came from.
_Avoid_: Credit, license notice, footer
_Polski_: Źródło danych

**Personal Product**:
A Product the User added or corrected themselves. Correcting a Catalog Product creates a Personal Product with the same Barcode, and from then on Food Search and the Barcode Scan return the Personal Product instead.
_Avoid_: Custom product, user product, own food, override
_Polski_: Twój produkt, własny produkt; Popraw dane produktu

**Barcode**:
The EAN-13, EAN-8, UPC-A or UPC-E number printed on a package, which finds a Product in one step.
_Avoid_: EAN (in names), GTIN, code (alone), SKU
_Polski_: Kod kreskowy, kod

### Values

**Nutrition Values**:
What 100 g or 100 ml of a Food contains: its Calories and Macronutrients, which every Food has, and its Sugars, Saturated Fat, Fibre and Salt, which it may lack.
_Avoid_: Nutrients, macros (for the whole set), nutrition facts, label, profile
_Polski_: Wartości odżywcze

**Nutrition Basis**:
Whether a Food's Nutrition Values are per 100 g or per 100 ml. Every Amount of that Food is in the same unit.
_Avoid_: Unit (alone), base, reference quantity
_Polski_: Podstawa; na 100 g, na 100 ml

**Calories**:
The energy in a Food, always in kcal. A label's kJ value is never stored.
_Avoid_: Energy (Context's word for how the User felt), kJ, kilocalories (in names)
_Polski_: Kalorie, kcal

**Macronutrient**:
Protein, Carbohydrates or Fat, in grams. Sugars count inside Carbohydrates and Saturated Fat inside Fat, as on a label.
_Avoid_: Macro (in names), carbs, nutrient
_Polski_: Białko, Węglowodany (Węgle where space is short), Tłuszcz; w tym cukry, w tym kwasy nasycone

**Fibre**:
Dietary fibre in grams, the only optional value with a daily target.
_Avoid_: Fiber, roughage
_Polski_: Błonnik

**Consistency Check**:
The test that Nutrition Values add up: the Macronutrients fit inside 100 g of the Basis and the Calories agree with them. The product form and the Label Scan run the same check, and a failure names the field that does not fit.
_Avoid_: Validation (alone), sanity check, macro check

**Nutrition Snapshot**:
A copy of a Food's Nutrition Values and Nutrition Basis taken when a Food Entry or an Ingredient is saved. Later changes to the Food do not reach it (Nutrition ADR 0002).
_Avoid_: Cached values, denormalised values, copy

### Servings

**Serving**:
A named Amount of one Food, such as "Opakowanie · 200 g" or "Łyżka · 15 g". A verified Catalog Product comes with curated household Servings, Open Food Facts gives a packaged Catalog Product its portion and package Servings, the User adds or overrides Servings on any Product, and a Recipe has one Serving, its Cooked Weight divided by its number of Servings.
_Avoid_: Portion, unit, measure, household measure
_Polski_: Porcja; Nowa porcja

**Amount**:
How much of a Food a Food Entry or an Ingredient holds, in grams or millilitres by the Food's Nutrition Basis. When the User picked a Serving, the Amount also keeps the Serving's name and how many of it, such as 1.5 packages.
_Avoid_: Quantity, weight (Body's word), size, grams (as a term)
_Polski_: Gramy, ml; "1,5 opakowania · 300 g"

**Default Serving**:
The Serving the "+" next to a Food logs without asking: the one the User last logged that Food with, or its first Serving when they never logged it.
_Avoid_: Quick serving, last portion, preset

### Lists

**Favourite**:
A Food the User starred to keep it one tap away.
_Avoid_: Bookmark, pin, saved food
_Polski_: Ulubione

**Recent Foods**:
The Foods the User logged in the last weeks, newest first, each with the Serving they last used.
_Avoid_: History, recents (in names), last eaten
_Polski_: Ostatnie

**Food Search**:
One query over the User's Recipes, their Personal Products, the Foods they have eaten before and the Catalog, answered in one section for each, in that order. A Food shows in one section only: one the User has eaten before shows under Jadłeś wcześniej (Nutrition ADR 0008).
_Avoid_: Lookup, product search (it also finds Recipes), autocomplete
_Polski_: Szukaj produktu albo marki; Twoje przepisy, Twoje produkty, Jadłeś wcześniej, Baza Open Food Facts

### Recipes

**Recipe**:
A dish the User cooks and logs again and again, saved once as Ingredients, a Cooked Weight and a number of Servings. Its Nutrition Values are per 100 g of the finished dish: its Ingredients' Nutrition Snapshots added up and divided by its Cooked Weight (Nutrition ADR 0008). Saving a Meal as a Recipe makes the Meal's Food Entries its Ingredients.
_Avoid_: Meal (a Meal is a part of a Day), dish, composite food, template (Training's word)
_Polski_: Przepis; Nowy przepis, Zapisz jako przepis

**Ingredient**:
One Food in a Recipe, with its Amount and Nutrition Snapshot. Changing the Recipe keeps the snapshot of an Ingredient whose Food stays in it.
_Avoid_: Component, item, Food (an Ingredient points to one)
_Polski_: Składnik

**Cooked Weight**:
What the whole finished dish of a Recipe weighs, in grams. Cooking adds or loses water, so it is weighed, not computed from the Ingredients. It cannot be lighter than the Ingredients' Macronutrients, or than 900 kcal per 100 g allows.
_Avoid_: Final weight, yield, total weight, Weigh-in (Body's word)
_Polski_: Waga po ugotowaniu

### The day

**Food Entry**:
One Food the User ate: its Day, Meal, Eaten At, Amount and Nutrition Snapshot. The phone picks its id, so sending it twice stores it once (Nutrition ADR 0002).
_Avoid_: Log, log item, record, Check-in (Context's word), Weigh-in (Body's word), food log
_Polski_: Wpis; pozycja

**Eaten At**:
The moment the User ate a Food Entry, with the UTC offset their phone had then. Its date in that offset is the Food Entry's Day, and its hour picks the default Meal (Nutrition ADR 0007). It defaults to the moment the User logs it.
_Avoid_: Timestamp, logged at, created at, time (alone)
_Polski_: Godzina

**Meal**:
The Food Entries of one Day under one of four kinds: Breakfast, Lunch, Dinner or Snack. The kind defaults from Eaten At. The Meal's time is the earliest Eaten At among its Food Entries, and changing it moves all of them.
_Avoid_: Eating occasion, meal slot, course, Recipe
_Polski_: Posiłek: Śniadanie, Obiad, Kolacja, Przekąska

**Food Day**:
Nutrition's view of one [Day](../telemetry/GLOSSARY.md#days-and-activities): its Meals, Food Entries, Intake, the Nutrition Goal in force and whether it is a Full Day.
_Avoid_: Diary, food log, daily log, Daily Telemetry (Telemetry's)
_Polski_: Dzień

**Intake**:
The Calories and Nutrition Values of a Day's or a Meal's Food Entries added up. A Food Entry's Intake is its Amount times its Nutrition Snapshot, rounded to whole kcal and tenths of a gram, and a Meal and a Day add up those rounded values, so the numbers on the screen add up.
_Avoid_: Consumption, total (alone), eaten, calories in
_Polski_: Zjedzone; Średnio jesz

**Remaining**:
The Nutrition Goal's Calories minus the Day's Intake. Below zero the screen says how far the Day is over the goal instead.
_Avoid_: Left, budget, balance (Energy Balance is Diagnostics' word)
_Polski_: Zostało na dziś; Ponad cel o

**Full Day**:
A Day the User closed, saying its Food Entries hold everything they ate. Every other Day is incomplete, and only Full Days reach [Energy Expenditure](../diagnostics/GLOSSARY.md#energy). Closing a Day leaves a **Day Closure**: the Day and the moment it was closed. Reopening removes it. A Full Day takes no new, changed or deleted Food Entries until it is reopened, and a Day without Food Entries cannot be closed.
_Avoid_: Complete day, finished day, locked day, logged day
_Polski_: Pełny dzień (Tak, dzień pełny), Dzień zamknięty, otwórz ponownie; dzień niepełny

**Copy from Yesterday**:
Logging chosen Food Entries of the day before again, into one Meal of the current Day, as new Food Entries.
_Avoid_: Duplicate, repeat meal, clone
_Polski_: Wczoraj; Skopiuj z wczoraj

### Goal

**Nutrition Goal**:
The daily Calories and the Protein Target per kilogram the User aims for, with the Reference Weight and the Pace they were set at and the first Day they apply to. A routine change applies from the next Day (Nutrition ADR 0004), while a revision from the account screen applies from today and clears any goal queued for a later Day; past Days always keep theirs (Nutrition ADR 0010).
_Avoid_: Target (alone), plan, budget, TDEE (that is Energy Expenditure)
_Polski_: Cel; Cel na dzień; Zrewiduj cel

**Starting Goal**:
The first Nutrition Goal, which the User sets by hand before Diagnostics knows their Energy Expenditure. It applies from the Day it is set.
_Avoid_: Initial goal, default goal, onboarding goal
_Polski_: Cel na start, cel startowy

**Protein Target**:
Grams of protein per kilogram of Reference Weight, and the grams a day that gives.
_Avoid_: Protein goal, protein ratio
_Polski_: Białko na kg masy; "165 g · 2,0 g/kg"

**Reference Weight**:
The [Weight Trend](../body/GLOSSARY.md#weight) the Nutrition Goal was set at, stored with it, so the Protein Target in grams never changes with later Weigh-ins.
_Avoid_: Body weight, current weight, goal weight
_Polski_: "przy 82 kg"

**Derived Targets**:
The daily Fat, Carbohydrate and Fibre grams Nutrition computes from a Nutrition Goal (Nutrition ADR 0004). The User does not set them.
_Avoid_: Macro goals, secondary goals, macro split
_Polski_: Węglowodany, Tłuszcz, Błonnik ("142 / 260 g")

**Pace**:
How fast the User wants their Weight Trend to change per week: maintain, −0.25 kg or −0.5 kg. A Nutrition Goal set from Diagnostics' Goal Proposal keeps its Pace; a Starting Goal has none.
_Avoid_: Rate, speed, deficit, Weekly Change (Body's measured value)
_Polski_: Tempo na tydzień: Utrzymanie, −0,25 kg, −0,5 kg

### Scanning

**Barcode Scan**:
Reading a package's Barcode with the phone's camera to find its Product.
_Avoid_: Scan (alone), lookup
_Polski_: Kod; Skaner kodu, Kod kreskowy · szukam, Wpisz kod ręcznie

**Label Scan**:
Reading the nutrition table printed on a package with the phone's camera, live, to fill a Personal Product's Nutrition Values (Nutrition ADR 0003).
_Avoid_: OCR (in names), photo, label photo, AI scan
_Polski_: Etykieta; Skaner etykiety, Odczytane z etykiety

**Confirmed Field**:
A value the Label Scan read the same in several frames in a row. Only Confirmed Fields leave the scanner; a field it cannot confirm stays empty.
_Avoid_: Detected value, recognised field, guess
_Polski_: odczytane i potwierdzone; potwierdzam…; nieczytelne

### On the phone

**Food Journal**:
The phone's own copy of the User's nutrition data: the Food Days it fetched, Recent Foods, Favourites, Personal Products, Recipes and the Nutrition Goals, with the Journal Writes it has not sent yet. The Day the app shows is the saved Day with the Journal Writes applied (Nutrition ADR 0009).
_Avoid_: Cache (alone), offline store, local DB
_Polski_: Bez sieci · dane z 13:05

**Journal Write**:
One change the User made on the phone, kept until the api has it: logging Food Entries, changing or deleting one, moving a Meal, closing or reopening a Food Day. Journal Writes are sent one at a time, in the order they were made.
_Avoid_: Mutation, outbox item, pending request, sync job
_Polski_: Nowe wpisy zapiszę na telefonie i wyślę, gdy wróci zasięg

**Rejected Write**:
A Journal Write the api refused for a reason a retry cannot fix, such as a Food Day closed meanwhile. It is set aside and shown to the User; the Journal Writes after it are still sent.
_Avoid_: Failed write, conflict, error
_Polski_: Część zmian z telefonu nie trafiła do dziennika
