create table "personalProducts" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text not null references "users" ("id") on delete cascade,
  "barcode" text check ("barcode" ~ '^[0-9]{8,14}$'),
  "name" text not null check (char_length("name") between 1 and 200),
  "brand" text check (char_length("brand") between 1 and 100),
  "nutritionBasis" text not null check ("nutritionBasis" in ('g', 'ml')),
  "calories" double precision not null check ("calories" between 0 and 900),
  "protein" double precision not null check ("protein" between 0 and 100),
  "carbohydrates" double precision not null check ("carbohydrates" between 0 and 100),
  "fat" double precision not null check ("fat" between 0 and 100),
  "sugars" double precision check ("sugars" between 0 and 100),
  "saturatedFat" double precision check ("saturatedFat" between 0 and 100),
  "fibre" double precision check ("fibre" between 0 and 100),
  "salt" double precision check ("salt" between 0 and 100),
  "createdAt" timestamptz not null,
  "updatedAt" timestamptz not null,
  "searchText" text not null generated always as ("catalogSearchText"("name" || ' ' || coalesce("brand", ''))) stored
);

create index "personalProducts_userId_idx" on "personalProducts" ("userId");

create unique index "personalProducts_userId_barcode_uidx" on "personalProducts" ("userId", "barcode") where "barcode" is not null;

create table "servings" (
  "id" bigint generated always as identity primary key,
  "userId" text not null references "users" ("id") on delete cascade,
  "catalogBarcode" text check ("catalogBarcode" ~ '^[0-9]{8,14}$'),
  "personalProductId" uuid references "personalProducts" ("id") on delete cascade,
  "name" text not null check (char_length("name") between 1 and 40),
  "amount" double precision not null check ("amount" > 0 and "amount" <= 100000),
  "createdAt" timestamptz not null,
  constraint "servings_product_check" check (num_nonnulls("catalogBarcode", "personalProductId") = 1)
);

create unique index "servings_userId_catalogBarcode_name_uidx" on "servings" ("userId", "catalogBarcode", lower("name")) where "catalogBarcode" is not null;

create unique index "servings_personalProductId_name_uidx" on "servings" ("personalProductId", lower("name")) where "personalProductId" is not null;

create table "favourites" (
  "id" bigint generated always as identity primary key,
  "userId" text not null references "users" ("id") on delete cascade,
  "catalogBarcode" text check ("catalogBarcode" ~ '^[0-9]{8,14}$'),
  "personalProductId" uuid references "personalProducts" ("id") on delete cascade,
  "createdAt" timestamptz not null,
  constraint "favourites_food_check" check (num_nonnulls("catalogBarcode", "personalProductId") = 1)
);

create unique index "favourites_userId_catalogBarcode_uidx" on "favourites" ("userId", "catalogBarcode") where "catalogBarcode" is not null;

create unique index "favourites_userId_personalProductId_uidx" on "favourites" ("userId", "personalProductId") where "personalProductId" is not null;
