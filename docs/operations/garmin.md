# Garmin Connect

How a User's watch data gets into Postgres and their Planned Workouts get onto the watch: connect the Garmin account once with the CLI, load past Days with a backfill, and let the Worker's Cron Trigger keep them fresh. The rules behind it live in `packages/core/src/telemetry` and `packages/core/src/training`, the Garmin adapters in `packages/garmin`.

## Configure

The api and the CLI read three variables (`.env.schema`):

| Variable                         | What it is                                                                 |
| -------------------------------- | -------------------------------------------------------------------------- |
| `TELEMETRY_TOKEN_ENCRYPTION_KEY` | at least 16 characters; encrypts the stored Garmin authorization (AES-GCM) |
| `GARMIN_OAUTH_CONSUMER_KEY`      | the OAuth 1.0a consumer key of the Garmin Connect mobile app               |
| `GARMIN_OAUTH_CONSUMER_SECRET`   | its consumer secret                                                        |

Put the local values in `.env.local`. Without all three the api still starts: a Sync answers `TelemetryProviderUnavailableError` (502) saying what is missing, a workout push answers `WorkoutSyncUnavailableError` (503), and `pnpm cli telemetry connect` refuses to run. Changing the encryption key makes every stored authorization unreadable, so each User connects again.

## Connect

```sh
pnpm cli telemetry connect --user <user id> --email <garmin email>
```

It asks for the password, signs in to Garmin's SSO, exchanges the ticket for OAuth1 and OAuth2 tokens and stores them encrypted in `telemetry_provider_connections`. The user id is the `id` that `GET /api/current-user` returns.

When the account has two-step verification on, Garmin emails or texts a code right after the password is accepted, and the command asks for it (`Garmin verification code`). A wrong code fails with `Garmin rejected the MFA verification code`; run the command again for a new one.

To run it without a terminal, as an agent does, pass `--mfa-code-file <path>`. Once Garmin asks for the code, the command prints `Waiting up to 5 minutes for it in <path>` and reads the file every 2 seconds until it holds a code:

```sh
pnpm cli telemetry connect --user <user id> --email <garmin email> --password "$GARMIN_PASSWORD" --mfa-code-file /tmp/garmin-code
```

Then, from another shell, once the code arrives:

```sh
echo 123456 > /tmp/garmin-code
```

Write the code to the file only after the command prints the waiting line: a code left there from an earlier run is read at once and Garmin rejects it.

## Backfill

```sh
pnpm cli telemetry backfill --user <user id>                    # the last 65 Days up to today (UTC)
pnpm cli telemetry backfill --user <user id> --days 120
pnpm cli telemetry backfill --user <user id> --from 2026-01-01 --to 2026-03-31
```

The range is fetched in chunks of `--chunk-days` (7) with `--pause-seconds` (5) between them; a chunk that Garmin rate limits is retried up to 3 times, a minute apart and longer each time. Each chunk is logged as it lands and the command ends with one line per chunk and the totals. Running it again over the same Days replaces them; nothing is duplicated.

## Status

```sh
pnpm cli telemetry status --user <user id>
```

Prints the connection's status, when its token expires, the last Sync, and the first and last stored Day with the number of Days and Activities.

## Scheduled Sync

`apps/infra/src/worker.ts` registers a Cron Trigger, `0 */2 * * *`, that syncs the last 3 Days of every `active` connection. A connection Garmin refuses is marked `expired` and skipped until its User connects again; the run logs how many connections it synced and how many failed. For every User whose Sync stored Activities it then pulls Workout Drafts ([below](#workout-sync)). Under `pnpm dev` the trigger does not fire on its own; fire it by hand with `curl "http://localhost:$DEV_API_PORT/cdn-cgi/handler/scheduled?cron=0+*/2+*+*+*"`.

## Activity files

The original file of each new Activity is archived when a `FitArchiveStore` (a port in `packages/core/src/telemetry`) is provided. The Worker provides one backed by its R2 bucket `Archives`, and the file's key is saved in `raw_fit_object_key`. A file that cannot be downloaded or stored is logged, and the next Sync of that Day tries again. The CLI provides none, so a backfill leaves the key empty.

## Workout sync

It uses the same connection and the same three variables as the Sync.

```sh
pnpm cli training pull --user <user id>                       # the last 7 Days up to today (UTC)
pnpm cli training pull --user <user id> --day 2026-12-10 --days 31
pnpm cli training push --user <user id>                       # from today, as many Days as the User's sync settings say
pnpm cli training push --user <user id> --day 2026-12-14
pnpm cli training drafts --user <user id>
```

`pull` looks at strength Activities already in Postgres, so run a Sync or a backfill first. It reads the sets of each one that has no Strength Session from Garmin, two requests per Activity, and stores a Workout Draft. A Draft the User dismissed is not made again. The api does the same after every Sync that stored Activities, over the Days of that Sync. When that pull fails, the Sync still succeeds and the log says `Workout Drafts were not pulled after the Sync`.

`push` sends every Planned Workout in the window that is new or changed and puts it on its Day in the Garmin calendar; the watch gets it at its next sync with the phone. It also takes skipped ones off. One that Garmin or the adapter refuses is printed as `failed` with the reason, the others still go, and the command exits with 1. The usual reasons:

| Reason                               | What to do                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `Not linked to a Garmin exercise`    | give the User's own Exercise a Garmin category and name, or plan another Exercise                                     |
| `takes N steps`, more than 50        | plan fewer Exercises; 2 or more sets of one Exercise take 3 steps, a single set 1, and warm-up sets are counted apart |
| `no longer exists in Garmin Connect` | it was deleted there; remove the Planned Workout and plan it again                                                    |

On the watch every set ends with the LAP button. The step shows the rep range and Load as text, such as `8–12 powt. · 80 kg`. Rest counts down when the plan has a rest time and ends with LAP when it has none.

A request that creates something is never repeated after a failure. If Garmin created the workout but its answer was lost, the next push creates a second one; delete the extra in Garmin Connect.
