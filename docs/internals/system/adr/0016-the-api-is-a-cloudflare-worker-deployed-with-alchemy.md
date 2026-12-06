# The api is a Cloudflare Worker, deployed with Alchemy

**Status:** accepted, 2026-12-06. Supersedes root ADR 0013.

Root ADR 0013 made a Node container the default host because the template had to run anywhere. body-os is no longer a template: it is one person's health system, and it needs a host with no server to patch, a scheduler for the daily Garmin sync and object storage for `.fit` files and lab PDFs. Cloudflare Workers gives all three, and the repository already ran the api there through `apps/infra/src/worker.ts`. Keeping a second host meant every change had to run on Node and on workerd, and a dev loop that ran neither the way production does.

The api runs only as one Cloudflare Worker. `apps/infra/alchemy.run.ts` is the only Alchemy stack: it declares the Worker in `apps/infra/src/worker.ts`, which serves `apps/web/dist` as static assets, sends `/api/*` and `/.well-known/*` to the api first, and reaches Postgres through Hyperdrive. `pnpm dev` runs the same Worker locally with `alchemy dev`, against this checkout's Postgres and Mailpit. The container stack, `apps/api/src/server.ts`, `apps/infra/api.Dockerfile` and `pnpm check:api-image` are gone.

## Consequences

- `apps/api` knows no host: `app.layer.ts` takes the SQL client and better-auth's database as layers, and `worker.ts` is its only composition root. Code in `apps/api` and the packages it uses runs on workerd: web-standard APIs and no `node:` modules.
- better-auth's signing secret comes from Alchemy, so there is no `AUTH_SECRET`; the Worker reads its other settings through `Config`, which Alchemy binds at deploy time.
- A Worker has no long-lived process. Recurring work is a Cron Trigger: the Worker already has `Cloudflare.Workers.CronEventSourceLive`, so a job is one `yield* Cloudflare.Workers.cron(expression, handler)` in the Worker's init.
- Files go to R2: declare `Cloudflare.R2.Bucket` and bind it with `Cloudflare.R2.ReadWriteBucket` in `worker.ts` behind a core port when the first feature stores one. No bucket exists until then.
- Postgres stays outside Cloudflare. A deploy migrates `DATABASE_URL` with `cli db migrate` and puts Hyperdrive in front of it.
- `layerSubprocess` stays in `@body-os/capability/code-mode` as the sandbox the tests run code mode in; production runs it in the `CODE_SANDBOX` Worker Loader (root ADR 0015).

## Considered options

- Keep both hosts (root ADR 0013): every change runs on Node and workerd, and the Node host gives a single user nothing the Worker lacks.
- A Node container on a VPS only: a server to patch and back up, and cron and file storage to run ourselves.
