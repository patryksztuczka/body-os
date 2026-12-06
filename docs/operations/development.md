# Local development

You need Node 26.13.0 (`.node-version`), pnpm 11.28.9 and Docker.

## Start the stack

```sh
pnpm install     # also installs the Git hooks
pnpm dev         # Postgres in Docker, migrations, the api Worker via alchemy dev, the web app via vp dev
pnpm dev:doctor  # in a second terminal: checks the stack, creates demo@example.com / demo12345 and signs in as it
```

`pnpm dev` prints the URLs. Sign in as the demo user wherever the app asks, such as the consent step an AI assistant opens, or the mobile app. The CLI's `db migrate` command applies `packages/database/migrations/` to the local database on every start.

Ports come from a hash of the checkout path, so two worktrees can run `pnpm dev` at once. Each checkout gets its own Compose project and database. [AGENTS.md](../../AGENTS.md#commands) lists where the state and logs live and the variables that override the ports.

`pnpm dev:status` shows what is running, `pnpm dev:stop` stops it, and `pnpm db:down` also stops this checkout's Postgres.

## Users

body-os has no Sign-up page and sends no mail (root ADR 0017). Add a User, or change their password, from the command line against this checkout's database:

```sh
pnpm cli user create --email you@example.com --name "Your name"
pnpm cli user set-password --email you@example.com
```

Both ask for the password. `--password` works too, but it lands in your shell history and pnpm prints it with the command. A new GitHub or Google account signs in only when its email matches a User who already exists.

## Environment

[`.env.schema`](../../.env.schema) declares every variable. Put local values in `.env.local`, which Git ignores, and run `pnpm env:check` to validate them.

To try GitHub or Google sign-in, create an OAuth app with the provider and set its callback URL to `<web URL>/api/auth/callback/github` (or `/google`). Put `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, or the `GOOGLE_` pair, in `.env.local`. Without them the buttons do not appear.

## Mobile app

`apps/mobile` is a native Expo app on the same api (root ADR 0009). With `pnpm dev` running, `pnpm dev:mobile` builds it and opens it in the iOS simulator. [Mobile app](mobile.md) has the setup, the variants and the release steps.

## Before you push

`pnpm check:changed` checks the files you touched. `pnpm verify` runs what CI runs, and the pre-push hook runs it too. Add `pnpm test:integration` when you touched SQL, migrations, auth or an endpoint.
