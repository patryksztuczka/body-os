import { WeighIn, WeightKg } from "@body-os/domain/body/weigh-in";
import { Context, DateTime, Effect, Layer, Option, Schema } from "effect";

import { AppleHealthReadError, AppleHealthUnavailableError } from "./apple-health.errors.ts";

export type AppleHealthError = AppleHealthUnavailableError | AppleHealthReadError;

export interface AppleHealthApi {
  readonly weighInsSince: (
    since: DateTime.Utc,
  ) => Effect.Effect<ReadonlyArray<WeighIn>, AppleHealthError>;
}

export class AppleHealth extends Context.Service<AppleHealth, AppleHealthApi>()(
  "body-os/mobile/body/AppleHealth",
) {
  static readonly layerUnavailable = Layer.succeed(
    this,
    AppleHealth.of({ weighInsSince: () => Effect.fail(new AppleHealthUnavailableError()) }),
  );
}

const BodyMassSamples = Schema.Array(
  Schema.Struct({ takenAt: Schema.DateTimeUtcFromString, weightKg: Schema.Finite }),
);

export interface AppleHealthNativeModule {
  readonly isAvailable: () => boolean;
  readonly readBodyMass: (since: string) => Promise<typeof BodyMassSamples.Encoded>;
}

const isWeightKg = Schema.is(WeightKg);

const readFailed = (cause: unknown) =>
  new AppleHealthReadError({ reason: cause instanceof Error ? cause.message : String(cause) });

export const appleHealthLayerFrom = (
  native: AppleHealthNativeModule | null,
): Layer.Layer<AppleHealth> =>
  native === null || !native.isAvailable()
    ? AppleHealth.layerUnavailable
    : Layer.succeed(
        AppleHealth,
        AppleHealth.of({
          weighInsSince: Effect.fn("AppleHealth.weighInsSince")(function* (since) {
            const raw = yield* Effect.tryPromise({
              try: () => native.readBodyMass(DateTime.formatIso(since)),
              catch: readFailed,
            });

            const samples = yield* Schema.decodeEffect(BodyMassSamples)(raw).pipe(
              Effect.mapError(readFailed),
            );

            return samples
              .filter((sample) => isWeightKg(sample.weightKg))
              .map(
                (sample) =>
                  new WeighIn({
                    takenAt: sample.takenAt,
                    weightKg: sample.weightKg,
                    source: "apple-health",
                    biaReading: Option.none(),
                  }),
              );
          }),
        }),
      );
