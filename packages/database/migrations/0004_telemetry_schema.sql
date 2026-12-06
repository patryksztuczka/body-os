create table "telemetry_provider_connections" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "provider" text not null check ("provider" in ('garmin', 'intervals-icu')),
  "encrypted_credentials" text not null,
  "encryption_iv" text not null,
  "key_version" smallint not null default 1 check ("key_version" >= 1),
  "status" text not null default 'active' check ("status" in ('active', 'expired', 'revoked')),
  "expires_at" timestamptz,
  "connected_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "last_synced_at" timestamptz,
  unique ("user_id", "provider")
);

create table "telemetry_daily_records" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "day" date not null,
  "source_provider" text not null check ("source_provider" in ('garmin', 'intervals-icu')),
  "synced_at" timestamptz not null,
  "payload_hash" text,
  "hrv_average" double precision,
  "hrv_samples" jsonb not null default '[]'::jsonb,
  "resting_heart_rate" double precision,
  "first_half_night_heart_rate" double precision,
  "all_day_stress" double precision,
  "night_stress" double precision,
  "first_half_night_stress" double precision,
  "sleep_duration_seconds" integer,
  "sleep_onset_at" timestamptz,
  "wake_at" timestamptz,
  "skin_temperature_deviation_celsius" double precision,
  "respiration_rate" double precision,
  "steps" integer,
  "training_load" double precision,
  "deep_sleep_seconds" integer,
  "light_sleep_seconds" integer,
  "rem_sleep_seconds" integer,
  "awake_sleep_seconds" integer,
  "body_battery_high" integer,
  "body_battery_low" integer,
  "body_battery_charged" integer,
  "body_battery_drained" integer,
  "sleep_score" integer,
  unique ("user_id", "day")
);

create table "telemetry_activities" (
  "id" uuid primary key default gen_random_uuid(),
  "user_id" text not null references "users" ("id") on delete cascade,
  "provider" text not null check ("provider" in ('garmin', 'intervals-icu')),
  "external_activity_id" text not null,
  "day" date not null,
  "activity_type" text not null,
  "name" text,
  "started_at" timestamptz not null,
  "ended_at" timestamptz,
  "duration_seconds" double precision,
  "distance_meters" double precision,
  "average_heart_rate" double precision,
  "max_heart_rate" double precision,
  "training_load" double precision,
  "aerobic_training_effect" double precision,
  "anaerobic_training_effect" double precision,
  "raw_fit_object_key" text,
  "synced_at" timestamptz not null,
  unique ("user_id", "provider", "external_activity_id")
);

create index "telemetry_activities_user_id_day_idx"
  on "telemetry_activities" ("user_id", "day", "started_at");
