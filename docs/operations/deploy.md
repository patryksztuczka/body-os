# Deploy

The api is one Cloudflare Worker that also serves the built web app (root ADR 0016). Alchemy declares it in `apps/infra/alchemy.run.ts`, with the Worker in `apps/infra/src/worker.ts`. The database is any Postgres Cloudflare can reach: the Worker connects to it through Hyperdrive. The stack does not create the database.

## Point it at a database

Create a Postgres database and put its connection string in `.env.production.local`, which is gitignored:

```sh
DATABASE_URL=postgres://user:password@host:5432/app
```

Hyperdrive connects to that URL from Cloudflare's network, so the host must accept connections from the internet. In CI, set `DATABASE_URL` as a secret instead. `pnpm env:check` with `APP_ENV=production` fails while it is missing.

## Cloudflare credentials

Once per machine, add the provider to an Alchemy profile:

```sh
pnpm --filter @body-os/infra exec alchemy profile edit --add Cloudflare
```

In CI, set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` instead. Alchemy keeps its state in Cloudflare, so a deploy from your laptop and one from CI see the same resources.

## Deploy

```sh
pnpm run deploy      # plain `pnpm deploy` is a pnpm built-in
```

The deploy builds every package, applies `packages/database/migrations/` to `DATABASE_URL` with `cli db migrate` (root ADR 0011), then runs `alchemy deploy` on `apps/infra/alchemy.run.ts`. The stack creates the Hyperdrive connection, the R2 `Archives` bucket for telemetry `.fit` archives and lab PDFs, generates better-auth's signing secret, and deploys the Worker with `apps/web/dist` as its static assets and both Cron Triggers (telemetry sync every 2 hours, nightly diagnostics at 03:00 UTC). Requests to `/api/*` and `/.well-known/*` reach the Worker first; every other path is the web app. Set `WORKER_DOMAIN` and `AUTH_BASE_URL` in `.env.production.local` to attach a custom domain on a Cloudflare zone and enable MCP OAuth 2.1 on that origin. `ENABLE_CODE_SANDBOX` defaults to `false` in production so deploys work on Cloudflare Workers Free (set it to `true` on Workers Paid to bind Dynamic Workers for MCP `execute`). The Worker gets the `AUTH_*`, `GITHUB_*` and `GOOGLE_*` variables that are set. No secret goes in a committed file.

`pnpm --filter @body-os/infra run destroy` removes the Worker and the Hyperdrive connection.

## Before a deploy

A deploy to a shared stage, `alchemy destroy`, and a deploy whose plan replaces or deletes a resource need the owner's approval before you run them ([AGENTS.md](../../AGENTS.md#ask-first)).

## Create your User

The deployed app has no Sign-up page and sends no mail (root ADR 0017). After the first deploy, add your User to the production database the same way the deploy runs migrations:

```sh
APP_ENV=production varlock run -- pnpm --silent --filter @body-os/cli start user create --email you@example.com --name "Your name"
```

The command asks for the password, hashes it the way better-auth does and marks the email verified, so you can sign in right away. It fails if a User with that email exists. To change the password later, run `user set-password --email you@example.com` the same way. Leave out `--password`: on the command line it ends up in your shell history.
