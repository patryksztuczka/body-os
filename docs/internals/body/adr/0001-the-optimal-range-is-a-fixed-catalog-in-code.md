# The Optimal Range is a fixed catalog in code

**Status:** accepted, 2026-12-06.

A Lab Result carries the Lab Range the lab printed, and the product judges it against an Optimal Range as well. Storing an Optimal Range on every Lab Result would let it drift between Lab Panels, though the glossary says it belongs to the Biomarker and does not change between them. Asking the assistant that logs a Lab Panel to supply one would make the judgement depend on what the assistant guessed that day.

Body keeps one catalog in `packages/core/src/body/biomarker-catalog.ts`: for each Biomarker it knows, the units it accepts with a factor to its catalog unit, and its Optimal Range, split by sex where the range differs. A Lab Result is placed against the Optimal Range only when its unit converts; the range comes back in the unit the lab printed. A Biomarker outside the catalog is placed against its Lab Range only. HOMA-IR is computed on read from glucose and insulin when the Lab Panel does not carry it, and is marked as computed.

## Consequences

- Changing an Optimal Range is a code change, and it re-judges every past Lab Panel the next time one is read. No stored judgement goes stale.
- A Body Profile without a sex leaves sex-dependent Biomarkers, such as ferritin and testosterone, without an Optimal Range.
- Adding a Biomarker to the catalog means adding its code to `KNOWN_BIOMARKERS` in `packages/domain`, which the type of the catalog then requires.

## Considered options

- An Optimal Range column on each Lab Result: rejected, it lets the same Biomarker carry different ranges.
- A per-User table of Optimal Ranges: deferred until a User needs to override one.
