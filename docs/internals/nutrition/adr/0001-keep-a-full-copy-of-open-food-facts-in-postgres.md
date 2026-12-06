# Keep a full copy of Open Food Facts in Postgres

**Status:** accepted, 2026-12-06. Its scope, the whole database, is superseded by Nutrition ADR 0005, 2026-12-06: the Catalog holds only products sold in Poland.

Food Search and the Barcode Scan need Open Food Facts, and its public API answers one request and times out on the next. A User standing at a shop shelf cannot wait for it, and a scan that fails half the time teaches them to stop scanning. Its search also ranks by its own rules, without folding Polish diacritics or forgiving a typo, so "twarog" does not find "Twaróg".

Nutrition keeps the whole Open Food Facts database as the Catalog in its own Postgres table, and nothing at request time calls Open Food Facts. A Catalog Import, run from the CLI with `pnpm cli nutrition import-off`, streams a dump (JSONL.gz or Parquet) into a work table with `COPY` and swaps it in inside one transaction, so a failed import leaves the old Catalog in place. It skips products without Calories, since a Food Entry cannot be made from one. Search runs in Postgres with `unaccent` and `pg_trgm`, products sold in Poland first, then by how often Open Food Facts users scanned them. The production database runs on the owner's VPS with no plan limit on disk, so the Catalog holds every product, not a Polish subset.

Open Food Facts publishes its database under the Open Database License. Every Catalog Product carries the Attribution "Open Food Facts", and every screen that shows one shows it under the name.

## Consequences

- The Catalog is as fresh as the last Catalog Import. The owner runs one about once a month; a product added to Open Food Facts since then is missing until the next one, and the User adds it as a Personal Product meanwhile.
- The table and its indexes take several gigabytes, and the work table doubles that while an import runs. The runbook for the Catalog records the measured size.
- A Catalog Import never touches a Personal Product, Favourite or Food Entry. A Personal Product that took over a Barcode keeps it after the Catalog Product changes.
- If the Catalog, or a database derived from it, is ever shared outside this product, the Open Database License's share-alike terms apply to it.

## Considered options

- The Open Food Facts API on every search and scan: rejected, it fails too often and cannot be tuned for Polish names.
- The API with a local cache: the first scan of any product still depends on the API, and that is the scan that matters at the shelf.
- Only products sold in Poland: smaller, but imported goods and products with an incomplete country field go missing, and disk is not the constraint.
