drop index "catalogProducts_searchText_idx";

alter table "catalogProducts" drop constraint "catalogProducts_barcode_check";

alter table "catalogProducts"
  add constraint "catalogProducts_barcode_check"
    check ("barcode" ~ '^([0-9]{8,14}|[a-z][a-z0-9-]{0,79})$'),
  add column "verified" boolean not null default false,
  add column "attribution" text not null default 'Open Food Facts'
    check (char_length("attribution") between 1 and 100),
  add column "sourceId" text check (char_length("sourceId") between 1 and 100),
  add column "aliases" text not null default '' check (char_length("aliases") <= 500),
  add column "servings" jsonb not null default '[]'::jsonb check (jsonb_typeof("servings") = 'array'),
  drop column "searchText";

alter table "catalogProducts"
  add column "searchText" text not null generated always as ("catalogSearchText"("name" || ' ' || coalesce("brand", '') || ' ' || "aliases")) stored;

create index "catalogProducts_searchText_idx" on "catalogProducts" using gin ("searchText" gin_trgm_ops);

create index "catalogProducts_verified_idx" on "catalogProducts" ("barcode") where "verified";

alter table "servings" drop constraint "servings_catalogBarcode_check";

alter table "servings"
  add constraint "servings_catalogBarcode_check"
    check ("catalogBarcode" ~ '^([0-9]{8,14}|[a-z][a-z0-9-]{0,79})$');

alter table "favourites" drop constraint "favourites_catalogBarcode_check";

alter table "favourites"
  add constraint "favourites_catalogBarcode_check"
    check ("catalogBarcode" ~ '^([0-9]{8,14}|[a-z][a-z0-9-]{0,79})$');

alter table "foodEntries" drop constraint "foodEntries_catalogBarcode_check";

alter table "foodEntries"
  add constraint "foodEntries_catalogBarcode_check"
    check ("catalogBarcode" ~ '^([0-9]{8,14}|[a-z][a-z0-9-]{0,79})$');

alter table "ingredients" drop constraint "ingredients_catalogBarcode_check";

alter table "ingredients"
  add constraint "ingredients_catalogBarcode_check"
    check ("catalogBarcode" ~ '^([0-9]{8,14}|[a-z][a-z0-9-]{0,79})$');
