import { Api } from "@body-os/domain/api";
import type { CheckIn, NewCheckIn, Tag } from "@body-os/domain/context/check-in";
import type {
  CheckInNotFoundError,
  DayRangeInvalidError,
} from "@body-os/domain/context/check-in.errors";
import type { UnauthorizedError } from "@body-os/domain/identity/authentication.errors";
import type { Day } from "@body-os/domain/telemetry/day";
import { Context, Effect, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";

import { ApiOrigin } from "../api-origin/index.ts";
import { SessionExpiry } from "../session/index.ts";
import { CheckInsUnavailableError } from "./check-ins.errors.ts";

export type CheckInsError = CheckInsUnavailableError | UnauthorizedError;

export interface CheckInsApi {
  readonly get: (day: Day) => Effect.Effect<CheckIn, CheckInNotFoundError | CheckInsError>;
  readonly list: (
    from: Day,
    to: Day,
  ) => Effect.Effect<ReadonlyArray<CheckIn>, DayRangeInvalidError | CheckInsError>;
  readonly log: (day: Day, checkIn: NewCheckIn) => Effect.Effect<CheckIn, CheckInsError>;
  readonly listTags: Effect.Effect<ReadonlyArray<Tag>, CheckInsError>;
}

export class CheckIns extends Context.Service<CheckIns, CheckInsApi>()(
  "body-os/client-runtime/context/CheckIns",
) {}

const unavailable = (error: { readonly message: string }) =>
  Effect.fail(new CheckInsUnavailableError({ reason: error.message }));

const transportFailures = {
  HttpClientError: unavailable,
  SchemaError: unavailable,
  AuthenticationUnavailableError: unavailable,
} as const;

export const CheckInsHttpLayer = Layer.effect(
  CheckIns,
  Effect.gen(function* () {
    const { origin } = yield* ApiOrigin;
    const { expire } = yield* SessionExpiry;
    const client = yield* HttpApiClient.make(Api, { baseUrl: origin });
    const context = client.context;

    const reportingExpiry = <A, E>(effect: Effect.Effect<A, E | UnauthorizedError>) =>
      Effect.tapErrorTag(effect, "UnauthorizedError", () => expire);

    const get = Effect.fn("CheckIns.get")(function* (day: Day) {
      return yield* context["body_os.get_check_in"]({ params: { day } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );
    });

    const list = Effect.fn("CheckIns.list")(function* (from: Day, to: Day) {
      const { checkIns } = yield* context["body_os.list_check_ins"]({ query: { from, to } }).pipe(
        Effect.catchTags(transportFailures),
        reportingExpiry,
      );

      return checkIns;
    });

    const log = Effect.fn("CheckIns.log")(function* (day: Day, checkIn: NewCheckIn) {
      return yield* context["body_os.log_daily_context"]({
        params: { day },
        payload: checkIn,
      }).pipe(Effect.catchTags(transportFailures), reportingExpiry);
    });

    const listTags = context["body_os.list_tags"]().pipe(
      Effect.map(({ tags }) => tags),
      Effect.catchTags(transportFailures),
      reportingExpiry,
      Effect.withSpan("CheckIns.listTags"),
    );

    return CheckIns.of({ get, list, log, listTags });
  }),
);
