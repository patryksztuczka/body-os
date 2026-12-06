create table "foodEntries" (
  "userId" text not null references "users" ("id") on delete cascade,
  "id" uuid not null,
  "day" date not null,
  "meal" text not null check ("meal" in ('breakfast', 'lunch', 'dinner', 'snack')),
  "eatenAt" timestamptz not null,
  "eatenAtOffsetMinutes" smallint not null check ("eatenAtOffsetMinutes" between -1080 and 1080),
  "catalogBarcode" text check ("catalogBarcode" ~ '^[0-9]{8,14}$'),
  "personalProductId" uuid,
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
  "loggedAt" timestamptz not null,
  "updatedAt" timestamptz not null,
  "searchText" text not null generated always as ("catalogSearchText"("name" || ' ' || coalesce("brand", ''))) stored,
  primary key ("userId", "id"),
  constraint "foodEntries_food_check" check (num_nonnulls("catalogBarcode", "personalProductId") = 1),
  constraint "foodEntries_serving_check" check (("servingName" is null) = ("servingCount" is null))
);

create index "foodEntries_userId_day_idx" on "foodEntries" ("userId", "day");

create index "foodEntries_userId_eatenAt_idx" on "foodEntries" ("userId", "eatenAt" desc);

create table "dayClosures" (
  "userId" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "closedAt" timestamptz not null,
  primary key ("userId", "day")
);

create table "nutritionGoals" (
  "userId" text not null references "users" ("id") on delete cascade,
  "appliesFrom" date not null,
  "calories" integer not null check ("calories" between 1000 and 6000),
  "proteinPerKilogram" double precision not null check ("proteinPerKilogram" between 0.8 and 3),
  "referenceWeight" double precision not null check ("referenceWeight" between 30 and 300),
  "pace" double precision check ("pace" in (0, -0.25, -0.5)),
  "setAt" timestamptz not null,
  primary key ("userId", "appliesFrom")
);
