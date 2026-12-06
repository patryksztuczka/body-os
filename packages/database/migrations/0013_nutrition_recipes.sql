create table "recipes" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text not null references "users" ("id") on delete cascade,
  "name" text not null check (char_length("name") between 1 and 200),
  "cookedWeight" double precision not null check ("cookedWeight" > 0 and "cookedWeight" <= 100000),
  "servingCount" integer not null check ("servingCount" between 1 and 50),
  "createdAt" timestamptz not null,
  "updatedAt" timestamptz not null,
  "searchText" text not null generated always as ("catalogSearchText"("name")) stored
);

create index "recipes_userId_idx" on "recipes" ("userId");

create table "ingredients" (
  "recipeId" uuid not null references "recipes" ("id") on delete cascade,
  "position" smallint not null check ("position" >= 0),
  "catalogBarcode" text check ("catalogBarcode" ~ '^[0-9]{8,14}$'),
  "personalProductId" uuid,
  "foodRecipeId" uuid,
  "name" text not null check (char_length("name") between 1 and 200),
  "brand" text check (char_length("brand") between 1 and 100),
  "amount" double precision not null check ("amount" > 0 and "amount" <= 100000),
  "servingName" text check (char_length("servingName") between 1 and 40),
  "servingCount" double precision check ("servingCount" > 0 and "servingCount" <= 100),
  "nutritionBasis" text not null check ("nutritionBasis" in ('g', 'ml')),
  "calories" double precision not null check ("calories" between 0 and 900),
  "protein" double precision not null check ("protein" between 0 and 100),
  "carbohydrates" double precision not null check ("carbohydrates" between 0 and 100),
  "fat" double precision not null check ("fat" between 0 and 100),
  "sugars" double precision check ("sugars" between 0 and 100),
  "saturatedFat" double precision check ("saturatedFat" between 0 and 100),
  "fibre" double precision check ("fibre" between 0 and 100),
  "salt" double precision check ("salt" between 0 and 100),
  primary key ("recipeId", "position"),
  constraint "ingredients_food_check" check (num_nonnulls("catalogBarcode", "personalProductId", "foodRecipeId") = 1),
  constraint "ingredients_serving_check" check (("servingName" is null) = ("servingCount" is null))
);

alter table "foodEntries" add column "recipeId" uuid;

alter table "foodEntries" drop constraint "foodEntries_food_check";

alter table "foodEntries" add constraint "foodEntries_food_check" check (num_nonnulls("catalogBarcode", "personalProductId", "recipeId") = 1);

alter table "favourites" add column "recipeId" uuid references "recipes" ("id") on delete cascade;

alter table "favourites" drop constraint "favourites_food_check";

alter table "favourites" add constraint "favourites_food_check" check (num_nonnulls("catalogBarcode", "personalProductId", "recipeId") = 1);

create unique index "favourites_userId_recipeId_uidx" on "favourites" ("userId", "recipeId") where "recipeId" is not null;
