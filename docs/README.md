# Documentation

Find what you need by who you are.

## I use the product

- [Signing in](user/sign-in.md)
- [Connecting an AI assistant](user/ai-assistants.md)
- [Body and blood tests](user/body.md)
- [The daily check-in](user/check-in.md)
- [Strength training](user/training.md)
- [Food log and goal](user/nutrition.md)
- [Patterns and experiments](user/patterns-and-experiments.md)
- [Today and period analysis](user/today-and-analysis.md)

## I run, deploy or adopt the starter

The [README](../README.md) has the quickstart. The runbooks:

- [Local development](operations/development.md): the dev stack, ports, mail, environment variables, social sign-in
- [Mobile app](operations/mobile.md): run the Expo app on a simulator, test ids, drive it with agent-device, variants, EAS builds and updates
- [Garmin Connect](operations/garmin.md): connect a Garmin account, backfill past Days, check the Sync status, the scheduled Sync
- [Nutrition Catalog](operations/nutrition-catalog.md): download the Open Food Facts dump, import the products sold in Poland, how search ranks them, measured size and speed
- [Deploy](operations/deploy.md): Alchemy, the Cloudflare Worker, the database and the mail transport
- [CI](operations/ci.md): the stages and what each one checks
- [Pull request evidence](operations/pr-evidence.md): upload screenshots and recordings to R2 and paste them into a pull request

## I work on this repository

Start with [AGENTS.md](../AGENTS.md) for the commands, where code goes and the stop rules, and [CODING_STANDARDS.md](../CODING_STANDARDS.md) for where each coding rule lives.

Then the [Context Map](../CONTEXT-MAP.md): it names the bounded contexts, how they relate, and links each one's folder under `internals/`. Each folder holds the context's glossary (`GLOSSARY.md`), its decisions (`adr/`) and, once written, one file per module recording the decisions and traps the code does not show.

- [Identity](internals/identity/GLOSSARY.md) and its [ADRs](internals/identity/adr): Users, sign-in, Sessions and MCP clients
- [Telemetry](internals/telemetry/GLOSSARY.md): what the watch measured, synced from Garmin Connect
- [Body](internals/body/GLOSSARY.md) and its [ADRs](internals/body/adr): weight and its trend, circumferences, blood test results
- [Context](internals/context/GLOSSARY.md): the daily Check-in
- [Diagnostics](internals/diagnostics/GLOSSARY.md) and its [ADRs](internals/diagnostics/adr): Baselines, Diagnostic Rules and the food rules, Tag Correlations, Experiments and Food Interventions, Energy Expenditure, the Food Day Guidance
- [Training](internals/training/GLOSSARY.md) and its [ADRs](internals/training/adr): Exercises, Templates, Strength Sessions, e1RM and Weekly Volume
- [Nutrition](internals/nutrition/GLOSSARY.md) and its [ADRs](internals/nutrition/adr): the Open Food Facts Catalog, Products and Servings, Recipes, Food Entries and Meals, the Nutrition Goal and Full Days
- [System-wide ADRs](internals/system/adr): the monorepo, Effect, the Cloudflare Worker host and Postgres, SQL and tests, comments, migrations, the shared contract, no mail and the User added from the CLI, packages, the mobile app, client state in Effect atoms, MCP
- [ADR template](internals/adr-template.md)

How Effect code is written is in the [`effect-best-practices` skill](../.agents/skills/effect-best-practices/SKILL.md). Code carries no comments except `VENDOR:` notes about defects in software we do not own ([root ADR 0004](internals/system/adr/0004-keep-only-comments-about-other-peoples-defects.md)).

## I am an agent

[AGENTS.md](../AGENTS.md) is the law. Skills live in [`.agents/skills/`](../.agents/skills); `.claude/skills/` links to the same folders.

## Where a sentence belongs

Every piece of knowledge has one home, and every other mention links to it. If the home already says it, link; if it says it differently, fix the home.

| Kind of knowledge                                                     | Home                                                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| What a term means inside a bounded context                            | `internals/<context>/GLOSSARY.md`                                                     |
| Which contexts exist and how they relate                              | [`CONTEXT-MAP.md`](../CONTEXT-MAP.md)                                                 |
| A module's decisions and traps the code cannot show                   | its module file, `internals/<context>/<module>.md`                                    |
| Why a decision was made and what it cost                              | an ADR in `internals/<context>/adr/`, or `internals/system/adr/`                      |
| How Effect code is written                                            | the [`effect-best-practices` skill](../.agents/skills/effect-best-practices/SKILL.md) |
| Commands, where code goes, what needs sign-off                        | [`AGENTS.md`](../AGENTS.md)                                                           |
| How a user does something with the product                            | its feature page, `user/<feature>.md`                                                 |
| How to run and deploy the project                                     | `operations/`; the [README](../README.md) keeps the quickstart                        |
| Where the project came from and how to bring back a part cut at setup | the "Origin" section of the [README](../README.md#origin)                             |
| What a package is and how to build, run and test it                   | that package's README, when it needs more than `AGENTS.md` says                       |
| A workaround for a defect in software we do not own                   | a `VENDOR:` comment at the workaround                                                 |
| What the code does, and what a test proves                            | the code: its names, types and tests                                                  |
| Why a change was made                                                 | the commit message and the pull request                                               |

## Writing user docs

A page in `user/` helps someone use the product, not build it.

- Give each feature a short page: what it does, how to start, and whatever is not obvious, such as a limit, an expiry or an action that cannot be undone.
- Name the button or the settings path the reader needs. Do not describe icons, layouts, animations or every state of the screen.
- Use the product's voice and the context's glossary words. Leave out code, endpoints, libraries and contributor commands.
- When the way to use a feature changes, rewrite its section in the same change. A small UI tweak needs no entry, and a new control does not need its own page.
- Instructions for running or deploying the system go in `operations/`, not here.
