import { Attribution, CatalogSlug, ProductName } from "@body-os/domain/nutrition/catalog-product";
import { checkConsistency } from "@body-os/domain/nutrition/consistency-check";
import {
  Calories,
  Grams,
  NutritionBasis,
  NutritionValues,
} from "@body-os/domain/nutrition/nutrition-values";
import { Amount, Serving, ServingName } from "@body-os/domain/nutrition/serving";
import { Result, Schema } from "effect";

import { VerifiedCatalogInvalidRowError } from "./catalog.errors.ts";
import type { CatalogProductRecord } from "./catalog.store.ts";

export const VERIFIED_CATALOG_HEADERS = [
  "slug",
  "name",
  "aliases",
  "category",
  "nutritionBasis",
  "calories",
  "protein",
  "carbohydrates",
  "fat",
  "sugars",
  "saturatedFat",
  "fibre",
  "salt",
  "servings",
  "source",
  "sourceId",
] as const;

const ALIASES_MAX_LENGTH = 500;

const SOURCE_ID_MAX_LENGTH = 100;

const NUMBER_PATTERN = /^-?\d+(?:\.\d+)?$/;

const isCatalogSlug = Schema.is(CatalogSlug);

const isProductName = Schema.is(ProductName);

const isNutritionBasis = Schema.is(NutritionBasis);

const isCalories = Schema.is(Calories);

const isGrams = Schema.is(Grams);

const isAttribution = Schema.is(Attribution);

const isServingName = Schema.is(ServingName);

const isAmount = Schema.is(Amount);

interface CsvRow {
  readonly line: number;
  readonly fields: ReadonlyArray<string>;
}

const invalid = (line: number, slug: string, reason: string) =>
  Result.fail(new VerifiedCatalogInvalidRowError({ line, slug, reason }));

const parseCsvRows = (
  raw: string,
): Result.Result<ReadonlyArray<CsvRow>, VerifiedCatalogInvalidRowError> => {
  const text = raw.startsWith("\uFEFF") ? raw.slice(1) : raw;
  const rows: Array<CsvRow> = [];
  let row: Array<string> = [];
  let field = "";
  let inQuotes = false;
  let afterClosingQuote = false;
  let line = 1;
  let rowStartLine = 1;

  const finishRow = () => {
    row.push(field);

    if (!(row.length === 1 && row[0]?.trim() === "")) {
      rows.push({ line: rowStartLine, fields: row });
    }

    row = [];
    field = "";
    afterClosingQuote = false;
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? "";

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          afterClosingQuote = true;
        }
      } else {
        field += char;

        if (char === "\r") {
          if (text[index + 1] === "\n") {
            field += "\n";
            index += 1;
          }

          line += 1;
        } else if (char === "\n") {
          line += 1;
        }
      }

      continue;
    }

    if (afterClosingQuote) {
      if (char === ",") {
        row.push(field);
        field = "";
        afterClosingQuote = false;
      } else if (char === "\r" || char === "\n") {
        finishRow();

        if (char === "\r" && text[index + 1] === "\n") {
          index += 1;
        }

        line += 1;
        rowStartLine = line;
      } else {
        return invalid(rowStartLine, row[0] ?? "", "unexpected character after closing quote");
      }

      continue;
    }

    if (char === '"') {
      if (field.length === 0) {
        inQuotes = true;
      } else {
        return invalid(rowStartLine, row[0] ?? "", "unexpected quote in unquoted field");
      }
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\r" || char === "\n") {
      finishRow();

      if (char === "\r" && text[index + 1] === "\n") {
        index += 1;
      }

      line += 1;
      rowStartLine = line;
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    return invalid(rowStartLine, row[0] ?? "", "unclosed quote");
  }

  if (row.length > 0 || field.length > 0 || afterClosingQuote) {
    finishRow();
  }

  return Result.succeed(rows);
};

const parseDecimal = (raw: string): number | null => {
  const trimmed = raw.trim();

  if (!NUMBER_PATTERN.test(trimmed)) {
    return null;
  }

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) ? parsed : null;
};

const parseOptionalGrams = (
  raw: string,
  field: string,
  line: number,
  slug: string,
): Result.Result<number | null, VerifiedCatalogInvalidRowError> => {
  const trimmed = raw.trim();

  if (trimmed.length === 0) {
    return Result.succeed(null);
  }

  const parsed = parseDecimal(trimmed);

  if (parsed === null || !isGrams(parsed)) {
    return invalid(line, slug, `invalid ${field} value "${trimmed}"`);
  }

  return Result.succeed(parsed);
};

const parseServings = (
  raw: string,
  line: number,
  slug: string,
): Result.Result<ReadonlyArray<Serving>, VerifiedCatalogInvalidRowError> => {
  const trimmed = raw.trim();

  if (trimmed.length === 0) {
    return Result.succeed([]);
  }

  const servings: Array<Serving> = [];
  const seenNames = new Set<string>();

  for (const part of trimmed.split(";")) {
    const entry = part.trim();

    if (entry.length === 0) {
      return invalid(line, slug, "empty serving entry");
    }

    const separator = entry.lastIndexOf(":");

    if (separator === -1) {
      return invalid(line, slug, `serving "${entry}" must use Name:amount format`);
    }

    const name = entry.slice(0, separator).trim();
    const amountRaw = entry.slice(separator + 1).trim();

    if (!isServingName(name)) {
      return invalid(line, slug, `invalid serving name "${name}"`);
    }

    const amount = parseDecimal(amountRaw);

    if (amount === null || !isAmount(amount)) {
      return invalid(line, slug, `invalid serving amount "${amountRaw}" for "${name}"`);
    }

    const lowered = name.toLowerCase();

    if (seenNames.has(lowered)) {
      return invalid(line, slug, `duplicate serving name "${name}"`);
    }

    seenNames.add(lowered);
    servings.push(new Serving({ name, amount }));
  }

  return Result.succeed(servings);
};

const normalizeAliases = (raw: string): string =>
  raw
    .split(";")
    .map((alias) => alias.replace(/\s+/g, " ").trim())
    .filter((alias) => alias.length > 0)
    .join(" ");

const parseRow = (
  row: CsvRow,
  seenSlugs: Set<string>,
): Result.Result<CatalogProductRecord, VerifiedCatalogInvalidRowError> => {
  const { line, fields } = row;
  const rawSlug = fields[0]?.trim() ?? "";

  if (fields.length !== VERIFIED_CATALOG_HEADERS.length) {
    return invalid(
      line,
      rawSlug,
      `expected ${VERIFIED_CATALOG_HEADERS.length} columns, got ${fields.length}`,
    );
  }

  const [
    slugField = "",
    nameField = "",
    aliasesField = "",
    _categoryField = "",
    basisField = "",
    caloriesField = "",
    proteinField = "",
    carbohydratesField = "",
    fatField = "",
    sugarsField = "",
    saturatedFatField = "",
    fibreField = "",
    saltField = "",
    servingsField = "",
    sourceField = "",
    sourceIdField = "",
  ] = fields;

  const slug = slugField.trim();

  if (!isCatalogSlug(slug)) {
    return invalid(line, slug, `invalid slug "${slug}"`);
  }

  if (seenSlugs.has(slug)) {
    return invalid(line, slug, `duplicate slug "${slug}"`);
  }

  seenSlugs.add(slug);

  const name = nameField.trim();

  if (!isProductName(name)) {
    return invalid(line, slug, `invalid name "${name}"`);
  }

  const aliases = normalizeAliases(aliasesField);

  if (aliases.length > ALIASES_MAX_LENGTH) {
    return invalid(line, slug, `aliases exceed ${ALIASES_MAX_LENGTH} characters`);
  }

  const nutritionBasis = basisField.trim();

  if (!isNutritionBasis(nutritionBasis)) {
    return invalid(line, slug, `invalid nutritionBasis "${nutritionBasis}"`);
  }

  const calories = parseDecimal(caloriesField);

  if (calories === null || !isCalories(calories)) {
    return invalid(line, slug, `invalid calories value "${caloriesField.trim()}"`);
  }

  const protein = parseDecimal(proteinField);

  if (protein === null || !isGrams(protein)) {
    return invalid(line, slug, `invalid protein value "${proteinField.trim()}"`);
  }

  const carbohydrates = parseDecimal(carbohydratesField);

  if (carbohydrates === null || !isGrams(carbohydrates)) {
    return invalid(line, slug, `invalid carbohydrates value "${carbohydratesField.trim()}"`);
  }

  const fat = parseDecimal(fatField);

  if (fat === null || !isGrams(fat)) {
    return invalid(line, slug, `invalid fat value "${fatField.trim()}"`);
  }

  const sugars = parseOptionalGrams(sugarsField, "sugars", line, slug);

  if (Result.isFailure(sugars)) {
    return Result.fail(sugars.failure);
  }

  const saturatedFat = parseOptionalGrams(saturatedFatField, "saturatedFat", line, slug);

  if (Result.isFailure(saturatedFat)) {
    return Result.fail(saturatedFat.failure);
  }

  const fibre = parseOptionalGrams(fibreField, "fibre", line, slug);

  if (Result.isFailure(fibre)) {
    return Result.fail(fibre.failure);
  }

  const salt = parseOptionalGrams(saltField, "salt", line, slug);

  if (Result.isFailure(salt)) {
    return Result.fail(salt.failure);
  }

  const nutritionValues = new NutritionValues({
    calories,
    protein,
    carbohydrates,
    fat,
    sugars: sugars.success,
    saturatedFat: saturatedFat.success,
    fibre: fibre.success,
    salt: salt.success,
  });

  const consistency = checkConsistency(nutritionValues);

  if (Result.isFailure(consistency)) {
    const { field, actual, expected } = consistency.failure;

    return invalid(line, slug, `inconsistent ${field} (got ${actual}, expected ${expected})`);
  }

  const servings = parseServings(servingsField, line, slug);

  if (Result.isFailure(servings)) {
    return Result.fail(servings.failure);
  }

  const rawSource = sourceField.trim();

  if (!isAttribution(rawSource)) {
    return invalid(line, slug, `invalid source "${sourceField.trim()}"`);
  }

  const attribution = rawSource;

  const trimmedSourceId = sourceIdField.trim();
  const sourceId = trimmedSourceId.length === 0 ? null : trimmedSourceId;

  if (sourceId !== null && sourceId.length > SOURCE_ID_MAX_LENGTH) {
    return invalid(line, slug, `sourceId exceeds ${SOURCE_ID_MAX_LENGTH} characters`);
  }

  return Result.succeed({
    barcode: slug,
    name,
    brand: null,
    nutritionBasis,
    nutritionValues,
    packageAmount: null,
    servingAmount: null,
    uniqueScans: 0,
    lastModifiedAt: null,
    verified: true,
    attribution,
    sourceId,
    aliases,
    servings: servings.success,
  });
};

export const parseVerifiedCatalogCsv = (
  csvText: string,
): Result.Result<ReadonlyArray<CatalogProductRecord>, VerifiedCatalogInvalidRowError> => {
  const parsed = parseCsvRows(csvText);

  if (Result.isFailure(parsed)) {
    return Result.fail(parsed.failure);
  }

  const [header, ...dataRows] = parsed.success;

  if (header === undefined) {
    return Result.succeed([]);
  }

  const headerValid =
    header.fields.length === VERIFIED_CATALOG_HEADERS.length &&
    VERIFIED_CATALOG_HEADERS.every((column, index) => header.fields[index] === column);

  if (!headerValid) {
    return invalid(header.line, "", `header must be ${VERIFIED_CATALOG_HEADERS.join(",")}`);
  }

  const records: Array<CatalogProductRecord> = [];
  const seenSlugs = new Set<string>();

  for (const row of dataRows) {
    const record = parseRow(row, seenSlugs);

    if (Result.isFailure(record)) {
      return Result.fail(record.failure);
    }

    records.push(record.success);
  }

  return Result.succeed(records);
};
