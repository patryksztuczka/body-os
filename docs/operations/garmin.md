# Garmin Connect

How a User's watch data gets into Postgres: connect the Garmin account once with the CLI, load past Days with a backfill, and let the Worker's Cron Trigger keep them fresh. The rules behind it live in `packages/core/src/telemetry`, the Garmin adapter in `packages/garmin`.

## Configure

The api and the CLI read three variables (`.env.schema`):

| Variable                         | What it is                                                                 |
| -------------------------------- | -------------------------------------------------------------------------- |
| `TELEMETRY_TOKEN_ENCRYPTION_KEY` | at least 16 characters; encrypts the stored Garmin authorization (AES-GCM) |
| `GARMIN_OAUTH_CONSUMER_KEY`      | the OAuth 1.0a consumer key of the Garmin Connect mobile app               |
| `GARMIN_OAUTH_CONSUMER_SECRET`   | its consumer secret                                                        |

Put the local values in `.env.local`. Without all three the api still starts: a Sync answers `TelemetryProviderUnavailableError` (502) saying what is missing, and `pnpm cli telemetry connect` refuses to run. Changing the encryption key makes every stored authorization unreadable, so each User connects again.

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

`apps/infra/src/worker.ts` registers a Cron Trigger, `0 */2 * * *`, that syncs the last 3 Days of every `active` connection. A connection Garmin refuses is marked `expired` and skipped until its User connects again; the run logs how many connections it synced and how many failed. Under `pnpm dev` the trigger does not fire on its own; fire it by hand with `curl "http://localhost:$DEV_API_PORT/cdn-cgi/handler/scheduled?cron=0+*/2+*+*+*"`.

## Activity files

The original file of each new Activity is archived when the api is given a `FitArchiveStore` (a port in `packages/core/src/telemetry`). No adapter is wired yet, so nothing is downloaded today and `raw_fit_object_key` stays empty.
