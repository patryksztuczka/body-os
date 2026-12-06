create table "diagnostics_baselines" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "signal" text not null,
  "window_days" integer not null check ("window_days" >= 1),
  "minimum_sample" integer not null check ("minimum_sample" >= 1),
  "sample_count" integer not null check ("sample_count" >= 0),
  "status" text not null check ("status" in ('ready', 'insufficient_data')),
  "mean" double precision,
  "standard_deviation" double precision,
  "ewma" double precision,
  "unit" text not null,
  "computed_at" timestamptz not null,
  unique ("user_id", "day", "signal")
);

create index "diagnostics_baselines_user_id_day_idx"
  on "diagnostics_baselines" ("user_id", "day");

create table "diagnostics_daily_assessments" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "overall_severity" text not null check ("overall_severity" in ('ok', 'watch', 'alert')),
  "verdict" text not null,
  "pillar_statuses" jsonb not null default '[]'::jsonb,
  "findings" jsonb not null default '[]'::jsonb,
  "evidence" jsonb not null default '[]'::jsonb,
  "insufficient_signals" text[] not null default '{}',
  "computed_at" timestamptz not null,
  unique ("user_id", "day")
);

create index "diagnostics_daily_assessments_user_id_day_idx"
  on "diagnostics_daily_assessments" ("user_id", "day");

create table "diagnostics_job_runs" (
  "job_key" text primary key,
  "status" text not null check ("status" in ('running', 'completed', 'failed')),
  "started_at" timestamptz not null,
  "finished_at" timestamptz,
  "processed_users" integer not null default 0 check ("processed_users" >= 0),
  "error_message" text
);
