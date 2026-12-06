import { TelemetryService } from "@body-os/core/telemetry";
import type { BackfillOptions } from "@body-os/core/telemetry";
import { UserId } from "@body-os/domain/identity/user";
import {
  Day,
  ProviderConnection,
  ProviderConnectionId,
  SyncSummary,
  TelemetryCoverage,
} from "@body-os/domain/telemetry/telemetry";
import type { DayRange } from "@body-os/domain/telemetry/telemetry";
import {
  TelemetryProviderAuthError,
  TelemetryProviderConnectionNotFoundError,
} from "@body-os/domain/telemetry/telemetry.errors";
import { GarminConnect } from "@body-os/garmin";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import {
  Console,
  DateTime,
  Duration,
  Effect,
  Fiber,
  FileSystem,
  Layer,
  Option,
  Redacted,
  Result,
} from "effect";
import { Command } from "effect/cli";
import { TestClock } from "effect/testing";

import { backfillRange, DEFAULT_BACKFILL_DAYS, TelemetryCommands } from "./telemetry.command.ts";

const alice = UserId.make("user-alice");

const bob = UserId.make("user-bob");

const connection = new ProviderConnection({
  id: ProviderConnectionId.make("00000000-0000-4000-8000-000000000001"),
  userId: alice,
  provider: "garmin",
  status: "active",
  expiresAt: DateTime.makeUnsafe("2026-12-07T10:00:00.000Z"),
  connectedAt: DateTime.makeUnsafe("2026-12-01T09:00:00.000Z"),
  updatedAt: DateTime.makeUnsafe("2026-12-06T10:00:00.000Z"),
  lastSyncedAt: DateTime.makeUnsafe("2026-12-06T10:00:00.000Z"),
});

const summaryOf = (range: DayRange, syncedDays: number, syncedActivities: number) =>
  new SyncSummary({
    provider: "garmin",
    range,
    syncedDays,
    syncedActivities,
    syncedAt: DateTime.makeUnsafe("2026-12-06T12:00:00.000Z"),
  });

const backfills: Array<{ readonly range: DayRange; readonly options: BackfillOptions }> = [];

const logins: Array<{
  readonly email: string;
  readonly password: string;
  readonly mfaCode?: string;
}> = [];

const TelemetryFake = Layer.mock(TelemetryService)({
  backfill: (userId, range, options = {}) =>
    userId === bob
      ? Effect.fail(new TelemetryProviderConnectionNotFoundError({ userId, provider: "garmin" }))
      : Effect.sync(() => {
          backfills.push({ range, options });

          return {
            summary: summaryOf(range, 10, 4),
            chunks: [
              summaryOf({ from: range.from, to: Day.make("2026-12-01") }, 7, 3),
              summaryOf({ from: Day.make("2026-12-02"), to: range.to }, 3, 1),
            ],
          };
        }),
  getSyncStatus: () =>
    Effect.succeed({
      connection: Option.some(connection),
      coverage: new TelemetryCoverage({
        firstDay: Day.make("2026-10-03"),
        lastDay: Day.make("2026-12-06"),
        dayCount: 65,
        activityCount: 41,
      }),
    }),
});

const GarminConnectFake = Layer.mock(GarminConnect)({
  connect: (_userId, login) =>
    login.email === "locked@example.com"
      ? Effect.fail(
          new TelemetryProviderAuthError({
            provider: "garmin",
            reason: "Garmin account requires MFA verification",
          }),
        )
      : login.email === "mfa@example.com" && login.mfaCode !== undefined
        ? login.mfaCode.pipe(
            Effect.map((code) => {
              logins.push({
                email: login.email,
                password: Redacted.value(login.password),
                mfaCode: Redacted.value(code),
              });

              return connection;
            }),
          )
        : Effect.sync(() => {
            logins.push({ email: login.email, password: Redacted.value(login.password) });

            return connection;
          }),
});

const printed: Array<string> = [];

const ignore = () => undefined;

const CapturedConsole = Layer.succeed(Console.Console, {
  assert: ignore,
  clear: ignore,
  count: ignore,
  countReset: ignore,
  debug: ignore,
  dir: ignore,
  dirxml: ignore,
  error: ignore,
  group: ignore,
  groupCollapsed: ignore,
  groupEnd: ignore,
  info: ignore,
  log: (...args) => {
    printed.push(args.join(" "));
  },
  table: ignore,
  time: ignore,
  timeEnd: ignore,
  timeLog: ignore,
  trace: ignore,
  warn: ignore,
});

const printedLines = Effect.sync(() => printed.splice(0));

const cli = Command.runWith(
  Command.make("telemetry").pipe(
    Command.withSubcommands([
      TelemetryCommands.connect,
      TelemetryCommands.backfill,
      TelemetryCommands.status,
    ]),
  ),
  { version: "0.0.0" },
);

const today = DateTime.makeUnsafe("2026-12-06T21:30:00.000Z");

describe("backfillRange", () => {
  it("ends today and spans the default 65 Days", () => {
    const range = backfillRange({
      today: Day.make("2026-12-06"),
      days: DEFAULT_BACKFILL_DAYS,
      from: Option.none(),
      to: Option.none(),
    });

    assert.deepStrictEqual(
      range,
      Result.succeed({ from: Day.make("2026-10-03"), to: Day.make("2026-12-06") }),
    );
  });

  it("counts --days back from --to and lets --from override them", () => {
    const fromTo = backfillRange({
      today: Day.make("2026-12-06"),
      days: 3,
      from: Option.none(),
      to: Option.some(Day.make("2026-03-01")),
    });

    const explicit = backfillRange({
      today: Day.make("2026-12-06"),
      days: 3,
      from: Option.some(Day.make("2026-01-01")),
      to: Option.some(Day.make("2026-01-31")),
    });

    assert.deepStrictEqual(
      fromTo,
      Result.succeed({ from: Day.make("2026-02-27"), to: Day.make("2026-03-01") }),
    );
    assert.deepStrictEqual(
      explicit,
      Result.succeed({ from: Day.make("2026-01-01"), to: Day.make("2026-01-31") }),
    );
  });

  it("refuses a --from after --to", () => {
    const range = backfillRange({
      today: Day.make("2026-12-06"),
      days: 3,
      from: Option.some(Day.make("2026-12-07")),
      to: Option.none(),
    });

    assert.isTrue(Result.isFailure(range));
  });
});

describe("telemetry commands", () => {
  layer(Layer.mergeAll(TelemetryFake, GarminConnectFake, CapturedConsole, NodeServices.layer))(
    (it) => {
      it.effect("backfills 65 Days ending today in paced chunks and prints each chunk", () =>
        Effect.gen(function* () {
          backfills.length = 0;
          yield* TestClock.setTime(today.epochMilliseconds);

          yield* cli([
            "backfill",
            "--user",
            "user-alice",
            "--chunk-days",
            "7",
            "--pause-seconds",
            "3",
          ]);

          const lines = yield* printedLines;

          assert.deepStrictEqual(backfills, [
            {
              range: { from: Day.make("2026-10-03"), to: Day.make("2026-12-06") },
              options: { chunkDays: 7, pause: Duration.seconds(3) },
            },
          ]);
          assert.deepStrictEqual(lines, [
            "Backfilling user-alice from 2026-10-03 to 2026-12-06",
            "  2026-10-03 → 2026-12-01: 7 Days, 3 Activities",
            "  2026-12-02 → 2026-12-06: 3 Days, 1 Activities",
            "Backfilled 2026-10-03 → 2026-12-06: 10 Days and 4 Activities in 2 chunks",
          ]);
        }),
      );

      it.effect("prints the connection, the last Sync and the stored coverage", () =>
        Effect.gen(function* () {
          yield* cli(["status", "--user", "user-alice"]);

          const lines = yield* printedLines;

          assert.includeMembers(
            [...lines],
            [
              "User user-alice",
              "Garmin connection: active",
              "  last sync:   2026-12-06T10:00:00.000Z",
              "Stored Days: 65 from 2026-10-03 to 2026-12-06",
              "Stored Activities: 41",
            ],
          );
        }),
      );

      it.effect("connects a Garmin account with the given credentials", () =>
        Effect.gen(function* () {
          logins.length = 0;

          yield* cli([
            "connect",
            "--user",
            "user-alice",
            "--email",
            "alice@example.com",
            "--password",
            "hunter2",
          ]);

          const lines = yield* printedLines;

          assert.deepStrictEqual(logins, [{ email: "alice@example.com", password: "hunter2" }]);
          assert.include(lines, "Connected Garmin for user-alice");
        }),
      );

      it.effect("reads the MFA code from --mfa-code-file once Garmin asks for it", () =>
        Effect.gen(function* () {
          logins.length = 0;
          const fs = yield* FileSystem.FileSystem;
          const directory = yield* fs.makeTempDirectoryScoped();
          const codeFile = `${directory}/garmin-code`;
          yield* fs.writeFileString(codeFile, "654321\n");

          yield* cli([
            "connect",
            "--user",
            "user-alice",
            "--email",
            "mfa@example.com",
            "--password",
            "hunter2",
            "--mfa-code-file",
            codeFile,
          ]);

          const lines = yield* printedLines;

          assert.deepStrictEqual(logins, [
            { email: "mfa@example.com", password: "hunter2", mfaCode: "654321" },
          ]);
          assert.include(
            lines,
            `Garmin sent a verification code. Waiting up to 5 minutes for it in ${codeFile}`,
          );
          assert.include(lines, "Connected Garmin for user-alice");
        }),
      );

      it.effect("gives up when no MFA code appears in --mfa-code-file within 5 minutes", () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const directory = yield* fs.makeTempDirectoryScoped();

          const running = yield* cli([
            "connect",
            "--user",
            "user-alice",
            "--email",
            "mfa@example.com",
            "--password",
            "hunter2",
            "--mfa-code-file",
            `${directory}/never-written`,
          ]).pipe(Effect.flip, Effect.forkChild);

          yield* TestClock.withLive(Effect.sleep("100 millis"));
          yield* TestClock.adjust("5 minutes");

          const error = yield* Fiber.join(running);

          assert.strictEqual(error._tag, "TelemetryCommandFailedError");
          assert.include(error.message, "no verification code appeared");
        }),
      );

      it.effect("fails with the provider's error when Garmin refuses the sign-in", () =>
        Effect.gen(function* () {
          const error = yield* cli([
            "connect",
            "--user",
            "user-alice",
            "--email",
            "locked@example.com",
            "--password",
            "hunter2",
          ]).pipe(Effect.flip);

          assert.strictEqual(error._tag, "TelemetryCommandFailedError");
          assert.include(error.message, "Garmin account requires MFA verification");
        }),
      );

      it.effect("tells how to connect when the User has no Garmin connection", () =>
        Effect.gen(function* () {
          const error = yield* cli(["backfill", "--user", "user-bob", "--pause-seconds", "0"]).pipe(
            Effect.flip,
          );

          assert.strictEqual(error._tag, "TelemetryCommandFailedError");
          assert.include(error.message, "No Garmin connection for user-bob");
          assert.include(error.message, "pnpm cli telemetry connect --user user-bob");
        }),
      );
    },
  );
});
