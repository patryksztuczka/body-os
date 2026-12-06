import type { CheckIn, NewCheckIn, Tag } from "@body-os/domain/context/check-in";
import { CheckInNotFoundError } from "@body-os/domain/context/check-in.errors";
import type { DayRangeInvalidError } from "@body-os/domain/context/check-in.errors";
import type { UserId } from "@body-os/domain/identity/user";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, DateTime, Effect, Layer, Option } from "effect";

import type { CheckInStorageError } from "./check-in.errors.ts";
import { CheckInStore } from "./check-in.store.ts";
import { dayRange } from "./day-range.ts";
import { distinctTags, tagDictionary } from "./tags.ts";

export interface CheckInsServiceApi {
  readonly log: (
    userId: UserId,
    day: Day,
    checkIn: NewCheckIn,
  ) => Effect.Effect<CheckIn, CheckInStorageError>;
  readonly get: (
    userId: UserId,
    day: Day,
  ) => Effect.Effect<CheckIn, CheckInNotFoundError | CheckInStorageError>;
  readonly list: (
    userId: UserId,
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<CheckIn>, DayRangeInvalidError | CheckInStorageError>;
  readonly listTags: (userId: UserId) => Effect.Effect<ReadonlyArray<Tag>, CheckInStorageError>;
}

export class CheckInsService extends Context.Service<CheckInsService, CheckInsServiceApi>()(
  "body-os/core/context/CheckInsService",
  {
    make: Effect.gen(function* () {
      const store = yield* CheckInStore;

      const log = Effect.fn("CheckInsService.log")(function* (
        userId: UserId,
        day: Day,
        checkIn: NewCheckIn,
      ) {
        const loggedAt = yield* DateTime.now;

        return yield* store.save({
          userId,
          day,
          tags: distinctTags(checkIn.tags ?? []),
          energy: checkIn.energy ?? null,
          soreness: checkIn.soreness ?? null,
          note: checkIn.note ?? null,
          loggedAt,
        });
      });

      const get = Effect.fn("CheckInsService.get")(function* (userId: UserId, day: Day) {
        const found = yield* store.findByDay(userId, day);

        if (Option.isNone(found)) {
          return yield* new CheckInNotFoundError({ day });
        }

        return found.value;
      });

      const list = Effect.fn("CheckInsService.list")(function* (
        userId: UserId,
        from: Day,
        to: Day,
      ) {
        const range = yield* Effect.fromResult(dayRange(from, to));

        return yield* store.listBetween(userId, range.from, range.to);
      });

      const listTags = Effect.fn("CheckInsService.listTags")(function* (userId: UserId) {
        return tagDictionary(yield* store.listLoggedTags(userId));
      });

      return { log, get, list, listTags };
    }),
  },
) {
  static readonly layer = Layer.effect(this, this.make);
}
