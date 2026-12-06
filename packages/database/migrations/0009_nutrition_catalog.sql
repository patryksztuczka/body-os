create extension if not exists unaccent;

create extension if not exists pg_trgm;

create function "catalogSearchText"("text" text) returns text
  language sql immutable parallel safe strict
  as $$ select lower(public.unaccent('public.unaccent'::regdictionary, "text")) $$;

create table "catalogProducts" (
  "barcode" text primary key check ("barcode" ~ '^[0-9]{8,14}$'),
  "name" text not null check (char_length("name") between 1 and 200),
  "brand" text check (char_length("brand") between 1 and 100),
  "nutritionBasis" text not null check ("nutritionBasis" in ('g', 'ml')),
  "calories" real not null check ("calories" between 0 and 900),
  "protein" real not null check ("protein" between 0 and 100),
  "carbohydrates" real not null check ("carbohydrates" between 0 and 100),
  "fat" real not null check ("fat" between 0 and 100),
  "sugars" real check ("sugars" between 0 and 100),
  "saturatedFat" real check ("saturatedFat" between 0 and 100),
  "fibre" real check ("fibre" between 0 and 100),
  "salt" real check ("salt" between 0 and 100),
  "packageAmount" real check ("packageAmount" > 0 and "packageAmount" <= 100000),
  "servingAmount" real check ("servingAmount" > 0 and "servingAmount" <= 100000),
  "uniqueScans" integer not null default 0 check ("uniqueScans" >= 0),
  "lastModifiedAt" timestamptz,
  "searchText" text not null generated always as ("catalogSearchText"("name" || ' ' || coalesce("brand", ''))) stored
);

create index "catalogProducts_searchText_idx" on "catalogProducts" using gin ("searchText" gin_trgm_ops);
