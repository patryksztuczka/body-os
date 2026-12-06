create table "bodyProfiles" (
  "userId" text primary key references "users" ("id") on delete cascade,
  "heightCm" double precision not null check ("heightCm" between 100 and 250),
  "sex" text not null check ("sex" in ('male', 'female'))
);

create table "weighIns" (
  "userId" text not null references "users" ("id") on delete cascade,
  "takenAt" timestamptz not null,
  "weightKg" double precision not null check ("weightKg" between 20 and 400),
  "source" text not null check ("source" in ('apple-health', 'manual')),
  "bodyFatPercent" double precision check ("bodyFatPercent" between 0 and 100),
  "muscleMassKg" double precision check ("muscleMassKg" between 0 and 300),
  "waterPercent" double precision check ("waterPercent" between 0 and 100),
  primary key ("userId", "takenAt")
);

create table "circumferences" (
  "userId" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "site" text not null check ("site" in ('waist', 'neck', 'hips', 'chest', 'arm', 'thigh')),
  "centimetres" double precision not null check ("centimetres" between 10 and 300),
  primary key ("userId", "day", "site")
);

create table "labPanels" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "lab" text check (char_length("lab") between 1 and 120),
  "note" text check (char_length("note") between 1 and 2000),
  "pdfObjectKey" text check (char_length("pdfObjectKey") between 1 and 512),
  unique ("userId", "day")
);

create table "labResults" (
  "labPanelId" uuid not null references "labPanels" ("id") on delete cascade,
  "biomarker" text not null check ("biomarker" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  "value" double precision not null,
  "unit" text not null check (char_length("unit") <= 32),
  "labRangeMin" double precision,
  "labRangeMax" double precision,
  primary key ("labPanelId", "biomarker")
);
