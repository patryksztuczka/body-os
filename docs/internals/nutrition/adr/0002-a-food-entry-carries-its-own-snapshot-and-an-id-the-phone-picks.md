# A Food Entry carries its own Nutrition Snapshot and an id the phone picks

**Status:** accepted, 2026-12-06.

A Food Entry points to a Food that can change after it was logged. A Catalog Import updates a Catalog Product, the User corrects a Personal Product or deletes it, and a Recipe gets a new Ingredient. If a past Food Entry read its Food's current Nutrition Values, any of these would rewrite Days the User already closed, and Energy Expenditure would move for no reason the User could see. The phone also logs Food Entries with no signal, in a shop or a basement, and sends them later, maybe twice.

A Food Entry stores a Nutrition Snapshot: the Food's Nutrition Values per 100 g or 100 ml and its Nutrition Basis at the moment it was logged, next to the Amount and a reference to the Food. Its Intake is always the Amount times the snapshot. An Ingredient of a Recipe stores a Nutrition Snapshot the same way, and a Food Entry made from a Recipe snapshots the Recipe's values per 100 g of the finished dish. Changing or deleting a Food changes no stored Food Entry or Ingredient.

The phone picks a Food Entry's id, a UUID, before sending it. Logging an id the store already holds changes nothing, so a retried or queued send stores the entry once. Body keys its measurements by what they are (Body ADR 0002); a Food Entry has no such key, because the same skyr twice at the same minute is two Food Entries.

## Consequences

- The phone computes Intake and Remaining from snapshots alone, so a Day keeps adding up offline.
- Correcting a Product fixes future Food Entries only. To fix a past Day, the User edits its Food Entries; changing an Amount keeps the snapshot.
- A deleted Personal Product or Recipe still names its past Food Entries, so a Food Entry keeps the Food's name with its snapshot.
- Copy from Yesterday logs new Food Entries with new ids and yesterday's snapshots.

## Considered options

- Read the Food's current values when a Day is read: rejected, it rewrites history and breaks offline.
- Version every Product and Recipe and point to a version: the same guarantee with more tables and a join on every read.
- An id from the server: the phone cannot log offline, and a retried call can duplicate.
