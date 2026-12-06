import { implement } from "@body-os/capability";
import { BodyService } from "@body-os/core/body";
import { BodyProfile } from "@body-os/domain/body/body-profile";
import {
  GetBodyAndLabs,
  LogBodyMeasurement,
  LogLabResults,
  SetBodyProfile,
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
] as const;
