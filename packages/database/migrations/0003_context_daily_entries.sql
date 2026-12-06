create table "checkIns" (
  "userId" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "tags" text[] not null default '{}' check (cardinality("tags") <= 20),
  "energy" smallint check ("energy" between 1 and 5),
  "soreness" smallint check ("soreness" between 1 and 5),
  "note" text check (char_length("note") between 1 and 280),
  "createdAt" timestamptz not null,
  "updatedAt" timestamptz not null,
  primary key ("userId", "day")
);
