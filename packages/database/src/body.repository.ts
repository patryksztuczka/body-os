import { BodyStorageError, BodyStore } from "@body-os/core/body";
import type { NewLabPanelRecord } from "@body-os/core/body";
import { BodyProfile, Sex } from "@body-os/domain/body/body-profile";
import { BodySite, Circumference } from "@body-os/domain/body/circumference";
import { Day } from "@body-os/domain/body/day";
import {
  BiomarkerCode,
  Bounds,
  LabPanel,
  LabPanelId,
  LabResult,
  LabUnit,
} from "@body-os/domain/body/lab-panel";
import { BiaReading, WeighIn, WeighInSource } from "@body-os/domain/body/weigh-in";
import { UserId } from "@body-os/domain/identity/user";
import { DateTime, Effect, Layer, Option, Schema } from "effect";
import type { Effect as EffectType } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const NullableNumber = Schema.NullOr(Schema.Finite);

const NullableText = Schema.NullOr(Schema.String);

const BodyProfileRow = Schema.Struct({ heightCm: Schema.Finite, sex: Sex });

const UpsertBodyProfile = Schema.Struct({ userId: UserId, ...BodyProfileRow.fields });

const WeighInFields = {
  takenAt: Schema.DateTimeUtcFromDate,
  weightKg: Schema.Finite,
  source: WeighInSource,
  bodyFatPercent: NullableNumber,
  muscleMassKg: NullableNumber,
  waterPercent: NullableNumber,
};

const WeighInRow = Schema.Struct({ ...WeighInFields, correctedWeightKg: NullableNumber });

const UpsertWeighIn = Schema.Struct({ userId: UserId, ...WeighInFields });

const UpsertWeighIns = Schema.Array(UpsertWeighIn);

const CircumferenceRow = Schema.Struct({ day: Day, site: BodySite, centimetres: Schema.Finite });

const UpsertCircumferences = Schema.Array(
  Schema.Struct({ userId: UserId, ...CircumferenceRow.fields }),
);

const LabPanelRow = Schema.Struct({
  id: LabPanelId,
  day: Day,
  lab: NullableText,
  note: NullableText,
  pdfObjectKey: NullableText,
});

const UpsertLabPanel = Schema.Struct({
  userId: UserId,
  day: Day,
  lab: NullableText,
  note: NullableText,
  pdfObjectKey: NullableText,
});

const LabResultRow = Schema.Struct({
  labPanelId: LabPanelId,
  biomarker: BiomarkerCode,
  value: Schema.Finite,
  unit: LabUnit,
  labRangeMin: NullableNumber,
  labRangeMax: NullableNumber,
});

const UpsertLabResults = Schema.Array(LabResultRow);

const LabPanelIdRow = Schema.Struct({ id: LabPanelId });

const toBodyProfile = (row: typeof BodyProfileRow.Type) => new BodyProfile(row);

const toWeighIn = (row: typeof WeighInRow.Type) => {
  const bodyFatPercent = Option.fromNullishOr(row.bodyFatPercent);
  const muscleMassKg = Option.fromNullishOr(row.muscleMassKg);
  const waterPercent = Option.fromNullishOr(row.waterPercent);

  return new WeighIn({
    takenAt: row.takenAt,
    weightKg: row.correctedWeightKg ?? row.weightKg,
    source: row.source,
    biaReading: [bodyFatPercent, muscleMassKg, waterPercent].some(Option.isSome)
      ? Option.some(new BiaReading({ bodyFatPercent, muscleMassKg, waterPercent }))
      : Option.none(),
  });
};

const toWeighInRow = (userId: UserId) => (weighIn: WeighIn) => {
  const bia = (read: (reading: BiaReading) => Option.Option<number>) =>
    Option.getOrNull(Option.flatMap(weighIn.biaReading, read));

  return {
    userId,
    takenAt: weighIn.takenAt,
    weightKg: weighIn.weightKg,
    source: weighIn.source,
    bodyFatPercent: bia((reading) => reading.bodyFatPercent),
    muscleMassKg: bia((reading) => reading.muscleMassKg),
    waterPercent: bia((reading) => reading.waterPercent),
  };
};

const toCircumference = (row: typeof CircumferenceRow.Type) => new Circumference(row);

const toLabResult = (row: typeof LabResultRow.Type) => {
  const min = Option.fromNullishOr(row.labRangeMin);
  const max = Option.fromNullishOr(row.labRangeMax);

  return new LabResult({
    biomarker: row.biomarker,
    value: row.value,
    unit: row.unit,
    labRange:
      Option.isSome(min) || Option.isSome(max)
        ? Option.some(new Bounds({ min, max }))
        : Option.none(),
  });
};

const toLabPanel = (
  row: typeof LabPanelRow.Type,
  results: ReadonlyArray<typeof LabResultRow.Type>,
) =>
  new LabPanel({
    id: row.id,
    day: row.day,
    lab: Option.fromNullishOr(row.lab),
    note: Option.fromNullishOr(row.note),
    pdfObjectKey: Option.fromNullishOr(row.pdfObjectKey),
    results: results.flatMap((result) =>
      result.labPanelId === row.id ? [toLabResult(result)] : [],
    ),
  });

const failsAs =
  (operation: string) =>
  <A, E, R>(effect: EffectType.Effect<A, E, R>) =>
    effect.pipe(Effect.mapError((cause) => new BodyStorageError({ operation, cause })));

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const weighInColumns = sql.literal(
    `"takenAt", "weightKg", "source", "bodyFatPercent", "muscleMassKg", "waterPercent", "correctedWeightKg"`,
  );

  const upsertBodyProfile = SqlSchema.findOne({
    Request: UpsertBodyProfile,
    Result: BodyProfileRow,
    execute: (row) => sql`
      insert into "bodyProfiles" ${sql.insert(row)}
      on conflict ("userId") do update set "heightCm" = excluded."heightCm", "sex" = excluded."sex"
      returning "heightCm", "sex"
    `,
  });

  const findBodyProfile = SqlSchema.findOneOption({
    Request: UserId,
    Result: BodyProfileRow,
    execute: (userId) => sql`
      select "heightCm", "sex" from "bodyProfiles" where "userId" = ${userId}
    `,
  });

  const upsertWeighIn = SqlSchema.findOne({
    Request: UpsertWeighIn,
    Result: WeighInRow,
    execute: (row) => sql`
      insert into "weighIns" ${sql.insert(row)}
      on conflict ("userId", "takenAt") do update set
        "weightKg" = excluded."weightKg",
        "source" = excluded."source",
        "bodyFatPercent" = excluded."bodyFatPercent",
        "muscleMassKg" = excluded."muscleMassKg",
        "waterPercent" = excluded."waterPercent"
      returning ${weighInColumns}
    `,
  });

  const deleteWeighIn = SqlSchema.void({
    Request: Schema.Struct({ userId: UserId, takenAt: Schema.DateTimeUtcFromDate }),
    execute: ({ userId, takenAt }) => sql`
      delete from "weighIns"
      where "userId" = ${userId} and "takenAt" = ${takenAt}
    `,
  });

  const correctAppleHealthWeighIn = SqlSchema.findOneOption({
    Request: Schema.Struct({
      userId: UserId,
      takenAt: Schema.DateTimeUtcFromDate,
      weightKg: Schema.Finite,
    }),
    Result: WeighInRow,
    execute: ({ userId, takenAt, weightKg }) => sql`
      update "weighIns" set "correctedWeightKg" = ${weightKg}
      where "userId" = ${userId} and "takenAt" = ${takenAt} and "source" = 'apple-health'
      returning ${weighInColumns}
    `,
  });

  const upsertWeighIns = SqlSchema.findAll({
    Request: UpsertWeighIns,
    Result: WeighInRow,
    execute: (rows) => sql`
      insert into "weighIns" ${sql.insert(rows)}
      on conflict ("userId", "takenAt") do update set
        "weightKg" = excluded."weightKg",
        "source" = excluded."source",
        "bodyFatPercent" = excluded."bodyFatPercent",
        "muscleMassKg" = excluded."muscleMassKg",
        "waterPercent" = excluded."waterPercent"
      returning ${weighInColumns}
    `,
  });

  const findWeighIns = SqlSchema.findAll({
    Request: UserId,
    Result: WeighInRow,
    execute: (userId) => sql`
      select ${weighInColumns}
      from "weighIns" where "userId" = ${userId}
      order by "takenAt"
    `,
  });

  const upsertCircumferences = SqlSchema.findAll({
    Request: UpsertCircumferences,
    Result: CircumferenceRow,
    execute: (rows) => sql`
      insert into "circumferences" ${sql.insert(rows)}
      on conflict ("userId", "day", "site") do update set "centimetres" = excluded."centimetres"
      returning "day"::text as "day", "site", "centimetres"
    `,
  });

  const deleteCircumferences = SqlSchema.void({
    Request: Schema.Struct({ userId: UserId, day: Day, site: Schema.NullOr(BodySite) }),
    execute: ({ userId, day, site }) => sql`
      delete from "circumferences"
      where "userId" = ${userId}
        and "day" = ${day}::date
        and (${site}::text is null or "site" = ${site}::text)
    `,
  });

  const findCircumferences = SqlSchema.findAll({
    Request: UserId,
    Result: CircumferenceRow,
    execute: (userId) => sql`
      select "day"::text as "day", "site", "centimetres"
      from "circumferences" where "userId" = ${userId}
      order by "day", "site"
    `,
  });

  const upsertLabPanel = SqlSchema.findOne({
    Request: UpsertLabPanel,
    Result: LabPanelIdRow,
    execute: (row) => sql`
      insert into "labPanels" ${sql.insert(row)}
      on conflict ("userId", "day") do update set
        "lab" = coalesce(excluded."lab", "labPanels"."lab"),
        "note" = coalesce(excluded."note", "labPanels"."note"),
        "pdfObjectKey" = coalesce(excluded."pdfObjectKey", "labPanels"."pdfObjectKey")
      returning "id"
    `,
  });

  const upsertLabResults = SqlSchema.void({
    Request: UpsertLabResults,
    execute: (rows) => sql`
      insert into "labResults" ${sql.insert(rows)}
      on conflict ("labPanelId", "biomarker") do update set
        "value" = excluded."value",
        "unit" = excluded."unit",
        "labRangeMin" = excluded."labRangeMin",
        "labRangeMax" = excluded."labRangeMax"
    `,
  });

  const findLabPanels = SqlSchema.findAll({
    Request: Schema.Struct({ userId: UserId, id: Schema.NullOr(LabPanelId) }),
    Result: LabPanelRow,
    execute: ({ userId, id }) => sql`
      select "id", "day"::text as "day", "lab", "note", "pdfObjectKey"
      from "labPanels"
      where "userId" = ${userId} and (${id}::uuid is null or "id" = ${id}::uuid)
      order by "day" desc
    `,
  });

  const findLabResults = SqlSchema.findAll({
    Request: Schema.Struct({ userId: UserId, id: Schema.NullOr(LabPanelId) }),
    Result: LabResultRow,
    execute: ({ userId, id }) => sql`
      select "labResults"."labPanelId", "biomarker", "value", "unit", "labRangeMin", "labRangeMax"
      from "labResults" join "labPanels" on "labPanels"."id" = "labResults"."labPanelId"
      where "labPanels"."userId" = ${userId} and (${id}::uuid is null or "labPanels"."id" = ${id}::uuid)
      order by "biomarker"
    `,
  });

  const labPanels = (userId: UserId, id: LabPanelId | null) =>
    Effect.gen(function* () {
      const panels = yield* findLabPanels({ userId, id });
      const results = yield* findLabResults({ userId, id });

      return panels.map((panel) => toLabPanel(panel, results));
    });

  const saveLabPanel = (userId: UserId, panel: NewLabPanelRecord) =>
    Effect.gen(function* () {
      const { id } = yield* upsertLabPanel({
        userId,
        day: panel.day,
        lab: Option.getOrNull(panel.lab),
        note: Option.getOrNull(panel.note),
        pdfObjectKey: Option.getOrNull(panel.pdfObjectKey),
      });

      if (panel.results.length > 0) {
        yield* upsertLabResults(
          panel.results.map((result) => ({
            labPanelId: id,
            biomarker: result.biomarker,
            value: result.value,
            unit: result.unit,
            labRangeMin: Option.getOrNull(Option.flatMap(result.labRange, (range) => range.min)),
            labRangeMax: Option.getOrNull(Option.flatMap(result.labRange, (range) => range.max)),
          })),
        );
      }

      const [saved] = yield* labPanels(userId, id);

      return yield* Effect.fromNullishOr(saved);
    }).pipe(sql.withTransaction);

  return BodyStore.of({
    saveBodyProfile: (userId, profile) =>
      upsertBodyProfile({ userId, heightCm: profile.heightCm, sex: profile.sex }).pipe(
        Effect.map(toBodyProfile),
        failsAs("saveBodyProfile"),
      ),
    findBodyProfile: (userId) =>
      findBodyProfile(userId).pipe(
        Effect.map(Option.map(toBodyProfile)),
        failsAs("findBodyProfile"),
      ),
    saveMeasurements: (userId, { weighIns, circumferences }) =>
      Effect.gen(function* () {
        const savedWeighIns =
          weighIns.length === 0 ? [] : yield* upsertWeighIns(weighIns.map(toWeighInRow(userId)));

        const savedCircumferences =
          circumferences.length === 0
            ? []
            : yield* upsertCircumferences(
                circumferences.map((circumference) => ({
                  userId,
                  day: circumference.day,
                  site: circumference.site,
                  centimetres: circumference.centimetres,
                })),
              );

        return {
          weighIns: savedWeighIns.map(toWeighIn),
          circumferences: savedCircumferences.map(toCircumference),
        };
      }).pipe(sql.withTransaction, failsAs("saveMeasurements")),
    listWeighIns: (userId) =>
      findWeighIns(userId).pipe(
        Effect.map((rows) => rows.map(toWeighIn)),
        failsAs("listWeighIns"),
      ),
    listCircumferences: (userId) =>
      findCircumferences(userId).pipe(
        Effect.map((rows) => rows.map(toCircumference)),
        failsAs("listCircumferences"),
      ),
    saveLabPanel: (userId, panel) => saveLabPanel(userId, panel).pipe(failsAs("saveLabPanel")),
    listLabPanels: (userId) => labPanels(userId, null).pipe(failsAs("listLabPanels")),
    replaceCircumferencesForDay: (userId, day, circumferences) =>
      Effect.gen(function* () {
        yield* deleteCircumferences({ userId, day, site: null });

        const saved =
          circumferences.length === 0
            ? []
            : yield* upsertCircumferences(
                circumferences.map((circumference) => ({
                  userId,
                  day: circumference.day,
                  site: circumference.site,
                  centimetres: circumference.centimetres,
                })),
              );

        return saved.map(toCircumference);
      }).pipe(sql.withTransaction, failsAs("replaceCircumferencesForDay")),
    deleteCircumference: (userId, day, site) =>
      deleteCircumferences({ userId, day, site: Option.getOrNull(site) }).pipe(
        failsAs("deleteCircumference"),
      ),
    updateWeighIn: (userId, originalTakenAt, weighIn) =>
      Effect.gen(function* () {
        if (!DateTime.Equivalence(originalTakenAt, weighIn.takenAt)) {
          yield* deleteWeighIn({ userId, takenAt: originalTakenAt });
        }

        const saved = yield* upsertWeighIn(toWeighInRow(userId)(weighIn));

        return toWeighIn(saved);
      }).pipe(sql.withTransaction, failsAs("updateWeighIn")),
    correctAppleHealthWeighIn: (userId, takenAt, weightKg) =>
      correctAppleHealthWeighIn({ userId, takenAt, weightKg }).pipe(
        Effect.map(Option.map(toWeighIn)),
        failsAs("correctAppleHealthWeighIn"),
      ),
    deleteWeighIn: (userId, takenAt) =>
      deleteWeighIn({ userId, takenAt }).pipe(failsAs("deleteWeighIn")),
  });
});

export const BodyRepository = { layer: Layer.effect(BodyStore, make) };
