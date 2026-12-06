create table "diagnostics_experiments" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "intervention" text not null,
  "hypothesis" text not null,
  "start_day" date not null,
  "end_day" date not null,
  "target_signals" text[] not null check (cardinality("target_signals") >= 1),
  "status" text not null default 'active' check ("status" in ('active', 'completed', 'cancelled')),
  "notes" text,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  check ("end_day" >= "start_day")
);

create index "diagnostics_experiments_user_id_start_day_idx"
  on "diagnostics_experiments" ("user_id", "start_day" desc);

create table "diagnostics_experiment_adherence_days" (
  "experiment_id" uuid not null references "diagnostics_experiments" ("id") on delete cascade,
  "day" date not null,
  "adhered" boolean not null,
  "note" text,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  primary key ("experiment_id", "day")
);
