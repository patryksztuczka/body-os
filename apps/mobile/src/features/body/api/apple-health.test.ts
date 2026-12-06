import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";

import { AppleHealth, appleHealthLayerFrom } from "./apple-health.ts";
import type { AppleHealthNativeModule } from "./apple-health.ts";

const since = DateTime.makeUnsafe("2025-12-06T00:00:00.000Z");

const weighInsSince = AppleHealth.use((health) => health.weighInsSince(since));

const nativeAnswering = (
  read: AppleHealthNativeModule["readBodyMass"],
  available = true,
): AppleHealthNativeModule => ({ isAvailable: () => available, readBodyMass: read });

describe("appleHealthLayerFrom", () => {
  it.effect("reports Apple Health as unavailable when the app was built without it", () =>
    Effect.gen(function* () {
      const error = yield* weighInsSince.pipe(
        Effect.flip,
        Effect.provide(appleHealthLayerFrom(null)),
      );

      assert.strictEqual(error._tag, "AppleHealthUnavailableError");
    }),
  );

  it.effect("reports Apple Health as unavailable on a device without health data", () =>
    Effect.gen(function* () {
      const error = yield* weighInsSince.pipe(
        Effect.flip,
        Effect.provide(appleHealthLayerFrom(nativeAnswering(() => Promise.resolve([]), false))),
      );

      assert.strictEqual(error._tag, "AppleHealthUnavailableError");
    }),
  );

  it.effect(
    "turns body mass samples into Weigh-ins from Apple Health and skips impossible ones",
    () =>
      Effect.gen(function* () {
        const asked: Array<string> = [];

        const weighIns = yield* weighInsSince.pipe(
          Effect.provide(
            appleHealthLayerFrom(
              nativeAnswering((from) => {
                asked.push(from);

                return Promise.resolve([
                  { takenAt: "2026-12-05T06:30:12.250Z", weightKg: 82.4 },
                  { takenAt: "2026-12-06T06:31:00.000Z", weightKg: 4.1 },
                ]);
              }),
            ),
          ),
        );

        assert.deepStrictEqual(asked, ["2025-12-06T00:00:00.000Z"]);
        assert.deepStrictEqual(
          weighIns.map((weighIn) => [
            DateTime.formatIso(weighIn.takenAt),
            weighIn.weightKg,
            weighIn.source,
          ]),
          [["2026-12-05T06:30:12.250Z", 82.4, "apple-health"]],
        );
      }),
  );

  it.effect("fails with AppleHealthReadError when HealthKit refuses the query", () =>
    Effect.gen(function* () {
      const reason = yield* weighInsSince.pipe(
        Effect.as("read"),
        Effect.catchTag("AppleHealthReadError", (error) => Effect.succeed(error.reason)),
        Effect.provide(
          appleHealthLayerFrom(
            nativeAnswering(() => Promise.reject(new Error("Authorization not determined"))),
          ),
        ),
      );

      assert.strictEqual(reason, "Authorization not determined");
    }),
  );
});
