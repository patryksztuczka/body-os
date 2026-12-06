import { addDays, dayOf, TelemetryService, validateDayRange } from "@body-os/core/telemetry";
import type {
  BackfillReport,
  TelemetryServiceError,
  TelemetrySyncStatus,
} from "@body-os/core/telemetry";
import { UserId } from "@body-os/domain/identity/user";
import { Day } from "@body-os/domain/telemetry/telemetry";
import type { DayRange, ProviderConnection } from "@body-os/domain/telemetry/telemetry";
import {
  TelemetryProviderAuthError,
  type TelemetryInvalidDayRangeError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { GarminConnect } from "@body-os/garmin";
import {
  Console,
  DateTime,
  Duration,
  Effect,
  FileSystem,
  Match,
  Option,
  Predicate,
  Redacted,
  Result,
  Schedule,
  Schema,
} from "effect";
import { Command, Flag, Prompt } from "effect/cli";

import { GarminMfaCodeMissingError, TelemetryCommandFailedError } from "./telemetry.errors.ts";

export const DEFAULT_BACKFILL_DAYS = 65;

const DEFAULT_CHUNK_DAYS = 7;

const DEFAULT_PAUSE_SECONDS = 5;

const MFA_CODE_POLL_INTERVAL: Duration.Input = "2 seconds";

const MFA_CODE_WAIT: Duration.Input = "5 minutes";

const PositiveInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

const NonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export interface BackfillRangeInput {
  readonly today: Day;
  readonly days: number;
  readonly from: Option.Option<Day>;
  readonly to: Option.Option<Day>;
}

export const backfillRange = ({
  today,
  days,
  from,
  to,
}: BackfillRangeInput): Result.Result<DayRange, TelemetryInvalidDayRangeError> => {
  const end = Option.getOrElse(to, () => today);
  const start = Option.getOrElse(from, () => addDays(end, -(days - 1)));

  return validateDayRange(start, end);
};

const formatTime = (moment: DateTime.Utc | null): string =>
  moment === null ? "never" : DateTime.formatIso(moment);

const formatConnection = (connection: ProviderConnection): ReadonlyArray<string> => [
  `Garmin connection: ${connection.status}`,
  `  connected:   ${formatTime(connection.connectedAt)}`,
  `  token until: ${formatTime(connection.expiresAt)}`,
  `  last sync:   ${formatTime(connection.lastSyncedAt)}`,
];

const formatSyncStatus = (
  userId: UserId,
  { connection, coverage }: TelemetrySyncStatus,
): ReadonlyArray<string> => [
  `User ${userId}`,
  ...Option.match(connection, {
    onNone: () => ["Garmin connection: none (run `pnpm cli telemetry connect`)"],
    onSome: formatConnection,
  }),
  coverage.firstDay === null || coverage.lastDay === null
    ? "Stored Days: none"
    : `Stored Days: ${coverage.dayCount} from ${coverage.firstDay} to ${coverage.lastDay}`,
  `Stored Activities: ${coverage.activityCount}`,
];

const formatBackfillReport = ({ summary, chunks }: BackfillReport): ReadonlyArray<string> => [
  ...chunks.map(
    (chunk) =>
      `  ${chunk.range.from} → ${chunk.range.to}: ${chunk.syncedDays} Days, ${chunk.syncedActivities} Activities`,
  ),
  `Backfilled ${summary.range.from} → ${summary.range.to}: ${summary.syncedDays} Days and ${summary.syncedActivities} Activities in ${chunks.length} chunks`,
];

const explain = (userId: UserId, error: TelemetryServiceError): string =>
  Match.value(error).pipe(
    Match.tagsExhaustive({
      TelemetryProviderConnectionNotFoundError: () =>
        `No Garmin connection for ${userId}. Run \`pnpm cli telemetry connect --user ${userId} --email <garmin email>\` first.`,
      TelemetryProviderAuthError: ({ reason }) =>
        `Garmin refused the authorization: ${reason}. Run \`pnpm cli telemetry connect\` again.`,
      TelemetryProviderRateLimitedError: ({ retryAfterSeconds }) =>
        `Garmin is rate limiting this account${retryAfterSeconds === null ? "" : ` for ${retryAfterSeconds} s`}. Wait, then run again with a larger --pause-seconds.`,
      TelemetryProviderUnavailableError: ({ operation, reason }) =>
        `Garmin Connect failed during ${operation}: ${reason}`,
      TelemetryCredentialError: ({ reason }) =>
        `The stored Garmin authorization could not be used: ${reason}. Check TELEMETRY_TOKEN_ENCRYPTION_KEY, or run \`pnpm cli telemetry connect\` again.`,
      TelemetryStorageError: ({ operation }) =>
        `Postgres failed during ${operation}. Check DATABASE_URL and that \`pnpm db:up\` is running.`,
      TelemetryInvalidDayRangeError: ({ from, to }) =>
        `The range ends before it starts: ${from} is after ${to}.`,
    }),
  );

const explainFailures = (userId: UserId) =>
  Effect.catch((error: TelemetryServiceError) => {
    const reason = explain(userId, error);

    return Console.error(reason).pipe(
      Effect.andThen(Effect.fail(new TelemetryCommandFailedError({ reason }))),
    );
  });

const printLines = (lines: ReadonlyArray<string>) =>
  Effect.forEach(lines, (line) => Console.log(line));

const mfaCodeRefused = (reason: string) =>
  new TelemetryProviderAuthError({ provider: "garmin", reason });

const promptMfaCode = Prompt.String({ message: "Garmin verification code" }).pipe(
  Effect.map((code) => Redacted.make(code)),
  Effect.mapError(() => mfaCodeRefused("the verification code prompt was closed")),
);

const readMfaCodeFile = (path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* Console.log(
      `Garmin sent a verification code. Waiting up to 5 minutes for it in ${path}`,
    );

    const code = yield* fs.readFileString(path).pipe(
      Effect.map((text) => text.trim()),
      Effect.orElseSucceed(() => ""),
      Effect.filterOrFail(
        (text) => text.length > 0,
        () => new GarminMfaCodeMissingError({ path }),
      ),
      Effect.retry({
        schedule: Schedule.spaced(MFA_CODE_POLL_INTERVAL),
        while: Predicate.isTagged("GarminMfaCodeMissingError"),
      }),
      Effect.timeoutOrElse({
        duration: MFA_CODE_WAIT,
        orElse: () => Effect.fail(new GarminMfaCodeMissingError({ path })),
      }),
      Effect.mapError(() =>
        mfaCodeRefused(`no verification code appeared in ${path} within 5 minutes`),
      ),
    );

    return Redacted.make(code);
  });

const user = Flag.String("user").pipe(
  Flag.withSchema(UserId),
  Flag.withDescription("Id of the User whose watch data to read"),
);

const connect = Command.make(
  "connect",
  {
    user,
    email: Flag.String("email").pipe(Flag.withDescription("Email of the Garmin Connect account")),
    password: Flag.Redacted("password").pipe(
      Flag.withFallbackPrompt(Prompt.Password({ message: "Garmin Connect password" })),
      Flag.withDescription("Password of the Garmin Connect account; asked for when left out"),
    ),
    mfaCodeFile: Flag.String("mfa-code-file").pipe(
      Flag.optional,
      Flag.withDescription(
        "File to read the Garmin verification code from, waited for up to 5 minutes; without it the code is asked for",
      ),
    ),
  },
  Effect.fn("cli.telemetry.connect")(function* ({ user: userId, email, password, mfaCodeFile }) {
    const garmin = yield* GarminConnect;
    const context = yield* Effect.context<Prompt.Environment>();

    const mfaCode = Option.match(mfaCodeFile, {
      onNone: () => promptMfaCode,
      onSome: readMfaCodeFile,
    }).pipe(Effect.provideContext(context));

    const connection = yield* garmin
      .connect(userId, { email, password, mfaCode })
      .pipe(explainFailures(userId));

    yield* printLines([`Connected Garmin for ${userId}`, ...formatConnection(connection)]);
  }),
).pipe(
  Command.withDescription(
    "Sign in to Garmin Connect and store the encrypted authorization in Postgres",
  ),
);

const backfill = Command.make(
  "backfill",
  {
    user,
    days: Flag.Int("days").pipe(
      Flag.withSchema(PositiveInt),
      Flag.withDefault(DEFAULT_BACKFILL_DAYS),
      Flag.withDescription("How many Days to load, ending on --to (today by default)"),
    ),
    from: Flag.String("from").pipe(
      Flag.withSchema(Day),
      Flag.optional,
      Flag.withDescription("First Day to load (YYYY-MM-DD); overrides --days"),
    ),
    to: Flag.String("to").pipe(
      Flag.withSchema(Day),
      Flag.optional,
      Flag.withDescription("Last Day to load (YYYY-MM-DD); today (UTC) by default"),
    ),
    chunkDays: Flag.Int("chunk-days").pipe(
      Flag.withSchema(PositiveInt),
      Flag.withDefault(DEFAULT_CHUNK_DAYS),
      Flag.withDescription("Days fetched from Garmin per request batch"),
    ),
    pauseSeconds: Flag.Int("pause-seconds").pipe(
      Flag.withSchema(NonNegativeInt),
      Flag.withDefault(DEFAULT_PAUSE_SECONDS),
      Flag.withDescription("Seconds to wait between batches, to stay under Garmin's rate limit"),
    ),
  },
  Effect.fn("cli.telemetry.backfill")(function* ({
    user: userId,
    days,
    from,
    to,
    chunkDays,
    pauseSeconds,
  }) {
    const telemetry = yield* TelemetryService;
    const today = dayOf(yield* DateTime.now);

    const range = yield* Effect.fromResult(backfillRange({ today, days, from, to })).pipe(
      explainFailures(userId),
    );

    yield* Console.log(`Backfilling ${userId} from ${range.from} to ${range.to}`);

    const report = yield* telemetry
      .backfill(userId, range, { chunkDays, pause: Duration.seconds(pauseSeconds) })
      .pipe(explainFailures(userId));

    yield* printLines(formatBackfillReport(report));
  }),
).pipe(Command.withDescription("Load past Days and Activities from Garmin Connect"));

const status = Command.make(
  "status",
  { user },
  Effect.fn("cli.telemetry.status")(function* ({ user: userId }) {
    const telemetry = yield* TelemetryService;

    yield* printLines(formatSyncStatus(userId, yield* telemetry.getSyncStatus(userId)));
  }),
).pipe(
  Command.withDescription(
    "Show the Garmin connection, the last Sync and which Days Postgres holds",
  ),
);

export const TelemetryCommands = { connect, backfill, status };
