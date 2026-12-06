alter table "diagnostics_experiments"
  add column "food_intervention" text
    check ("food_intervention" in ('meal_cutoff', 'protein_target'));
