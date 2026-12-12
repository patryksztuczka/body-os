alter table "telemetry_activities"
  add column if not exists "calories" double precision,
  add column if not exists "hr_zone_1_seconds" double precision,
  add column if not exists "hr_zone_2_seconds" double precision,
  add column if not exists "hr_zone_3_seconds" double precision,
  add column if not exists "hr_zone_4_seconds" double precision,
  add column if not exists "hr_zone_5_seconds" double precision,
  add column if not exists "elevation_gain_meters" double precision,
  add column if not exists "average_power_watts" double precision;

alter table "telemetry_daily_records"
  add column if not exists "active_kilocalories" integer,
  add column if not exists "moderate_intensity_minutes" integer,
  add column if not exists "vigorous_intensity_minutes" integer,
  add column if not exists "high_stress_seconds" integer,
  add column if not exists "sleep_awake_count" integer;
