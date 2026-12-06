create table "exercises" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text references "users" ("id") on delete cascade,
  "name" text not null check (char_length("name") between 1 and 100),
  "primaryMuscleGroup" text not null check ("primaryMuscleGroup" in ('chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'core', 'quadriceps', 'hamstrings', 'glutes', 'calves')),
  "secondaryMuscleGroups" text[] not null default '{}' check ("secondaryMuscleGroups" <@ array['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'core', 'quadriceps', 'hamstrings', 'glutes', 'calves']::text[]),
  "equipment" text check ("equipment" in ('barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'other')),
  "createdAt" timestamptz not null default now()
);

create unique index "exercises_userId_name_uidx" on "exercises" ("userId", lower("name")) where "userId" is not null;

create unique index "exercises_builtIn_name_uidx" on "exercises" (lower("name")) where "userId" is null;

create table "templates" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text not null references "users" ("id") on delete cascade,
  "name" text not null check (char_length("name") between 1 and 100),
  "createdAt" timestamptz not null,
  "updatedAt" timestamptz not null
);

create index "templates_userId_idx" on "templates" ("userId");

create table "templateExercises" (
  "templateId" uuid not null references "templates" ("id") on delete cascade,
  "position" integer not null check ("position" >= 0),
  "exerciseId" uuid not null references "exercises" ("id"),
  "targetSets" integer not null check ("targetSets" between 1 and 20),
  "targetRepsMin" integer not null check ("targetRepsMin" between 1 and 100),
  "targetRepsMax" integer not null check ("targetRepsMax" between 1 and 100),
  "targetRir" numeric(3, 1) check ("targetRir" between 0 and 10),
  primary key ("templateId", "position"),
  check ("targetRepsMin" <= "targetRepsMax")
);

create index "templateExercises_exerciseId_idx" on "templateExercises" ("exerciseId");

create table "strengthSessions" (
  "id" uuid primary key default gen_random_uuid(),
  "userId" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "startedAt" timestamptz,
  "endedAt" timestamptz,
  "templateId" uuid references "templates" ("id") on delete set null,
  "note" text check (char_length("note") between 1 and 1000),
  "loggedAt" timestamptz not null,
  check ("endedAt" >= "startedAt")
);

create index "strengthSessions_userId_day_idx" on "strengthSessions" ("userId", "day");

create table "sets" (
  "strengthSessionId" uuid not null references "strengthSessions" ("id") on delete cascade,
  "exercisePosition" integer not null check ("exercisePosition" >= 0),
  "setNumber" integer not null check ("setNumber" >= 1),
  "exerciseId" uuid not null references "exercises" ("id"),
  "kind" text not null check ("kind" in ('working', 'warmUp')),
  "load" numeric(6, 2) not null check ("load" between 0 and 1000),
  "reps" integer not null check ("reps" between 1 and 100),
  "rir" numeric(3, 1) check ("rir" between 0 and 10),
  primary key ("strengthSessionId", "exercisePosition", "setNumber")
);

create index "sets_exerciseId_idx" on "sets" ("exerciseId");

insert into "exercises" ("name", "primaryMuscleGroup", "secondaryMuscleGroups", "equipment") values
  ('Przysiad ze sztangą', 'quadriceps', array['glutes']::text[], 'barbell'),
  ('Martwy ciąg', 'hamstrings', array['glutes', 'back']::text[], 'barbell'),
  ('Martwy ciąg rumuński', 'hamstrings', array['glutes']::text[], 'barbell'),
  ('Wyciskanie sztangi na ławce płaskiej', 'chest', array['triceps', 'shoulders']::text[], 'barbell'),
  ('Wyciskanie hantli na ławce skośnej', 'chest', array['shoulders', 'triceps']::text[], 'dumbbell'),
  ('Wyciskanie żołnierskie', 'shoulders', array['triceps']::text[], 'barbell'),
  ('Podciąganie nachwytem', 'back', array['biceps']::text[], 'bodyweight'),
  ('Wiosłowanie sztangą', 'back', array['biceps']::text[], 'barbell'),
  ('Wiosłowanie hantlem', 'back', array['biceps']::text[], 'dumbbell'),
  ('Ściąganie drążka wyciągu górnego', 'back', array['biceps']::text[], 'cable'),
  ('Hip thrust', 'glutes', array['hamstrings']::text[], 'barbell'),
  ('Wykroki z hantlami', 'quadriceps', array['glutes']::text[], 'dumbbell'),
  ('Wypychanie nogami na suwnicy', 'quadriceps', array['glutes']::text[], 'machine'),
  ('Prostowanie nóg na maszynie', 'quadriceps', array[]::text[], 'machine'),
  ('Uginanie nóg na maszynie', 'hamstrings', array[]::text[], 'machine'),
  ('Wspięcia na palce', 'calves', array[]::text[], 'machine'),
  ('Uginanie ramion ze sztangą', 'biceps', array['forearms']::text[], 'barbell'),
  ('Prostowanie ramion na wyciągu', 'triceps', array[]::text[], 'cable'),
  ('Wznosy hantli bokiem', 'shoulders', array[]::text[], 'dumbbell'),
  ('Face pull', 'shoulders', array['back']::text[], 'cable'),
  ('Pompki na poręczach', 'chest', array['triceps', 'shoulders']::text[], 'bodyweight'),
  ('Plank', 'core', array[]::text[], 'bodyweight');
