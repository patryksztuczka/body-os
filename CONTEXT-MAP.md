# Context map

## Contexts

- [Identity](./docs/internals/identity/GLOSSARY.md): owns every User, how they sign in and their Sessions. Sign-in runs on better-auth (Identity ADR 0001).

## Relationships

Identity is the only context so far. The product's contexts (`docs/product/spec.md`) reference a User by id only and learn the caller from Identity's authentication middleware, which provides the Current User to each request.

## Where each context's documents live

Each context keeps its glossary, its ADRs and any module files in its own folder under [docs/internals](./docs/internals). Decisions that belong to no single context live in [docs/internals/system/adr](./docs/internals/system/adr).

| Context            | Docs                                                 | Code                                                                                                                                                                                                     | ADRs cited as |
| ------------------ | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Identity           | [docs/internals/identity](./docs/internals/identity) | `packages/auth`, `packages/domain/src/identity`, `apps/api/src/capabilities/identity.capabilities.ts`, `packages/client-runtime/src/identity`, `apps/web/src/features/auth`, `apps/web/src/features/mcp` | Identity ADR  |
| none (system-wide) | [docs/internals/system](./docs/internals/system)     |                                                                                                                                                                                                          | root ADR      |

Identity has no folder in `packages/core` yet: better-auth holds its rules, and the adapter in `packages/auth` maps them to the contract. It gets one when Identity grows rules of its own.
