# A deleted Personal Product is gone, and nothing logged points to it by a foreign key

**Status:** accepted, 2026-12-06.

The User deletes a Personal Product they no longer buy, or one they added by mistake. Its Servings and its Favourite mean nothing without it. Food Entries logged from it must not change (Nutrition ADR 0002), and a Personal Product that corrected a Catalog Product must stop hiding it. A soft delete would keep the row for the entries' sake, but then every query that reads Personal Products, Food Search, the Barcode Scan, Favourites and the Barcode's uniqueness, has to skip deleted rows, and forgetting it once shows the User a product they removed.

Deleting a Personal Product removes its row. Its Servings and its Favourite reference it with a foreign key that cascades, so Postgres removes them in the same statement. A Food Entry and an Ingredient do not reference it with a foreign key at all: they keep the Food's id, name and Nutrition Snapshot, so a deleted Food still names its past entries. A Servings or Favourite row points to exactly one Product through one nullable column per kind (`catalogBarcode`, `personalProductId`) and a check that exactly one is set. A Catalog Product is referenced by its Barcode without a foreign key, since a Catalog Import replaces the whole table.

## Consequences

- A Food Entry's Personal Product id may name a row that no longer exists. Code that reads a Food Entry takes the name and values from its snapshot, never from a join.
- Favourites of a Recipe add a `recipeId` column with its own cascading foreign key and widen the check to three columns. Existing rows stay as they are.
- A Favourite or Serving of a Catalog Product that a Catalog Import drops stays in the table and is not shown. Listing Favourites joins the Catalog.
- Deleting a correction shows the Catalog Product again, with the Servings the User added to it before.

## Considered options

- A soft delete with `deletedAt`: every reader filters it, and the partial unique index on the Barcode has to as well.
- One `foodKind` and `foodId` pair per row: one shape for every kind of Food, but no foreign key, so a delete has to clean Servings and Favourites by hand.
