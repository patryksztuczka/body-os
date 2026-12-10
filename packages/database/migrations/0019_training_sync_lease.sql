alter table "trainingSyncSettings" add column if not exists "pushLockedUntil" timestamptz;

alter table "trainingSyncSettings" alter column "updatedAt" drop not null;
