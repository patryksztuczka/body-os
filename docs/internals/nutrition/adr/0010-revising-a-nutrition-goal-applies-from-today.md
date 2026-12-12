# Revising a Nutrition Goal from the account applies from today

**Status:** accepted, 2026-12-12. Extends the effective-day rule of Nutrition ADR 0004.

Nutrition ADR 0004 makes every Nutrition Goal after the Starting Goal apply from the next Day, so routine adjustments do not rewrite today's Remaining halfway through the Day's meals. When a User realises they set a goal wrong and revises it from the account screen with a fresh weight and target, waiting until tomorrow leaves the wrong budget on today's Food Day and leaves any goal already queued for tomorrow able to overwrite the revision the next Day.

`SetNutritionGoal` accepts an optional `effective` setting (`today` or `tomorrow`). When omitted, Nutrition ADR 0004 stands: the Starting Goal applies from today and every later goal applies from the next Day. When `effective` is `today`, the goal applies from today and saving it removes any goal queued for a later Day in the same transaction; past Days before today always keep the goal that was in force on them. The offline Food Journal applies the same rule in SQLite, removing goals scheduled after the saved Day and updating cached Food Days from that Day onward. Everything else in Nutrition ADR 0004 stands: the goal stores Calories, Protein Target per kilogram, Reference Weight and Pace, Derived Targets are computed on read, and Nutrition never reads or writes Body (when the User changes their weight during a revision, the mobile client logs a manual Weigh-in in Body before saving the goal).

## Consequences

- Revising a goal from the account screen changes today's Remaining and Derived Targets immediately and cancels any goal previously queued for tomorrow.
- Routine goal updates from the expenditure screen omit `effective` and keep the next-Day rule from Nutrition ADR 0004.
- Saving a Nutrition Goal in Postgres and in the phone's SQLite journal runs inside a transaction that deletes rows with `appliesFrom` strictly after the saved Day before upserting. Caching a historical Food Day from the server still only upserts its goal without deleting newer ones.

## Considered options

- Keep the next-Day rule for revisions too: rejected, because a User fixing a mistaken goal from the profile expects today's screen to reflect the fix immediately.
- Add a separate `ReviseNutritionGoal` endpoint and MCP tool: rejected, because both operations write the same Nutrition Goal record and share the same atomic store invariant; one contract with an optional `effective` field keeps the API and client surface small.
- Let Nutrition write the Weigh-in to Body on the server: rejected, because it breaks the bounded-context rule in `CONTEXT-MAP.md` that Nutrition never reads or writes Body.
