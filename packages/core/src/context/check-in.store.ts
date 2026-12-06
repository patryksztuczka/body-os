import type { CheckIn, Energy, Note, Soreness, Tag } from "@body-os/domain/context/check-in";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context } from "effect";
import type { DateTime, Effect, Option } from "effect";

import type { CheckInStorageError } from "./check-in.errors.ts";

export interface CheckInRecord {
  readonly userId: UserId;
  readonly day: Day;
  readonly tags: ReadonlyArray<Tag>;
  readonly energy: Energy | null;
  readonly soreness: Soreness | null;
  readonly note: Note | null;
  readonly loggedAt: DateTime.Utc;
}

export interface CheckInStoreApi {
  readonly save: (record: CheckInRecord) => Effect.Effect<CheckIn, CheckInStorageError>;
  readonly findByDay: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<Option.Option<CheckIn>, CheckInStorageError>;
  readonly listBetween: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<CheckIn>, CheckInStorageError>;
  readonly listLoggedTags: (
    userId: UserId,
  ) => Effect.Effect<ReadonlyArray<Tag>, CheckInStorageError>;
}

export class CheckInStore extends Context.Service<CheckInStore, CheckInStoreApi>()(
  "body-os/core/context/CheckInStore",
) {}
