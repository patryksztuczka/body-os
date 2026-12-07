create table "drinks" (
  "userId" text not null references "users" ("id") on delete cascade,
  "id" uuid not null,
  "kind" text not null check ("kind" in ('coffee', 'alcohol', 'water')),
  "day" date not null,
  "drunkAt" timestamptz not null,
  "drunkAtOffsetMinutes" smallint not null check ("drunkAtOffsetMinutes" between -1080 and 1080),
  "loggedAt" timestamptz not null,
  primary key ("userId", "id")
);

create index "drinks_userId_day_idx" on "drinks" ("userId", "day");

create table "waterGoals" (
  "userId" text primary key references "users" ("id") on delete cascade,
  "glasses" smallint not null check ("glasses" between 1 and 20),
  "glassMl" smallint not null check ("glassMl" between 100 and 1000),
  "updatedAt" timestamptz not null
);
