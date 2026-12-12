import { implement } from "@body-os/capability";
import { BodyService } from "@body-os/core/body";
import { BodyProfile } from "@body-os/domain/body/body-profile";
import {
  DeleteCircumference,
  DeleteWeighIn,
  GetBodyAndLabs,
  LogBodyMeasurement,
  LogLabResults,
  ReplaceCircumferencesForDay,
  SetBodyProfile,
  UpdateWeighIn,
} from "@body-os/domain/body/body.contracts";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import { Effect } from "effect";

export const BodyCapabilities = [
  implement(SetBodyProfile, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.setBodyProfile(user.id, new BodyProfile(input));
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
  implement(LogBodyMeasurement, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.logBodyMeasurement(user.id, {
        weighIns: input.weighIns ?? [],
        circumferences: input.circumferences ?? [],
      });
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
  implement(LogLabResults, (input) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.logLabResults(user.id, input);
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
  implement(GetBodyAndLabs, ({ since }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.getBodyAndLabs(user.id, since);
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
  implement(ReplaceCircumferencesForDay, ({ day, targetDay, circumferences }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.replaceCircumferencesForDay(user.id, day, targetDay, circumferences);
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
  implement(DeleteCircumference, ({ day, site }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.deleteCircumference(user.id, day, site);
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
  implement(UpdateWeighIn, ({ originalTakenAt, weighIn }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.updateWeighIn(user.id, originalTakenAt, weighIn);
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
  implement(DeleteWeighIn, ({ takenAt }) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const body = yield* BodyService;

      return yield* body.deleteWeighIn(user.id, takenAt);
    }).pipe(Effect.catchTag("BodyStorageError", Effect.die)),
  ),
] as const;
