import { CheckIn, Soreness, Tag } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import { Day } from "@body-os/domain/telemetry/day";
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option, Ref } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import { clientLayer } from "../atom-runtime/index.ts";
import { BodyClient } from "../body/index.ts";
import { DiagnosticsClient } from "../diagnostics/index.ts";
import { McpClientDirectory, SignInMethodsClient } from "../identity/index.ts";
import { NutritionClient } from "../nutrition/index.ts";
import { TelemetryClient } from "../telemetry/index.ts";
import { TrainingClient } from "../training/index.ts";
import { checkIn, logCheckIn, tags } from "./check-ins.atoms.ts";
import { CheckIns } from "./check-ins.ts";
import { Drinks } from "./drinks.ts";

const monday = Day.make("2026-12-07");

const loggedAt = DateTime.makeUnsafe("2026-12-07T20:00:00.000Z");

const builtInTags = [Tag.make("alkohol"), Tag.make("sauna")];

const checkInsInMemory = (stored: Ref.Ref<ReadonlyMap<Day, CheckIn>>) =>
  Layer.mergeAll(
    Layer.succeed(
      CheckIns,
      CheckIns.of({
        get: (day) =>
          Ref.get(stored).pipe(
            Effect.flatMap((checkIns) => {
              const found = checkIns.get(day);

              return found === undefined
                ? Effect.fail(new CheckInNotFoundError({ day }))
                : Effect.succeed(found);
            }),
          ),
        list: () => Ref.get(stored).pipe(Effect.map((checkIns) => [...checkIns.values()])),
        log: (day, input) =>
          Ref.modify(stored, (checkIns) => {
            const saved = new CheckIn({
              day,
              tags: input.tags ?? [],
              energy: input.energy ?? null,
              soreness: input.soreness ?? null,
              note: input.note ?? null,
              createdAt: loggedAt,
              updatedAt: loggedAt,
            });

            return [saved, new Map([...checkIns, [day, saved]])];
          }),
        listTags: Ref.get(stored).pipe(
          Effect.map((checkIns) => [
            ...builtInTags,
            ...[...checkIns.values()]
              .flatMap((saved) => saved.tags)
              .filter((tag) => !builtInTags.includes(tag)),
          ]),
        ),
      }),
    ),
    Layer.mock(BodyClient, {}),
    Layer.mock(DiagnosticsClient, {}),
    Layer.mock(Drinks, {}),
    Layer.mock(SignInMethodsClient, {}),
    Layer.mock(McpClientDirectory, {}),
    Layer.mock(TelemetryClient, {}),
    Layer.mock(TrainingClient, {}),
    Layer.mock(NutritionClient, {}),
  );

const registryWith = (
  layer: Layer.Layer<
    | BodyClient
    | CheckIns
    | Drinks
    | DiagnosticsClient
    | SignInMethodsClient
    | McpClientDirectory
    | TelemetryClient
    | TrainingClient
    | NutritionClient
  >,
) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      AtomRegistry.make({ initialValues: [Atom.initialValue(clientLayer, layer)] }),
    ),
    (registry) => Effect.sync(() => registry.dispose()),
  );

const emptyStore = Ref.make<ReadonlyMap<Day, CheckIn>>(new Map());

describe("check-in atoms", () => {
  it.effect("read a Day nobody logged as no Check-in, not as a failure", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith(checkInsInMemory(yield* emptyStore));

      const found = yield* AtomRegistry.getResult(registry, checkIn(monday));

      assert.isTrue(Option.isNone(found));
    }),
  );

  it.effect("read the Check-in again after it is logged", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith(checkInsInMemory(yield* emptyStore));

      registry.mount(checkIn(monday));
      yield* AtomRegistry.getResult(registry, checkIn(monday));

      registry.mount(logCheckIn);
      registry.set(logCheckIn, {
        day: monday,
        checkIn: { tags: [Tag.make("sauna")], soreness: Soreness.make(2) },
      });
      yield* AtomRegistry.getResult(registry, logCheckIn);

      const found = yield* AtomRegistry.getResult(registry, checkIn(monday));

      assert.isTrue(Option.isSome(found));
      assert.deepStrictEqual(Option.getOrUndefined(found)?.tags, [Tag.make("sauna")]);
      assert.strictEqual(Option.getOrUndefined(found)?.soreness, 2);
    }),
  );

  it.effect("offer a custom Tag next to the built-in ones once it is logged", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith(checkInsInMemory(yield* emptyStore));

      registry.mount(tags);
      assert.deepStrictEqual(yield* AtomRegistry.getResult(registry, tags), builtInTags);

      registry.mount(logCheckIn);
      registry.set(logCheckIn, { day: monday, checkIn: { tags: [Tag.make("joga")] } });
      yield* AtomRegistry.getResult(registry, logCheckIn);

      assert.deepStrictEqual(yield* AtomRegistry.getResult(registry, tags), [
        ...builtInTags,
        Tag.make("joga"),
      ]);
    }),
  );

  it.effect("keep the typed failure of a refused save", () =>
    Effect.gen(function* () {
      const registry = yield* registryWith(
        Layer.mergeAll(
          Layer.mock(BodyClient, {}),
          Layer.mock(DiagnosticsClient, {}),
          Layer.mock(CheckIns, { log: () => Effect.fail(new UnauthorizedError()) }),
          Layer.mock(Drinks, {}),
          Layer.mock(SignInMethodsClient, {}),
          Layer.mock(McpClientDirectory, {}),
          Layer.mock(TelemetryClient, {}),
          Layer.mock(TrainingClient, {}),
          Layer.mock(NutritionClient, {}),
        ),
      );

      registry.mount(logCheckIn);
      registry.set(logCheckIn, { day: monday, checkIn: {} });

      const error = yield* AtomRegistry.getResult(registry, logCheckIn).pipe(Effect.flip);

      assert.strictEqual(error._tag, "UnauthorizedError");
    }),
  );
});
