alter table "catalogProducts"
  alter column "calories" type double precision using "calories"::numeric::double precision,
  alter column "protein" type double precision using "protein"::numeric::double precision,
  alter column "carbohydrates" type double precision using "carbohydrates"::numeric::double precision,
  alter column "fat" type double precision using "fat"::numeric::double precision,
  alter column "sugars" type double precision using "sugars"::numeric::double precision,
  alter column "saturatedFat" type double precision using "saturatedFat"::numeric::double precision,
  alter column "fibre" type double precision using "fibre"::numeric::double precision,
  alter column "salt" type double precision using "salt"::numeric::double precision,
  alter column "packageAmount" type double precision using "packageAmount"::numeric::double precision,
  alter column "servingAmount" type double precision using "servingAmount"::numeric::double precision;
