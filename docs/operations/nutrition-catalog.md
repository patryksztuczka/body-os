# Nutrition Catalog

How the Catalog, Nutrition's copy of the products Open Food Facts lists as sold in Poland, gets into Postgres and stays fresh. Search and barcode lookup read it; nothing calls the Open Food Facts API at runtime (Nutrition ADR 0001, Nutrition ADR 0005). The rules for reading a product live in `packages/core/src/nutrition/open-food-facts.ts`, the SQL in `packages/database/src/catalog-product.repository.ts` and `catalog-import.repository.ts`.

## Get the dump

Download the full JSONL export, about 14 GB gzipped, once a month:

```sh
mkdir -p ~/.cache/body-os/off
curl -L -o ~/.cache/body-os/off/openfoodfacts-products.jsonl.gz \
  https://static.openfoodfacts.org/data/openfoodfacts-products.jsonl.gz
```

The data is under the Open Database License. Every product the api returns carries `attribution: "Open Food Facts"`, and a screen that shows a product shows it too.

## Import

```sh
pnpm cli nutrition import-off ~/.cache/body-os/off/openfoodfacts-products.jsonl.gz
```

Give an absolute path: the CLI runs in `apps/cli`, so a relative one is read from there. A plain `.jsonl` file works too. Against the production database:

```sh
APP_ENV=production varlock run -- pnpm --silent --filter @body-os/cli start nutrition import-off ~/.cache/body-os/off/openfoodfacts-products.jsonl.gz
```

The command streams the file and never holds the whole dump in memory. Node grows its heap lazily, so the process can reach 1 GB on a machine with room to spare; on a small VPS cap it with `NODE_OPTIONS=--max-old-space-size=256`, which held the full import at 312 MB. It keeps a product only when its `countries_tags` holds `en:poland` and it has Calories, protein, carbohydrates and fat per 100 g or 100 ml, as sold. Estimated values are ignored and kJ is never converted to kcal. It then:

1. copies the products into a work table, `nextCatalogProducts`, with `COPY`;
2. drops duplicate barcodes, keeping the last one, and builds the primary key and the trigram index;
3. in one transaction, compares the work table with the Catalog, drops the Catalog and renames the work table in its place.

Search keeps answering from the old Catalog until the last step, which holds a lock for a moment. A failure before the swap, or a dump with no usable product, leaves the Catalog as it was. Running it again on the same dump changes nothing. The summary looks like this:

```text
Read 4951309 products from /Users/you/.cache/body-os/off/openfoodfacts-products.jsonl.gz in 132.7 s
Not sold in Poland: 4910958
Skipped: 15297 (without Calories 14186, without Macronutrients 684, without a name 422, invalid Barcode 5, unreadable 0)
Catalog: 25054 products, 25054 added, 0 changed, 0 removed
```

`changed` counts products whose name, brand, Nutrition Values or package and serving amounts differ; a new scan count alone does not count.

## Database

Migration `0009_nutrition_catalog.sql` creates the `unaccent` and `pg_trgm` extensions. Both are trusted, so the database owner can create them without superuser; `postgres:17-alpine`, the local and test image, ships them. A managed Postgres must offer both.

`searchText` is a stored column, the name and brand lowercased without diacritics, with a GIN trigram index. During an import the work table sits next to the Catalog, so the disk needs room for two copies for a few seconds.

## Search

Every word of the query must start a word of the name or the brand, ignoring case and Polish diacritics: `twarog` finds "Twaróg", `sky` finds "Skyr". Products where a query word is a whole word come first, then the most scanned on Open Food Facts. When no product matches every word, the search forgives a typo: each query word must be close to a word of the product (`word_similarity` of at least 0.4), and the closest come first, so `jgurt` finds "Jogurt" and `twarg piatnca` finds "Twaróg Piątnica".

A barcode lookup tries the barcode as given and, for a 12-digit UPC-A, with a leading zero, as Open Food Facts stores it.

## Measured

On an Apple Silicon laptop, local Postgres 17 in Docker, the dump of 2026-12-06:

| What                           | First import, empty Catalog | Second import, same dump |
| ------------------------------ | --------------------------- | ------------------------ |
| Products read                  | 4,951,309                   | 4,951,309                |
| Not sold in Poland             | 4,910,958                   | 4,910,958                |
| Skipped                        | 15,297                      | 15,297                   |
| Catalog rows                   | 25,054                      | 25,054                   |
| Added, changed, removed        | 25,054, 0, 0                | 0, 0, 0                  |
| Wall time                      | 134 s                       | 137 s                    |
| Peak memory of the CLI process | 362 MB                      | 1.1 GB                   |

Of the skipped products, 14,186 have no Calories, 684 lack protein, carbohydrates or fat, 422 have no name and 5 have a barcode that is not 8 to 14 digits.

`pg_total_relation_size('"catalogProducts"')` is 7.9 MB: 4.4 MB of rows, 2.7 MB for the trigram index and 0.8 MB for the primary key. An import needs as much again for the work table until the swap.

Search latency, measured in `ProductsService.search` against the Catalog above over 40 queries of a day's eating ("skyr", "twarog", "jogurt naturalny", "piers z kurczaka", "sky", "coca cola" and 5 with a typo, such as "twarg" and "mlko"), 10 rounds each, limit 20: p50 9.5 ms, p95 61.3 ms, p99 66.7 ms, max 71.6 ms.

A query that matches by word prefix takes about 10 ms. A typo costs the failed prefix search plus a similarity scan of every row: the median of each typo query was 60 to 66 ms, and those queries set the p95. Both stay under the 150 ms target; if the Catalog grows much past 25,000 products, the similarity scan is the first thing to index.
