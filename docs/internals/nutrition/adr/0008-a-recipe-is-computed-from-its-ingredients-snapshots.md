# A Recipe is computed from its Ingredients' snapshots and its weighed Cooked Weight

**Status:** accepted, 2026-12-07.

A Recipe holds Ingredients, a Cooked Weight and a number of Servings, and a Food Entry logged from it snapshots its Nutrition Values per 100 g of the cooked dish (Nutrition ADR 0002). Those values could be stored next to the Recipe, or computed from the Ingredients whenever the Recipe is read. The Ingredients can also change: the User edits the Recipe in the D2 builder, adds a Food or changes an Amount, and the Products behind the Ingredients change on their own.

A Recipe stores only its Ingredients, each with its Nutrition Snapshot, its Cooked Weight and its number of Servings. Its Nutrition Values, its Serving and its Intake are computed on every read: each value is the Ingredients' Amounts times their snapshots, added up and divided by the Cooked Weight. An optional value such as Fibre is unknown only when no Ingredient gives it; an Ingredient without it adds nothing. The whole dish's Intake adds up the Ingredients' rounded Intakes, as a Food Day does, so "razem 1 771 kcal" is the sum of the rows above it.

Changing a Recipe replaces its Ingredients with the ones sent. An Ingredient whose Food was already in the Recipe keeps its Nutrition Snapshot with the new Amount; a Food that is new to the Recipe is snapshotted now. Editing the Cooked Weight never moves the Recipe's values for a reason the User did not see.

A Cooked Weight lighter than the Ingredients allow, below their Macronutrients in grams or above 900 kcal per 100 g, is refused with the minimum in grams. Saving a Meal as a Recipe takes the Meal's Food Entries as Ingredients, with their snapshots, and starts with one Serving of the Ingredients' Amounts added up, or of the minimum when that is heavier.

An Ingredient can be any Food, a Recipe too, because a Meal saved as a Recipe can hold a Food Entry logged from a Recipe. It keeps that Recipe's snapshot like any other Ingredient, so nothing nests.

Food Search answers Recipes in their own section, before the User's Personal Products. A Recipe is not a Product, and the phone shows it with its Serving, not a brand.

## Consequences

- Reading a Recipe costs one aggregate over its Ingredients, and a changed formula applies to every Recipe at once. Food Entries keep the values they were logged with.
- To take a Product's corrected values into a Recipe, the User removes the Ingredient and adds it again.
- A Favourite of a Recipe references it through `recipeId` with a cascading foreign key (Nutrition ADR 0006). A Food Entry and an Ingredient keep a Recipe's id without one.

## Considered options

- Store the Recipe's values per 100 g when it is saved: one more place to keep in step with the Ingredients, and a Recipe whose values disagree with its own Ingredients after a bad write.
- Snapshot every Ingredient again on each change: a Recipe edited only for its Cooked Weight would take whatever its Products hold now, and fail when one was deleted.
- Count an unknown optional value as unknown for the whole Recipe: one Ingredient without Fibre would hide the Fibre of all the others.
- Put Recipes in the Personal Products section of Food Search: one section holding two kinds of Food the phone shows differently.
