alter table "weighIns"
  add column "correctedWeightKg" double precision check ("correctedWeightKg" between 20 and 400);
