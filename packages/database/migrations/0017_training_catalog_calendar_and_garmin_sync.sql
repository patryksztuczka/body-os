alter table "exercises" drop constraint "exercises_name_check";

alter table "exercises"
  add constraint "exercises_name_check" check (char_length("name") between 1 and 160),
  add column "englishName" text check (char_length("englishName") between 1 and 160),
  add column "garminCategory" text check (char_length("garminCategory") between 1 and 80),
  add column "garminExerciseName" text check (char_length("garminExerciseName") between 1 and 120),
  add column "popular" boolean not null default false;

alter table "exercises"
  add column "searchText" text not null generated always as ("catalogSearchText"("name" || ' ' || coalesce("englishName", '') || ' ' || coalesce("garminCategory", ''))) stored;

create unique index "exercises_builtIn_garmin_uidx" on "exercises" ("garminCategory", "garminExerciseName") where "userId" is null and "garminCategory" is not null and "garminExerciseName" is not null;

create index "exercises_searchText_idx" on "exercises" using gin ("searchText" gin_trgm_ops);

create table "exerciseFavourites" (
  "userId" text not null references "users" ("id") on delete cascade,
  "exerciseId" uuid not null references "exercises" ("id") on delete cascade,
  "createdAt" timestamptz not null default now(),
  primary key ("userId", "exerciseId")
);

create table "exerciseWatchAliases" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text not null references "users" ("id") on delete cascade,
  "garminCategory" text not null check (char_length("garminCategory") between 1 and 80),
  "garminExerciseName" text check (char_length("garminExerciseName") between 1 and 120),
  "exerciseId" uuid not null references "exercises" ("id") on delete cascade,
  "createdAt" timestamptz not null default now()
);

create unique index "exerciseWatchAliases_user_garmin_uidx" on "exerciseWatchAliases" ("userId", "garminCategory", coalesce("garminExerciseName", ''));

alter table "templateExercises"
  add column "restSeconds" integer check ("restSeconds" between 10 and 600),
  add column "warmUpSets" integer not null default 0 check ("warmUpSets" between 0 and 10),
  add column "targetLoadKg" numeric(6, 2) check ("targetLoadKg" between 0 and 1000),
  add column "loadMode" text not null default 'progression' check ("loadMode" in ('progression', 'fixed'));

create table "plannedWorkouts" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "title" text not null check (char_length("title") between 1 and 100),
  "templateId" uuid references "templates" ("id") on delete set null,
  "recurrenceGroupId" uuid,
  "recurrencePattern" text check ("recurrencePattern" in ('weekly', 'biweekly')),
  "recurrenceUntil" date,
  "status" text not null default 'planned' check ("status" in ('planned', 'completed', 'skipped')),
  "adjustedForRecovery" boolean not null default false,
  "note" text check (char_length("note") between 1 and 1000),
  "garminWorkoutId" text,
  "garminScheduleId" text,
  "syncedPayloadHash" text,
  "syncStatus" text not null default 'pending' check ("syncStatus" in ('pending', 'synced', 'dirty', 'failed', 'not_synced')),
  "syncError" text check (char_length("syncError") between 1 and 500),
  "lastSyncedAt" timestamptz,
  "createdAt" timestamptz not null,
  "updatedAt" timestamptz not null
);

create index "plannedWorkouts_userId_day_idx" on "plannedWorkouts" ("userId", "day");

create index "plannedWorkouts_recurrenceGroupId_idx" on "plannedWorkouts" ("userId", "recurrenceGroupId") where "recurrenceGroupId" is not null;

create index "plannedWorkouts_garminWorkoutId_idx" on "plannedWorkouts" ("userId", "garminWorkoutId") where "garminWorkoutId" is not null;

create table "plannedWorkoutExercises" (
  "plannedWorkoutId" uuid not null references "plannedWorkouts" ("id") on delete cascade,
  "position" integer not null check ("position" >= 0),
  "exerciseId" uuid not null references "exercises" ("id"),
  "targetSets" integer not null check ("targetSets" between 1 and 20),
  "targetRepsMin" integer not null check ("targetRepsMin" between 1 and 100),
  "targetRepsMax" integer not null check ("targetRepsMax" between 1 and 100),
  "targetRir" numeric(3, 1) check ("targetRir" between 0 and 10),
  "restSeconds" integer check ("restSeconds" between 10 and 600),
  "warmUpSets" integer not null default 0 check ("warmUpSets" between 0 and 10),
  "targetLoadKg" numeric(6, 2) check ("targetLoadKg" between 0 and 1000),
  "loadMode" text not null default 'progression' check ("loadMode" in ('progression', 'fixed')),
  primary key ("plannedWorkoutId", "position"),
  check ("targetRepsMin" <= "targetRepsMax")
);

create index "plannedWorkoutExercises_exerciseId_idx" on "plannedWorkoutExercises" ("exerciseId");

create table "trainingSyncSettings" (
  "userId" text primary key references "users" ("id") on delete cascade,
  "autoPushEnabled" boolean not null default true,
  "horizonDays" integer not null default 14 check ("horizonDays" between 1 and 28),
  "updatedAt" timestamptz not null default now()
);

alter table "strengthSessions"
  add column "status" text not null default 'confirmed' check ("status" in ('draft', 'confirmed', 'dismissed')),
  add column "source" text not null default 'manual' check ("source" in ('manual', 'garmin', 'mcp')),
  add column "titleSnapshot" text check (char_length("titleSnapshot") between 1 and 100),
  add column "telemetryActivityId" uuid,
  add column "plannedWorkoutId" uuid references "plannedWorkouts" ("id") on delete set null,
  add column "perceivedExertion" integer check ("perceivedExertion" between 1 and 10),
  add column "draftReview" jsonb;

create unique index "strengthSessions_userId_telemetryActivityId_uidx" on "strengthSessions" ("userId", "telemetryActivityId") where "telemetryActivityId" is not null;

create index "strengthSessions_userId_status_day_idx" on "strengthSessions" ("userId", "status", "day");
