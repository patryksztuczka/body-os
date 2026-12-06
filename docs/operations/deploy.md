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

The deploy builds every package, applies `packages/database/migrations/` to `DATABASE_URL` with `cli db migrate` (root ADR 0011), then runs `alchemy deploy` on `apps/infra/alchemy.run.ts`. The stack creates the Hyperdrive connection, generates better-auth's signing secret, and deploys the Worker with `apps/web/dist` as its static assets. Requests to `/api/*` and `/.well-known/*` reach the Worker first; every other path is the web app. The Worker gets the `AUTH_*`, `MAIL_*`, `GITHUB_*` and `GOOGLE_*` variables that are set. No secret goes in a committed file.

`pnpm --filter @body-os/infra run destroy` removes the Worker and the Hyperdrive connection.

## Before a deploy

A deploy to a shared stage, `alchemy destroy`, and a deploy whose plan replaces or deletes a resource need the owner's approval before you run them ([AGENTS.md](../../AGENTS.md#ask-first)).

## Mail transport

Sign-up sends a confirmation link, so a deployed api needs a way to send mail. Only Mailpit exists today, and without a real transport the api refuses to start. Root ADR 0006 describes how to add one and set `MAIL_TRANSPORT`.
