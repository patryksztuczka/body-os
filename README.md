# body-os

A personal health system for one person. It reads a Garmin watch, a smart scale through Apple Health, blood test results and a five-second daily check-in, keeps them in Postgres, and compares every signal with your own baseline. Fixed rules, not a model, turn what stands out into plain answers: how your body stands today, what to change, and whether the change works. An AI assistant works with the same data over MCP. The iPhone app is the daily view; the web app only signs you in and connects AI assistants. What the product does and why is in [the product spec](docs/product/spec.md) (in Polish).

[AGENTS.md](AGENTS.md) · [Context map](CONTEXT-MAP.md) · [Docs](docs/README.md)

## What it knows

The domain is split into six bounded contexts, each with a glossary that code follows word for word:

- [Identity](docs/internals/identity/GLOSSARY.md): who you are, how you sign in, which AI assistants may act for you.
- [Telemetry](docs/internals/telemetry/GLOSSARY.md): what the watch measured, synced from Garmin Connect. HRV, resting heart rate, night stress, sleep, skin temperature, breathing, steps and workouts.
- [Body](docs/internals/body/GLOSSARY.md): weight and its smoothed trend, tape measurements of the waist and other sites, and blood test results against lab and optimal ranges.
- [Context](docs/internals/context/GLOSSARY.md): the daily check-in. One-tap tags such as alcohol or a late dinner, energy, soreness and a note.
- [Training](docs/internals/training/GLOSSARY.md): exercises, templates, strength sessions logged as `kg × reps @ RIR`, estimated one-rep max and weekly working sets per muscle group.
- [Diagnostics](docs/internals/diagnostics/GLOSSARY.md): reads the other four and says what the data means. Personal baselines, rules for health, well-being, training and body composition, tag correlations and N=1 experiments.

Only Identity has code so far. [CONTEXT-MAP.md](CONTEXT-MAP.md) says how the contexts depend on each other.

## What is in it

- `apps/api`: one api that serves every operation over HttpApi and MCP, including code mode for AI assistants, and serves the built web app on the same origin.
- `apps/web`: sign-in, sign-up and email confirmation, the OAuth consent screen for MCP clients, and a page that shows the MCP server address and the assistants you allowed.
- `apps/mobile`: the Expo app for iOS. For now it signs you in and shows a placeholder.
- `apps/cli`: `db migrate`, `openapi` and `health`.
- `apps/infra`: the Alchemy stacks that deploy the api.

The UI speaks Polish: Paraglide's base locale is `pl` in the web and mobile apps.

## Stack

- **Effect 4.0.7** on every server surface: `HttpApi`, MCP, CLI, SQL, Schema, Config.
- **Any Postgres**: Docker locally, Testcontainers in tests.
- **Alchemy 2** (beta): the infrastructure is an Effect program in `apps/infra/`.
- **better-auth** for sign-in, with `@better-auth/oauth-provider` for MCP clients and `@better-auth/expo` for the mobile app.
- **React 19** and **Expo** with Effect atoms for data, shared through `packages/client-runtime`; Paraglide for UI strings.
- **Vite+** (`vp`): dev server, build, Vitest, oxlint, oxfmt, task runner and Git hooks.
- **TypeScript 7** with Effect diagnostics, **pnpm 11**, **Node 26**.

## Quickstart

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts Postgres in Docker, the api and the web app. `pnpm dev:doctor` creates the demo user `demo@example.com` / `demo12345`. There is no Sign-up page: `pnpm cli user create` adds a User. [Local development](docs/operations/development.md) covers what to install first, ports, Users, environment variables and social sign-in, and [Mobile app](docs/operations/mobile.md) runs the iOS app against it.

## Deploy

The api deploys as one Cloudflare Worker that also serves the web app (`pnpm run deploy`). It sends no mail; after the first deploy you add your User from the command line. [Deploy](docs/operations/deploy.md) has the steps.

## Thanks

The template this project started from borrows from:

- [rat-stack](https://github.com/joelhooks/rat-stack) by Joel Hooks. See [`UPSTREAM.md`](UPSTREAM.md).
- [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan: the principle, playbook and review skills in `.agents/skills/`. See [`.agents/skills/UPSTREAM.md`](.agents/skills/UPSTREAM.md).
- [anti-slop](https://github.com/dmmulroy/anti-slop) by Dillon Mulroy: the `anti-slop` lint rules. See [`tools/oxlint/anti-slop/UPSTREAM.md`](tools/oxlint/anti-slop/UPSTREAM.md).

## License

None yet.

## Origin

This project started from the template at https://github.com/patryksztuczka/boberstack, commit [`08add6b`](https://github.com/patryksztuczka/boberstack/tree/08add6b27d9a781ebc3682551b179895464ca9bf), on 2026-12-06. The commit is approximate: it is the last template commit before this repository's first one, which was created from a copy and does not share the template's history.

Setup cut the desktop app, the todos example, the welcome page and the beaver, and the Effect RPC transport. The Node container host was cut afterwards, leaving Cloudflare Workers (root ADR 0016). To cut a part later or bring one back, read its section in the template's [keep-or-cut skill](https://github.com/patryksztuczka/boberstack/blob/08add6b27d9a781ebc3682551b179895464ca9bf/.agents/skills/keep-or-cut/SKILL.md): it lists every file and line the part touches. To bring a part back, copy those from the template, then compare with the template's latest `master` for newer versions.
