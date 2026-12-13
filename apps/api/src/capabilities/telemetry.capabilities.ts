import { implement } from "@body-os/capability";
import { TelemetryService } from "@body-os/core/telemetry";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import {
  GetBiomarkerSeries,
  ListActivities,
  SyncTelemetryNow,
} from "@body-os/domain/telemetry/telemetry.contracts";
import { Effect } from "effect";

import { pullWorkoutDrafts } from "../watch-sync.ts";

export const TelemetryCapabilities = [
  implement(SyncTelemetryNow, (request) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const telemetry = yield* TelemetryService;

      const summary = yield* telemetry.syncNow(user.id, request);

      if (summary.syncedActivities > 0) {
        yield* pullWorkoutDrafts(user.id, summary.range);
      }

      return summary;
    }).pipe(
      Effect.catchTags({
        TelemetryStorageError: (error) => Effect.die(error),
        TelemetryCredentialError: (error) => Effect.die(error),
      }),
    ),
  ),
  implement(GetBiomarkerSeries, (range) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const telemetry = yield* TelemetryService;

      return yield* telemetry.getMetricSeries(user.id, range);
    }).pipe(Effect.catchTag("TelemetryStorageError", (error) => Effect.die(error))),
  ),
  implement(ListActivities, (range) =>
    Effect.gen(function* () {
      const user = yield* CurrentUser;
      const telemetry = yield* TelemetryService;

      const activities = yield* telemetry.listActivities(user.id, range);

      return { activities };
    }).pipe(Effect.catchTag("TelemetryStorageError", (error) => Effect.die(error))),
  ),
] as const;
