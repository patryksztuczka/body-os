import {
  FoodJournalStorageError,
  FoodJournalStore,
  JournalWrite,
  searchWords,
} from "@body-os/client-runtime/nutrition";
import type { CachePatch } from "@body-os/client-runtime/nutrition";
import type { CatalogCode } from "@body-os/domain/nutrition/catalog-product";
import { brandOf, Food, foodReferenceOf } from "@body-os/domain/nutrition/food";
import { entriesOf } from "@body-os/domain/nutrition/food-day";
import { FoodEntry } from "@body-os/domain/nutrition/food-entry";
import type { FoodReference } from "@body-os/domain/nutrition/food-reference";
import { NutritionGoal } from "@body-os/domain/nutrition/nutrition-goal";
import { Product } from "@body-os/domain/nutrition/product";
import { RecentFood } from "@body-os/domain/nutrition/recent-food";
import { Recipe } from "@body-os/domain/nutrition/recipe";
import type { Day } from "@body-os/domain/telemetry/day";
import { Array as Arr, DateTime, Effect, Layer, Option, Schema, Semaphore } from "effect";

import { foodKey } from "../food-reference.ts";

type SqlValue = string | number | null;

type SqlRow = Readonly<Record<string, string | number | bigint | null | ArrayBufferView>>;

export interface SqliteDatabase {
  readonly execAsync: (source: string) => Promise<void>;
  readonly runAsync: (source: string, params: Array<SqlValue>) => Promise<object>;
  readonly getAllAsync: (source: string, params: Array<SqlValue>) => Promise<Array<SqlRow>>;
  readonly closeAsync: () => Promise<void>;
}

const SCHEMA_VERSION = 2;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS food_days (
  day TEXT PRIMARY KEY,
  goal TEXT,
  closed_at TEXT,
  saved_at TEXT
);
CREATE TABLE IF NOT EXISTS food_entries (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  entry TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS food_entries_by_day ON food_entries (day);
CREATE TABLE IF NOT EXISTS nutrition_goals (
  applies_from TEXT PRIMARY KEY,
  goal TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS foods (
  key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  barcode TEXT,
  words TEXT NOT NULL,
  food TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS foods_by_barcode ON foods (barcode);
CREATE TABLE IF NOT EXISTS eaten_foods (
  key TEXT PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS food_lists (
  name TEXT PRIMARY KEY,
  items TEXT NOT NULL,
  saved_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS journal_writes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  write TEXT NOT NULL,
  rejection TEXT
);
`;

const CLEAR_FOOD_CACHE = `
DELETE FROM foods;
DELETE FROM eaten_foods;
DELETE FROM food_lists;
`;

const SEARCH_LIMIT = 50;

const UtcString = Schema.NullOr(Schema.DateTimeUtcFromString);

const VersionRow = Schema.Struct({ user_version: Schema.Int });

const DayRow = Schema.Struct({
  goal: Schema.NullOr(Schema.fromJsonString(NutritionGoal)),
  closed_at: UtcString,
  saved_at: UtcString,
});

const EntryRow = Schema.Struct({ entry: Schema.fromJsonString(FoodEntry) });

const GoalRow = Schema.Struct({ goal: Schema.fromJsonString(NutritionGoal) });

const FoodRow = Schema.Struct({ food: Schema.fromJsonString(Food) });

const ProductRow = Schema.Struct({ food: Schema.fromJsonString(Product) });

const listRow = <A, I>(item: Schema.Codec<A, I>) =>
  Schema.Struct({
    items: Schema.fromJsonString(Schema.Array(item)),
    saved_at: Schema.DateTimeUtcFromString,
  });

const WriteRow = Schema.Struct({ seq: Schema.Int, write: Schema.fromJsonString(JournalWrite) });

const RejectedRow = Schema.Struct({ ...WriteRow.fields, rejection: Schema.String });

const isoOf = (time: DateTime.Utc | null) => (time === null ? null : DateTime.formatIso(time));

const wordsOf = (food: Food) => ` ${searchWords(`${food.name} ${brandOf(food) ?? ""}`).join(" ")} `;

const barcodeOf = (food: Food) =>
  Food.match(food, {
    CatalogProduct: ({ barcode }) => barcode,
    PersonalProduct: ({ barcode }) => barcode,
    Recipe: () => null,
  });

export const foodJournalStoreLayer = (
  open: Effect.Effect<SqliteDatabase, FoodJournalStorageError>,
): Layer.Layer<FoodJournalStore, FoodJournalStorageError> =>
  Layer.effect(
    FoodJournalStore,
    Effect.gen(function* () {
      const db = yield* Effect.acquireRelease(open, (opened) =>
        Effect.ignore(
          Effect.tryPromise({ try: () => opened.closeAsync(), catch: () => undefined }),
        ),
      );

      const lock = yield* Semaphore.make(1);

      const failed = (operation: string) => (cause: unknown) =>
        new FoodJournalStorageError({ operation, cause });

      const exec = (operation: string, source: string) =>
        Effect.tryPromise({ try: () => db.execAsync(source), catch: failed(operation) });

      const run = (operation: string, source: string, params: Array<SqlValue> = []) =>
        Effect.asVoid(
          Effect.tryPromise({ try: () => db.runAsync(source, params), catch: failed(operation) }),
        );

      const rows = <A, I>(
        operation: string,
        schema: Schema.Codec<A, I>,
        source: string,
        params: Array<SqlValue> = [],
      ) =>
        Effect.tryPromise({
          try: () => db.getAllAsync(source, params),
          catch: failed(operation),
        }).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Schema.Array(schema))),
          Effect.mapError(failed(operation)),
        );

      const json = <A, I>(operation: string, schema: Schema.Codec<A, I>, value: A) =>
        Schema.encodeEffect(Schema.fromJsonString(schema))(value).pipe(
          Effect.mapError(failed(operation)),
        );

      const serialized = <A>(effect: Effect.Effect<A, FoodJournalStorageError>) =>
        Semaphore.withPermits(lock, 1)(effect);

      const transaction = <A>(
        operation: string,
        effect: Effect.Effect<A, FoodJournalStorageError>,
      ) =>
        serialized(
          Effect.gen(function* () {
            yield* exec(operation, "BEGIN IMMEDIATE");

            return yield* effect.pipe(
              Effect.tap(() => exec(operation, "COMMIT")),
              Effect.tapError(() => Effect.ignore(exec(operation, "ROLLBACK"))),
            );
          }),
        );

      const [version] = yield* rows(
        "read the food journal version",
        VersionRow,
        "PRAGMA user_version",
      );

      const currentVersion = version?.user_version ?? 0;

      if (currentVersion < SCHEMA_VERSION) {
        yield* transaction(
          "create the food journal",
          Effect.gen(function* () {
            yield* exec("create the food journal", SCHEMA);

            if (currentVersion >= 1 && currentVersion < 2) {
              yield* exec("clear cached foods", CLEAR_FOOD_CACHE);
            }

            yield* exec(
              "update the food journal version",
              `PRAGMA user_version = ${SCHEMA_VERSION}`,
            );
          }),
        );
      }

      const upsertEntries = (operation: string, entries: ReadonlyArray<FoodEntry>) =>
        Effect.forEach(
          entries,
          (entry) =>
            Effect.flatMap(json(operation, FoodEntry, entry), (encoded) =>
              run(
                operation,
                "INSERT INTO food_entries (id, day, entry) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET day = excluded.day, entry = excluded.entry",
                [entry.id, entry.day, encoded],
              ),
            ),
          { discard: true },
        );

      const saveGoal = (operation: string, goal: NutritionGoal) =>
        Effect.flatMap(json(operation, NutritionGoal, goal), (encoded) =>
          run(
            operation,
            "INSERT INTO nutrition_goals (applies_from, goal) VALUES (?, ?) ON CONFLICT (applies_from) DO UPDATE SET goal = excluded.goal",
            [goal.appliesFrom, encoded],
          ),
        );

      const upsertFoods = (operation: string, foods: ReadonlyArray<Food>) =>
        Effect.forEach(
          foods,
          (food) =>
            Effect.flatMap(json(operation, Food, food), (encoded) =>
              run(
                operation,
                "INSERT INTO foods (key, kind, barcode, words, food) VALUES (?, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET kind = excluded.kind, barcode = excluded.barcode, words = excluded.words, food = excluded.food",
                [
                  foodKey(foodReferenceOf(food)),
                  food._tag,
                  barcodeOf(food),
                  wordsOf(food),
                  encoded,
                ],
              ),
            ),
          { discard: true },
        );

      const applyPatch = (operation: string, patch: CachePatch) =>
        Effect.gen(function* () {
          yield* upsertEntries(operation, patch.upsert);
          yield* Effect.forEach(
            patch.remove,
            (id) => run(operation, "DELETE FROM food_entries WHERE id = ?", [id]),
            { discard: true },
          );
          yield* Effect.forEach(
            patch.closures,
            ({ day, closedAt }) =>
              run(
                operation,
                "INSERT INTO food_days (day, closed_at) VALUES (?, ?) ON CONFLICT (day) DO UPDATE SET closed_at = excluded.closed_at",
                [day, isoOf(closedAt)],
              ),
            { discard: true },
          );
        });

      const saveList = <A, I>(
        operation: string,
        name: string,
        item: Schema.Codec<A, I>,
        items: ReadonlyArray<A>,
        savedAt: DateTime.Utc,
      ) =>
        Effect.flatMap(json(operation, Schema.Array(item), items), (encoded) =>
          run(
            operation,
            "INSERT INTO food_lists (name, items, saved_at) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET items = excluded.items, saved_at = excluded.saved_at",
            [name, encoded, DateTime.formatIso(savedAt)],
          ),
        );

      const savedList = <A, I>(operation: string, name: string, item: Schema.Codec<A, I>) =>
        serialized(
          Effect.map(
            rows(
              operation,
              listRow(item),
              "SELECT items, saved_at FROM food_lists WHERE name = ?",
              [name],
            ),
            (found) =>
              Option.map(Arr.head(found), (row) => ({ items: row.items, savedAt: row.saved_at })),
          ),
        );

      const firstFood = <A>(found: ReadonlyArray<{ readonly food: A }>) =>
        Option.map(Arr.head(found), ({ food }) => food);

      const referenceKey = (reference: FoodReference) => foodKey(reference);

      return FoodJournalStore.of({
        saveFoodDay: (foodDay, savedAt) =>
          transaction(
            "save a Food Day",
            Effect.gen(function* () {
              const operation = "save a Food Day";

              const goal =
                foodDay.goal === null ? null : yield* json(operation, NutritionGoal, foodDay.goal);

              yield* run(
                operation,
                "INSERT INTO food_days (day, goal, closed_at, saved_at) VALUES (?, ?, ?, ?) ON CONFLICT (day) DO UPDATE SET goal = excluded.goal, closed_at = excluded.closed_at, saved_at = excluded.saved_at",
                [foodDay.day, goal, isoOf(foodDay.closedAt), DateTime.formatIso(savedAt)],
              );
              yield* run(operation, "DELETE FROM food_entries WHERE day = ?", [foodDay.day]);
              yield* upsertEntries(operation, entriesOf(foodDay));

              if (foodDay.goal !== null) yield* saveGoal(operation, foodDay.goal);
            }),
          ),
        foodDay: (day: Day) =>
          serialized(
            Effect.gen(function* () {
              const operation = "read a Food Day";

              const [saved] = yield* rows(
                operation,
                DayRow,
                "SELECT goal, closed_at, saved_at FROM food_days WHERE day = ?",
                [day],
              );

              const entries = yield* rows(
                operation,
                EntryRow,
                "SELECT entry FROM food_entries WHERE day = ?",
                [day],
              );

              return {
                entries: entries.map(({ entry }) => entry),
                goal: saved?.goal ?? null,
                closedAt: saved?.closed_at ?? null,
                savedAt: saved?.saved_at ?? null,
              };
            }),
          ),
        goals: serialized(
          Effect.map(
            rows("read the Nutrition Goals", GoalRow, "SELECT goal FROM nutrition_goals"),
            (found) => found.map(({ goal }) => goal),
          ),
        ),
        saveGoal: (goal) => serialized(saveGoal("save a Nutrition Goal", goal)),
        entry: (id) =>
          serialized(
            Effect.map(
              rows("read a Food Entry", EntryRow, "SELECT entry FROM food_entries WHERE id = ?", [
                id,
              ]),
              (found) => Option.map(Arr.head(found), ({ entry }) => entry),
            ),
          ),
        patch: (patch) =>
          transaction(
            "update the saved Food Days",
            applyPatch("update the saved Food Days", patch),
          ),
        saveFoods: (foods) => transaction("save Foods", upsertFoods("save Foods", foods)),
        removeFood: (reference) =>
          serialized(
            run("forget a Food", "DELETE FROM foods WHERE key = ?", [referenceKey(reference)]),
          ),
        food: (reference) =>
          serialized(
            Effect.map(
              rows("read a Food", FoodRow, "SELECT food FROM foods WHERE key = ?", [
                referenceKey(reference),
              ]),
              firstFood,
            ),
          ),
        ownProduct: (barcode: CatalogCode) =>
          serialized(
            Effect.map(
              rows(
                "find a Product by its Barcode",
                ProductRow,
                "SELECT food FROM foods WHERE barcode = ? AND (kind = 'PersonalProduct' OR key IN (SELECT key FROM eaten_foods)) ORDER BY kind = 'PersonalProduct' DESC LIMIT 1",
                [barcode],
              ),
              firstFood,
            ),
          ),
        searchOwnFoods: (words) =>
          serialized(
            Effect.map(
              rows(
                "search your own Foods",
                FoodRow,
                `SELECT food FROM foods WHERE (kind <> 'CatalogProduct' OR key IN (SELECT key FROM eaten_foods))${words
                  .map(() => " AND instr(words, ?) > 0")
                  .join("")} ORDER BY words LIMIT ${SEARCH_LIMIT}`,
                words.map((word) => ` ${word}`),
              ),
              (found) => found.map(({ food }) => food),
            ),
          ),
        saveRecentFoods: (foods, savedAt) =>
          transaction(
            "save Recent Foods",
            Effect.gen(function* () {
              const operation = "save Recent Foods";

              yield* saveList(operation, "recentFoods", RecentFood, foods, savedAt);
              yield* upsertFoods(
                operation,
                foods.map(({ food }) => food),
              );
              yield* run(operation, "DELETE FROM eaten_foods");
              yield* Effect.forEach(
                foods,
                ({ food }) =>
                  run(operation, "INSERT OR IGNORE INTO eaten_foods (key) VALUES (?)", [
                    foodKey(foodReferenceOf(food)),
                  ]),
                { discard: true },
              );
            }),
          ),
        recentFoods: savedList("read Recent Foods", "recentFoods", RecentFood),
        saveFavourites: (foods, savedAt) =>
          transaction(
            "save Favourites",
            Effect.andThen(
              saveList("save Favourites", "favourites", Food, foods, savedAt),
              upsertFoods("save Favourites", foods),
            ),
          ),
        favourites: savedList("read Favourites", "favourites", Food),
        saveRecipes: (recipes, savedAt) =>
          transaction(
            "save Recipes",
            Effect.gen(function* () {
              const operation = "save Recipes";

              yield* saveList(operation, "recipes", Recipe, recipes, savedAt);
              yield* run(operation, "DELETE FROM foods WHERE kind = 'Recipe'");
              yield* upsertFoods(operation, recipes);
            }),
          ),
        recipes: savedList("read Recipes", "recipes", Recipe),
        pending: serialized(
          rows(
            "read the queued writes",
            WriteRow,
            "SELECT seq, write FROM journal_writes WHERE rejection IS NULL ORDER BY seq",
          ),
        ),
        rejected: serialized(
          Effect.map(
            rows(
              "read the refused writes",
              RejectedRow,
              "SELECT seq, write, rejection FROM journal_writes WHERE rejection IS NOT NULL ORDER BY seq",
            ),
            (found) =>
              found.map(({ seq, write, rejection }) => ({ seq, write, reason: rejection })),
          ),
        ),
        amend: ({ replace, remove, append }) =>
          transaction(
            "queue a write",
            Effect.gen(function* () {
              const operation = "queue a write";

              for (const { seq, write } of replace) {
                const encoded = yield* json(operation, JournalWrite, write);

                yield* run(operation, "UPDATE journal_writes SET write = ? WHERE seq = ?", [
                  encoded,
                  seq,
                ]);
              }

              for (const seq of remove) {
                yield* run(operation, "DELETE FROM journal_writes WHERE seq = ?", [seq]);
              }

              for (const write of append) {
                const encoded = yield* json(operation, JournalWrite, write);

                yield* run(operation, "INSERT INTO journal_writes (write) VALUES (?)", [encoded]);
              }
            }),
          ),
        settle: (seq, patch) =>
          transaction(
            "settle a sent write",
            Effect.andThen(
              run("settle a sent write", "DELETE FROM journal_writes WHERE seq = ?", [seq]),
              applyPatch("settle a sent write", patch),
            ),
          ),
        reject: (seq, reason) =>
          serialized(
            run(
              "set aside a refused write",
              "UPDATE journal_writes SET rejection = ? WHERE seq = ?",
              [reason, seq],
            ),
          ),
        dismissRejected: serialized(
          run(
            "forget the refused writes",
            "DELETE FROM journal_writes WHERE rejection IS NOT NULL",
          ),
        ),
      });
    }),
  );
