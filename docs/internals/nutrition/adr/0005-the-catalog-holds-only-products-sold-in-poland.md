# The Catalog holds only products sold in Poland

**Status:** accepted, 2026-12-06. Supersedes the scope of Nutrition ADR 0001.

Nutrition ADR 0001 keeps a copy of Open Food Facts in Postgres so that Food Search and the Barcode Scan never wait for the Open Food Facts API, and it chose the whole database over a Polish subset because disk was not the constraint. The User shops and eats in Poland. The whole database is about five million products, most of them sold only in France, the United States or Germany. They take gigabytes on the VPS, double that while a Catalog Import runs, and fill Food Search with foreign products the User never buys.

A Catalog Import keeps a product only when Open Food Facts lists Poland among the countries where it is sold, and only when it has Calories. Everything else in Nutrition ADR 0001 stands: the Catalog is a local copy loaded from a dump with `COPY` into a work table and swapped in one transaction, nothing calls Open Food Facts at request time, search runs on `unaccent` and `pg_trgm`, and every Catalog Product carries the Attribution. With every product sold in Poland, Food Search orders by popularity alone.

## Consequences

- An imported product whose country field on Open Food Facts misses Poland is not in the Catalog. A Barcode Scan of it finds nothing, and the User adds it as a Personal Product, as for a product added to Open Food Facts after the last Catalog Import.
- The Catalog Import still reads the whole dump, since the country is inside each product. It reports the products it dropped for their country apart from those it skipped for missing Calories.
- The runbook for the Catalog records the measured size of the Polish Catalog.

## Considered options

- The whole database (Nutrition ADR 0001): several gigabytes on the VPS for products the User does not buy, and foreign products crowding Polish ones out of Food Search.
- Poland plus neighbouring countries: more imported goods found by Barcode, but no rule for which countries to add, and the User has not asked for it.
