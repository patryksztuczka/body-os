# Context map

## Contexts

- [Identity](./docs/internals/identity/GLOSSARY.md): owns every User, how they sign in and their Sessions, and which MCP clients may act for them. Sign-in runs on better-auth (Identity ADR 0001).
- [Telemetry](./docs/internals/telemetry/GLOSSARY.md): owns what the watch measured. It syncs a User's data from Garmin Connect through a Telemetry Provider and keeps one Daily Telemetry record per Day and one Activity per workout. It owns the Day and the Night every other context dates its records by.
- [Body](./docs/internals/body/GLOSSARY.md): owns the body's shape and blood. It keeps Weigh-ins, Circumferences and Lab Panels, and derives the Weight Trend, WHtR and the US Navy Estimate.
- [Context](./docs/internals/context/GLOSSARY.md): owns the daily Check-in (Tags, Energy, Soreness and a Note) and the Drinks the User marks with one tap (coffee, alcohol, glasses of water against a Water Goal), the things a watch cannot see.
- [Diagnostics](./docs/internals/diagnostics/GLOSSARY.md): owns what the data means. It computes each Signal's Baseline, runs the Diagnostic Rules of the four Pillars, finds Tag Correlations, runs Experiments, and answers with the Daily Cockpit and the Period Diagnosis.
- [Training](./docs/internals/training/GLOSSARY.md): owns the gym. It keeps the Exercise Catalog, Templates, Planned Workouts, Strength Sessions and their Sets, and derives e1RM and Weekly Volume. It sends Planned Workouts to the watch and turns what the watch recorded into Workout Drafts, through a Workout Sync Provider.
- [Nutrition](./docs/internals/nutrition/GLOSSARY.md): owns what the User eats, shown as "Jedzenie". It keeps the Catalog (a copy of the products Open Food Facts lists as sold in Poland), Personal Products, Servings, Favourites, Recipes, Food Entries in Meals, the Nutrition Goal and the Full Days, and dates each Food Entry by Telemetry's Day.

## Relationships

- **Identity → every context**: every other context references a User by id only and learns the caller from Identity's authentication middleware, which provides the Current User to each request. No context reads Identity's tables.
- **Telemetry → Diagnostics**: Diagnostics reads Daily Telemetry and Activities through Telemetry's service and treats each Core Metric as a Signal. Secondary Metrics never reach a Diagnostic Rule. Diagnostics never talks to Garmin.
- **Telemetry → Training**: Training reads Activities to find the strength workouts that have no Strength Session yet. A Strength Session may reference the Activity the watch recorded for it, by id only, with no foreign key between the two contexts. Training does not copy the Activity's heart rate or Training Load; it reads them from Telemetry.
- **Body → Diagnostics**: Diagnostics reads Weigh-ins, the Weight Trend, Weekly Change, Waist and Lab Results through Body's service. The Optimal Range belongs to Body, so where a Lab Result falls against it is Body's answer, and Diagnostics' Health rules read that answer.
- **Context → Diagnostics**: Diagnostics reads Check-ins through Context's service. A Tag on a Day lines up with the Night that ends on the next Day.
- **Training → Diagnostics**: Diagnostics reads e1RM per Exercise, Weekly Volume and Strength Sessions through Training's service.
- **Nutrition → Diagnostics**: Diagnostics reads Food Entries with their Eaten At, each Day's Intake, the Full Days and the Nutrition Goal through Nutrition's service. It computes Energy Expenditure from Intake on Full Days and Body's Weight Trend (Diagnostics ADR 0001); the watch takes no part. Its food rules join the existing Pillars: protein and the energy balance go to Body Composition, the Late Meal to Well-being next to the nocturnal recovery rule. There is no fifth Pillar.
- **Nutrition reads neither Body nor Telemetry**, apart from dating its records by Telemetry's Day. A Nutrition Goal stores its Protein Target per kilogram together with the Reference Weight it was set at, so the grams follow from the goal alone (Nutrition ADR 0004). The client takes that weight from Body's Weight Trend when the User sets the goal.
- **Telemetry, Body, Context, Training and Nutrition read nothing from each other** except the Telemetry → Training reference above, and nothing from Diagnostics. Diagnostics sits downstream of all five and upstream of none. It writes only its own Experiments and Adherence, never another context's data, so the recovery signal on the training screen is a Finding of the Training Pillar, not something Training computes.

These boundaries hold whatever the code looks like:

- **Only `packages/garmin` talks to Garmin Connect, and it serves two ports.** `TelemetryProvider` belongs to Telemetry and only reads; `WorkoutSyncProvider` belongs to Training, sends and schedules Planned Workouts and reads the sets of a strength Activity (Training ADR 0003). Neither context imports the package: composition roots provide it (root ADR 0007).
- **Body never reads Apple Health.** The iPhone app reads the scale's Weigh-ins from Apple Health and sends them to Body through Body's contract, like any other client.
- **Nothing calls Open Food Facts at request time.** Nutrition searches and scans against its own Catalog, which a Catalog Import refreshes from a dump (Nutrition ADR 0001, Nutrition ADR 0005).
- **The api reads no camera frames and runs no language model for food.** The iPhone reads Barcodes and labels on the device and sends Nutrition numbers (Nutrition ADR 0003).

## Where each context's documents live

Each context keeps its glossary, its ADRs and any module files in its own folder under [docs/internals](./docs/internals). Decisions that belong to no single context live in [docs/internals/system/adr](./docs/internals/system/adr).

| Context            | Docs                                                       | Code                                                                                                                                                                                                                           | ADRs cited as   |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| Identity           | [docs/internals/identity](./docs/internals/identity)       | `packages/auth`, `packages/core/src/identity`, `packages/domain/src/identity`, `apps/api/src/capabilities/identity.capabilities.ts`, `packages/client-runtime/src/identity`, `apps/web/src/features/auth`, `apps/cli/src/user` | Identity ADR    |
| Telemetry          | [docs/internals/telemetry](./docs/internals/telemetry)     | `packages/core/src/telemetry`, `packages/domain/src/telemetry`, `apps/api/src/capabilities/telemetry.capabilities.ts`, `packages/garmin`                                                                                       | Telemetry ADR   |
| Body               | [docs/internals/body](./docs/internals/body)               | `packages/core/src/body`, `packages/domain/src/body`, `apps/api/src/capabilities/body.capabilities.ts`                                                                                                                         | Body ADR        |
| Context            | [docs/internals/context](./docs/internals/context)         | `packages/core/src/context`, `packages/domain/src/context`, `apps/api/src/capabilities/context.capabilities.ts`                                                                                                                | Context ADR     |
| Diagnostics        | [docs/internals/diagnostics](./docs/internals/diagnostics) | `packages/core/src/diagnostics`, `packages/domain/src/diagnostics`, `apps/api/src/capabilities/diagnostics.capabilities.ts`                                                                                                    | Diagnostics ADR |
| Training           | [docs/internals/training](./docs/internals/training)       | `packages/core/src/training`, `packages/domain/src/training`, `apps/api/src/capabilities/training.capabilities.ts`, `apps/cli/src/training`, `packages/garmin`                                                                 | Training ADR    |
| Nutrition          | [docs/internals/nutrition](./docs/internals/nutrition)     | `packages/core/src/nutrition`, `packages/domain/src/nutrition`, `apps/api/src/capabilities/nutrition.capabilities.ts`, `packages/client-runtime/src/nutrition`, `apps/mobile/modules/food-scanner`, `apps/cli/src/nutrition`   | Nutrition ADR   |
| none (system-wide) | [docs/internals/system](./docs/internals/system)           |                                                                                                                                                                                                                                | root ADR        |

Identity has no folder in `packages/core` yet: better-auth holds its rules, and the adapter in `packages/auth` maps them to the contract. It gets one when Identity grows rules of its own.

Context keeps its Check-ins in `packages/database` and dates them by Telemetry's Day, whose schema lives in `packages/domain/src/telemetry`. Telemetry, Body, Context, Training, Diagnostics and Nutrition have code in place. The Code column names the folders each context keeps its code in, following [AGENTS.md](./AGENTS.md#where-things-go); each context's stores go in `packages/database` and its client atoms in `packages/client-runtime/src/<context>`.
