import { FavouriteStore, PersonalProductStore, ServingStore } from "@body-os/core/nutrition";
import type { PersonalProductRecord } from "@body-os/core/nutrition";
import type { UserId } from "@body-os/domain/identity/user";
import { Barcode, Brand, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { NutritionValues } from "@body-os/domain/nutrition/nutrition-values";
import { PersonalProductId } from "@body-os/domain/nutrition/personal-product";
import { ProductReference } from "@body-os/domain/nutrition/product";
import { Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { assert, describe, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";

import { FavouriteRepository } from "./favourite.repository.ts";
import { PersonalProductRepository } from "./personal-product.repository.ts";
import { ServingRepository } from "./serving.repository.ts";
import { PgTestLayer } from "./testing/pg-test.ts";
import { insertUser } from "./testing/users.ts";

const PersonalProductsOnPostgres = Layer.mergeAll(
  PersonalProductRepository.layer,
  ServingRepository.layer,
  FavouriteRepository.layer,
).pipe(Layer.provideMerge(PgTestLayer));

const savedAt = DateTime.makeUnsafe("2026-12-01T12:00:00.000Z");

const values = new NutritionValues({
  calories: 133,
  protein: 18,
  carbohydrates: 3.5,
  fat: 4,
  sugars: 3.5,
  saturatedFat: 2.5,
  fibre: null,
  salt: 0.1,
});

const record = (
  userId: UserId,
  name: string,
  barcode: string | null = null,
): PersonalProductRecord => ({
  userId,
  barcode: barcode === null ? null : Barcode.make(barcode),
  name: ProductName.make(name),
  brand: Brand.make("Piątnica"),
  nutritionBasis: "g",
  nutritionValues: values,
  savedAt,
});

const serving = (name: string, amount: number) =>
  new Serving({ name: ServingName.make(name), amount });

const insert = (product: PersonalProductRecord, servings: ReadonlyArray<Serving> = []) =>
  Effect.gen(function* () {
    const store = yield* PersonalProductStore;

    return yield* store.insert(product, servings).pipe(Effect.flatMap(Effect.fromOption));
  });

const servingsOf = (product: { readonly servings: ReadonlyArray<Serving> }) =>
  product.servings.map(({ name, amount }) => `${name} ${amount}`);

describe("PersonalProductStore, ServingStore and FavouriteStore on Postgres", () => {
  layer(PersonalProductsOnPostgres)((it) => {
    it.effect(
      "saves a Personal Product with its Servings and reads it back by id and Barcode",
      () =>
        Effect.gen(function* () {
          const userId = yield* insertUser("user-saves");
          const store = yield* PersonalProductStore;

          const created = yield* insert(record(userId, "Twaróg półtłusty", "5900820000165"), [
            serving("Opakowanie", 200),
            serving("Łyżka", 15),
          ]);

          const byId = yield* store.findById(userId, created.id);

          const byBarcode = yield* store.findFirstByBarcode(userId, [
            Barcode.make("5900000000000"),
            Barcode.make("5900820000165"),
          ]);

          const othersView = yield* store.findById(yield* insertUser("user-other"), created.id);

          assert.deepStrictEqual(servingsOf(created), ["Opakowanie 200", "Łyżka 15"]);
          assert.deepStrictEqual(created.nutritionValues, values);
          assert.deepStrictEqual(
            Option.map(byId, ({ name }) => name),
            Option.some(created.name),
          );
          assert.deepStrictEqual(
            Option.map(byBarcode, ({ id }) => id),
            Option.some(created.id),
          );
          assert.isTrue(Option.isNone(othersView));
        }),
    );

    it.effect("refuses a second Personal Product with the same Barcode for one User", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-barcode-twice");
        const store = yield* PersonalProductStore;

        yield* insert(record(userId, "Skyr", "5900820021474"));

        const second = yield* store.insert(record(userId, "Skyr 2", "5900820021474"), []);
        const noBarcode = yield* store.insert(record(userId, "Domowy chleb"), []);

        const otherUser = yield* store.insert(
          record(yield* insertUser("user-barcode-other"), "Skyr", "5900820021474"),
          [],
        );

        assert.isTrue(Option.isNone(second));
        assert.isTrue(Option.isSome(noBarcode));
        assert.isTrue(Option.isSome(otherUser));
      }),
    );

    it.effect("searches only the User's Personal Products, by word prefix and despite a typo", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-searches");
        const store = yield* PersonalProductStore;

        yield* insert(record(userId, "Twaróg półtłusty"));
        yield* insert(record(userId, "Twaróg chudy"));
        yield* insert(record(userId, "Owsianka"));
        yield* insert(record(yield* insertUser("user-searches-other"), "Twaróg wiejski"));

        const prefixed = yield* store.search(userId, ["twarog"], "prefix", 1);
        const similar = yield* store.search(userId, ["owsinka"], "similar", 20);

        assert.strictEqual(prefixed.count, 2);
        assert.deepStrictEqual(
          prefixed.products.map(({ name }) => name),
          ["Twaróg chudy"],
        );
        assert.deepStrictEqual(
          similar.products.map(({ name }) => name),
          ["Owsianka"],
        );
      }),
    );

    it.effect("replaces a Personal Product's values and keeps its Servings", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-replaces");
        const store = yield* PersonalProductStore;
        const created = yield* insert(record(userId, "Jogurt"), [serving("Kubek", 150)]);

        const replaced = yield* store.replace(created.id, {
          ...record(userId, "Jogurt grecki", "5900000000017"),
          nutritionBasis: "ml",
        });

        const missing = yield* store.replace(
          PersonalProductId.make("00000000-0000-4000-8000-000000000000"),
          record(userId, "Nic"),
        );

        const othersProduct = yield* store.replace(
          created.id,
          record(yield* insertUser("user-replaces-other"), "Cudzy"),
        );

        assert.deepStrictEqual(
          Option.map(replaced, ({ name, barcode, nutritionBasis, servings }) => ({
            name,
            barcode,
            nutritionBasis,
            servings: servingsOf({ servings }),
          })),
          Option.some({
            name: ProductName.make("Jogurt grecki"),
            barcode: Barcode.make("5900000000017"),
            nutritionBasis: "ml" as const,
            servings: ["Kubek 150"],
          }),
        );
        assert.isTrue(Option.isNone(missing));
        assert.isTrue(Option.isNone(othersProduct));
      }),
    );

    it.effect("saves Servings of Catalog and Personal Products, one per name", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-servings");
        const servings = yield* ServingStore;
        const personal = yield* PersonalProductStore;
        const created = yield* insert(record(userId, "Masło orzechowe"));

        const skyr = ProductReference.cases.CatalogProduct.make({
          barcode: Barcode.make("5900820021474"),
        });

        yield* servings.save(userId, skyr, serving("Łyżka", 15), savedAt);
        yield* servings.save(userId, skyr, serving("Miseczka", 150), savedAt);
        yield* servings.save(userId, skyr, serving("łyżka", 20), savedAt);
        yield* servings.save(
          userId,
          ProductReference.cases.PersonalProduct.make({ id: created.id }),
          serving("Łyżeczka", 5),
          savedAt,
        );
        yield* servings.save(
          yield* insertUser("user-servings-other"),
          skyr,
          serving("Kubek", 1),
          savedAt,
        );

        const catalogServings = yield* servings.listForCatalogProducts(userId, [
          Barcode.make("5900820021474"),
        ]);

        const withServing = yield* personal.findById(userId, created.id);

        assert.deepStrictEqual(
          catalogServings.map(
            ({ barcode, serving }) => `${barcode} ${serving.name} ${serving.amount}`,
          ),
          ["5900820021474 łyżka 20", "5900820021474 Miseczka 150"],
        );
        assert.deepStrictEqual(Option.map(withServing, servingsOf), Option.some(["Łyżeczka 5"]));
      }),
    );

    it.effect("stars a Food once, lists the newest first and unstars it", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-stars");
        const favourites = yield* FavouriteStore;
        const created = yield* insert(record(userId, "Owsianka domowa"));

        const skyr = ProductReference.cases.CatalogProduct.make({
          barcode: Barcode.make("5900820021474"),
        });

        const owsianka = ProductReference.cases.PersonalProduct.make({ id: created.id });

        yield* favourites.add(userId, skyr, savedAt);
        yield* favourites.add(userId, owsianka, DateTime.add(savedAt, { hours: 1 }));
        yield* favourites.add(userId, skyr, DateTime.add(savedAt, { hours: 2 }));

        const starred = yield* favourites.list(userId);

        yield* favourites.remove(userId, skyr);
        yield* favourites.remove(userId, skyr);

        assert.deepStrictEqual(starred, [owsianka, skyr]);
        assert.deepStrictEqual(yield* favourites.list(userId), [owsianka]);
      }),
    );

    it.effect(
      "moves the Favourite of a Catalog Product to the Personal Product correcting it",
      () =>
        Effect.gen(function* () {
          const userId = yield* insertUser("user-corrects");
          const favourites = yield* FavouriteStore;

          yield* favourites.add(
            userId,
            ProductReference.cases.CatalogProduct.make({ barcode: Barcode.make("0012345678905") }),
            savedAt,
          );

          const corrected = yield* insert(record(userId, "Peanut butter", "012345678905"));

          assert.deepStrictEqual(yield* favourites.list(userId), [
            ProductReference.cases.PersonalProduct.make({ id: corrected.id }),
          ]);
        }),
    );

    it.effect("deletes a Personal Product with its Servings and Favourite", () =>
      Effect.gen(function* () {
        const userId = yield* insertUser("user-deletes");
        const store = yield* PersonalProductStore;
        const favourites = yield* FavouriteStore;
        const created = yield* insert(record(userId, "Chleb"), [serving("Kromka", 40)]);

        yield* favourites.add(
          userId,
          ProductReference.cases.PersonalProduct.make({ id: created.id }),
          savedAt,
        );

        const removedByOther = yield* store.remove(
          yield* insertUser("user-deletes-other"),
          created.id,
        );

        const removed = yield* store.remove(userId, created.id);
        const again = yield* store.remove(userId, created.id);

        assert.isFalse(removedByOther);
        assert.isTrue(removed);
        assert.isFalse(again);
        assert.isTrue(Option.isNone(yield* store.findById(userId, created.id)));
        assert.deepStrictEqual(yield* favourites.list(userId), []);
      }),
    );
  });
});
