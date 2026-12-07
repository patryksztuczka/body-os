import { CALORIES_MAX, GRAMS_MAX } from "@body-os/domain/nutrition/nutrition-values";
import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";

import type { NutritionField } from "./product-draft.ts";

export type TextBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type TextWord = { readonly text: string; readonly box: TextBox };

export type TextLine = { readonly words: ReadonlyArray<TextWord> };

export type LabelRead<A> = { readonly value: A; readonly box: TextBox };

export type LabelFrame = {
  readonly basis: LabelRead<NutritionBasis> | undefined;
  readonly values: Partial<Readonly<Record<NutritionField, LabelRead<number>>>>;
};

export const EMPTY_LABEL_FRAME: LabelFrame = { basis: undefined, values: {} };

const KJ_PER_KCAL = 4.184;

const KJ_MAX = Math.ceil(CALORIES_MAX * KJ_PER_KCAL);

const KJ_TOLERANCE = 0.03;

const KJ_ALLOWANCE = 5;

const COLUMN_TOLERANCE = 0.6;

const COLUMN_MARGIN = 2;

const ROW_OVERLAP = 0.5;

const PREPARED_REACH = 2;

const ENERGY_REACH = 2;

type Token = {
  readonly text: string;
  readonly folded: string;
  readonly kind: "number" | "word" | "symbol";
  readonly x0: number;
  readonly x1: number;
  readonly box: TextBox;
  readonly line: number;
};

type Row = { readonly tokens: ReadonlyArray<Token>; readonly center: number };

type Segment = {
  readonly row: number;
  readonly phrase: ReadonlyArray<Token>;
  readonly cells: ReadonlyArray<Token>;
  readonly next: ReadonlyArray<Token>;
};

type CellUnit = "g" | "kj" | "kcal";

type Cell = {
  readonly unit: CellUnit;
  readonly value: number;
  readonly x0: number;
  readonly x1: number;
  readonly box: TextBox;
};

type Header = {
  readonly basis: NutritionBasis;
  readonly row: number;
  readonly x0: number;
  readonly x1: number;
  readonly box: TextBox;
  readonly standalone: boolean;
};

type Topic = NutritionField | "energy";

type Picked = { readonly unit: CellUnit; readonly cell: Cell } | "blocked";

const NUMBER = /^\d+(?:[.,]\d+)?$/;

const TOKEN = /\d+(?:[.,]\d+)?|\p{L}+|[^\s\p{L}\d]/gu;

const UNITS: ReadonlySet<string> = new Set(["g", "kj", "kcal", "mg", "ml", "µg", "μg"]);

const PERCENT_TAIL: ReadonlySet<string> = new Set(["rws", "ri", "gda", "rda"]);

const CELL_SYMBOLS: ReadonlySet<string> = new Set(["/", "|", "*", ",", ";", ".", "%", ":"]);

const PHRASE_SYMBOLS: ReadonlySet<string> = new Set([
  "/",
  "|",
  "*",
  ",",
  ";",
  ".",
  ":",
  "-",
  "–",
  "—",
  "(",
  ")",
  "[",
  "]",
  "•",
  "·",
]);

const QUALIFIERS: ReadonlySet<string> = new Set(["<", ">", "≤", "≥", "~", "≈"]);

const ENDING_PUNCTUATION: ReadonlySet<string> = new Set([",", ";", "."]);

const BASIS_LEADS: ReadonlySet<string> = new Set(["w", "na", "per", "/"]);

const NUTRIENT_WORDS: ReadonlySet<string> = new Set([
  "w",
  "tym",
  "z",
  "tego",
  "kwasy",
  "kwasow",
  "tluszczowe",
  "tluszczowych",
  "nasycone",
  "nasyconych",
  "of",
  "which",
  "saturates",
  "saturated",
  "fat",
  "fatty",
  "acids",
  "wartosc",
  "energetyczna",
  "kaloryczna",
  "energia",
  "energy",
  "value",
  "kj",
  "kcal",
  "g",
  "cukry",
  "cukrow",
  "sugars",
  "bialko",
  "bialka",
  "protein",
  "sol",
  "salt",
  "blonnik",
  "pokarmowy",
  "fibre",
  "fiber",
  "dietary",
  "weglowodany",
  "weglowodanow",
  "carbohydrate",
  "carbohydrates",
  "tluszcz",
  "tluszczu",
  "total",
  "calkowity",
]);

const SERVING_WORDS = [
  "porcj",
  "serving",
  "portion",
  "opakowan",
  "kromk",
  "sztuk",
  "szklan",
  "lyzk",
  "plaster",
  "plastr",
  "kostk",
  "kawal",
  "rws",
  "gda",
];

const PREPARED = /przygotowan(?:iu|ego|ej|ym|y)$|^prepared$|^reconstituted$/;

const folded = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[łŁ]/g, "l")
    .toLowerCase();

const kindOf = (text: string): Token["kind"] => {
  if (NUMBER.test(text)) return "number";

  return /\p{L}/u.test(text) ? "word" : "symbol";
};

const tokensOf = (word: TextWord, line: number): ReadonlyArray<Token> => {
  const length = Math.max(word.text.length, 1);

  return Array.from(word.text.matchAll(TOKEN), (match) => {
    const start = match.index;
    const text = match[0];
    const kind = kindOf(text);

    return {
      text,
      folded: folded(text),
      kind,
      x0: word.box.x + (word.box.width * start) / length,
      x1: word.box.x + (word.box.width * (start + text.length)) / length,
      box: word.box,
      line,
    };
  });
};

const centerOf = (box: TextBox): number => box.y + box.height / 2;

const lineBoxOf = (line: TextLine): TextBox | undefined => {
  if (line.words.length === 0) return undefined;

  const x0 = Math.min(...line.words.map(({ box }) => box.x));
  const y0 = Math.min(...line.words.map(({ box }) => box.y));
  const x1 = Math.max(...line.words.map(({ box }) => box.x + box.width));
  const y1 = Math.max(...line.words.map(({ box }) => box.y + box.height));

  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

type Placed = { readonly box: TextBox; readonly tokens: ReadonlyArray<Token> };

const rowsOf = (lines: ReadonlyArray<TextLine>): ReadonlyArray<Row> => {
  const placed: Array<Placed> = [];

  lines.forEach((line, index) => {
    const box = lineBoxOf(line);

    if (box === undefined) return;

    placed.push({ box, tokens: line.words.flatMap((word) => tokensOf(word, index)) });
  });

  placed.sort((left, right) => centerOf(left.box) - centerOf(right.box));

  const rows: Array<{ tokens: Array<Token>; center: number; height: number; count: number }> = [];

  for (const line of placed) {
    const center = centerOf(line.box);

    const row = rows.find(
      (candidate) =>
        Math.abs(candidate.center - center) <=
        ROW_OVERLAP * Math.min(candidate.height, line.box.height),
    );

    if (row === undefined) {
      rows.push({ tokens: [...line.tokens], center, height: line.box.height, count: 1 });
    } else {
      row.tokens.push(...line.tokens);
      row.center = (row.center * row.count + center) / (row.count + 1);
      row.height = (row.height * row.count + line.box.height) / (row.count + 1);
      row.count += 1;
    }
  }

  return rows
    .map((row) => ({
      tokens: [...row.tokens].sort((left, right) => left.x0 - right.x0),
      center: row.center,
    }))
    .sort((left, right) => left.center - right.center);
};

const isUnit = (token: Token): boolean => token.kind === "word" && UNITS.has(token.folded);

const PHRASE_ONLY: ReadonlySet<string> = new Set(["(", "[", "-", "–", "—", "•", "·"]);

const continuesCells = (token: Token): boolean =>
  token.kind === "number" ||
  isUnit(token) ||
  (token.kind === "word" && PERCENT_TAIL.has(token.folded)) ||
  (token.kind === "symbol" && !PHRASE_ONLY.has(token.text));

const segmentsOf = (row: Row, index: number): ReadonlyArray<Segment> => {
  const segments: Array<{ phrase: Array<Token>; cells: Array<Token> }> = [];
  let current = { phrase: new Array<Token>(), cells: new Array<Token>() };

  for (const token of row.tokens) {
    const inCells = current.cells.length > 0;

    if (inCells && continuesCells(token)) {
      current.cells.push(token);
    } else if (inCells) {
      segments.push(current);
      current = { phrase: [token], cells: [] };
    } else if (token.kind === "number") {
      current.cells.push(token);
    } else {
      current.phrase.push(token);
    }
  }

  segments.push(current);

  return segments.map((segment, position) => ({
    row: index,
    phrase: segment.phrase,
    cells: segment.cells,
    next: segments[position + 1]?.phrase ?? [],
  }));
};

const words = (tokens: ReadonlyArray<Token>): ReadonlyArray<string> =>
  tokens.flatMap((token) => (token.kind === "word" ? [token.folded] : []));

const TITLE_WORDS = ["odzywcz", "zywieniow", "nutrition"];

const topicOf = (phrase: ReadonlyArray<Token>): Topic | "none" | "ambiguous" => {
  const found = new Set<Topic>();
  const phraseWords = words(phrase);

  if (phraseWords.some((word) => TITLE_WORDS.some((title) => word.startsWith(title)))) {
    return "none";
  }

  for (const word of phraseWords) {
    if (word.startsWith("nasycon") || word.startsWith("saturat") || word.startsWith("kwas")) {
      found.add("saturatedFat");
    } else if (word.startsWith("cukr") || word.startsWith("sugar")) {
      found.add("sugars");
    } else if (word.startsWith("blonnik") || word.startsWith("fibre") || word === "fiber") {
      found.add("fibre");
    } else if (word.startsWith("weglowodan") || word.startsWith("carbohydrat")) {
      found.add("carbohydrates");
    } else if (word.startsWith("bialk") || word === "protein") {
      found.add("protein");
    } else if (word === "sol" || word === "salt") {
      found.add("salt");
    } else if (word === "tluszcz" || word === "tluszczu" || word === "fat") {
      found.add("fat");
    } else if (word.startsWith("energ") || word === "kaloryczna") {
      found.add("energy");
    }
  }

  if (found.has("saturatedFat")) return "saturatedFat";

  if (found.has("sugars")) return "sugars";

  const [only, ...others] = found;

  if (only === undefined) return "none";

  return others.length === 0 ? only : "ambiguous";
};

const isServingWord = (word: string): boolean =>
  SERVING_WORDS.some((serving) => word.startsWith(serving));

const basisOf = (token: Token | undefined): NutritionBasis | undefined => {
  if (token?.folded === "g") return "g";

  if (token?.folded === "ml") return "ml";

  return undefined;
};

const headersOf = (segment: Segment, rowTokens: ReadonlyArray<Token>): ReadonlyArray<Header> => {
  const [amount, unit] = segment.cells;
  const basis = basisOf(unit);

  if (amount?.text !== "100" || basis === undefined) return [];

  const lead = segment.phrase.at(-1);
  const leads = lead !== undefined && BASIS_LEADS.has(lead.folded) ? lead : undefined;

  if (topicOf(segment.phrase) !== "none") return [];

  if (leads === undefined && words(segment.phrase).some(isServingWord)) return [];
  const x0 = (leads ?? amount).x0;
  const x1 = unit?.x1 ?? amount.x1;
  const lineTokens = rowTokens.filter((token) => token.line === amount.line);

  const standalone = lineTokens.every(
    (token) =>
      token.kind !== "word" ||
      BASIS_LEADS.has(token.folded) ||
      UNITS.has(token.folded) ||
      token.folded === "produktu",
  );

  return [
    {
      basis,
      row: segment.row,
      x0,
      x1,
      box: { x: x0, y: amount.box.y, width: x1 - x0, height: amount.box.height },
      standalone,
    },
  ];
};

const mergedHeader = (headers: ReadonlyArray<Header>): Header | undefined => {
  const [first, ...rest] = headers;

  if (first === undefined) return undefined;

  if (rest.some((header) => header.row !== first.row || header.basis !== first.basis)) {
    return undefined;
  }

  const x0 = Math.min(first.x0, ...rest.map((header) => header.x0));
  const x1 = Math.max(first.x1, ...rest.map((header) => header.x1));

  return {
    ...first,
    x0,
    x1,
    box: { ...first.box, x: x0, width: x1 - x0 },
    standalone: headers.every((header) => header.standalone),
  };
};

const valueOf = (text: string): number => Number(text.replace(",", "."));

type Grammar = { readonly cells: ReadonlyArray<Cell>; readonly valid: boolean };

const phraseUnits = (phrase: ReadonlyArray<Token>): ReadonlyArray<CellUnit> =>
  words(phrase).flatMap((word): ReadonlyArray<CellUnit> => {
    if (word === "kj" || word === "kcal" || word === "g") return [word];

    return [];
  });

const cellBox = (tokens: ReadonlyArray<Token>): TextBox => {
  const first = tokens[0];
  const last = tokens.at(-1);

  if (first === undefined || last === undefined) return { x: 0, y: 0, width: 0, height: 0 };

  return { x: first.x0, y: first.box.y, width: last.x1 - first.x0, height: first.box.height };
};

const unitOf = (token: Token | undefined): CellUnit | "percent" | "other" | undefined => {
  if (token === undefined) return undefined;

  if (token.text === "%") return "percent";

  if (token.kind !== "word") return undefined;

  if (token.folded === "g" || token.folded === "kj" || token.folded === "kcal") {
    return token.folded;
  }

  return UNITS.has(token.folded) ? "other" : undefined;
};

const grammarOf = (segment: Segment): Grammar => {
  const tokens = segment.cells;
  const implied = phraseUnits(segment.phrase);
  const cells: Array<Cell> = [];
  let index = 0;
  let unitless: Array<Token> = [];

  const close = (): boolean => {
    if (unitless.length === 0) return true;

    const units = implied.length === unitless.length ? implied : undefined;

    if (units === undefined) return false;

    unitless.forEach((token, position) => {
      const unit = units[position];

      if (unit !== undefined) {
        cells.push({
          unit,
          value: valueOf(token.text),
          x0: token.x0,
          x1: token.x1,
          box: cellBox([token]),
        });
      }
    });
    unitless = [];

    return true;
  };

  while (index < tokens.length) {
    const token = tokens[index];

    if (token === undefined) break;

    if (
      QUALIFIERS.has(token.text) &&
      tokens[index + 1]?.kind === "number" &&
      unitOf(tokens[index + 2]) === "percent"
    ) {
      index += 3;
    } else if (token.kind === "number") {
      const next = tokens[index + 1];
      const after = tokens[index + 2];

      const thousands =
        next?.kind === "number" &&
        /^\d{3}$/.test(next.text) &&
        /^\d{1}$/.test(token.text) &&
        unitOf(after) === "kj";

      const number = thousands ? { ...token, text: `${token.text}${next.text}` } : token;
      const unitToken = thousands ? after : next;
      const unit = unitOf(unitToken);

      if (unit === "percent") {
        index += 2;
      } else if (unit === "other") {
        return { cells, valid: false };
      } else if (unit === undefined) {
        unitless.push(number);
        index += 1;
      } else {
        if (unitless.length > 0) return { cells, valid: false };

        const used = thousands ? [token, next, after] : [token, next];
        const last = used.at(-1) ?? token;

        cells.push({
          unit,
          value: valueOf(number.text),
          x0: token.x0,
          x1: last.x1,
          box: cellBox([token, last]),
        });
        index += used.length;
      }
    } else if (token.text === "/" || token.text === "|") {
      index += 1;
    } else if (token.kind === "symbol" && CELL_SYMBOLS.has(token.text)) {
      if (!close()) return { cells, valid: false };

      index += 1;
    } else if (token.kind === "word" && PERCENT_TAIL.has(token.folded)) {
      index += 1;
    } else {
      return { cells, valid: false };
    }
  }

  return { cells, valid: close() };
};

const phraseIsClean = (phrase: ReadonlyArray<Token>): boolean => {
  const last = phrase.at(-1);

  if (last !== undefined && (last.text === "(" || last.text === "[")) return false;

  return phrase.every((token) =>
    token.kind === "word" ? NUTRIENT_WORDS.has(token.folded) : PHRASE_SYMBOLS.has(token.text),
  );
};

const endsCleanly = (segment: Segment): boolean => {
  if (segment.next.length === 0) return true;

  const last = segment.cells.at(-1);

  if (last !== undefined && ENDING_PUNCTUATION.has(last.text)) return true;

  const topic = topicOf(segment.next);

  return topic !== "none" && topic !== "ambiguous" && phraseIsClean(segment.next);
};

const inRange = (cell: Cell): boolean => {
  if (cell.unit === "kcal") return cell.value <= CALORIES_MAX;

  if (cell.unit === "kj") return cell.value <= KJ_MAX;

  return cell.value <= GRAMS_MAX;
};

type Slot = {
  readonly cells: ReadonlyArray<Cell>;
  readonly x0: number;
  readonly x1: number;
};

const slotOf = (cells: ReadonlyArray<Cell>): Slot => ({
  cells,
  x0: Math.min(...cells.map((cell) => cell.x0)),
  x1: Math.max(...cells.map((cell) => cell.x1)),
});

const slotsOf = (cells: ReadonlyArray<Cell>): ReadonlyArray<Slot> => {
  const ordered = [...cells].sort((left, right) => left.x0 - right.x0);
  const slots: Array<Slot> = [];
  let index = 0;

  while (index < ordered.length) {
    const cell = ordered[index];
    const next = ordered[index + 1];

    if (cell === undefined) break;

    const paired =
      next !== undefined && cell.unit !== "g" && next.unit !== "g" && next.unit !== cell.unit;

    slots.push(slotOf(paired ? [cell, next] : [cell]));
    index += paired ? 2 : 1;
  }

  return slots;
};

const center = (span: { readonly x0: number; readonly x1: number }): number =>
  (span.x0 + span.x1) / 2;

const pickColumn = (
  slots: ReadonlyArray<Slot>,
  header: Header,
  aligned: boolean,
): Slot | "blocked" | undefined => {
  if (slots.length === 0) return undefined;

  if (!aligned) return slots.length === 1 ? slots[0] : "blocked";

  const target = center(header);

  const ranked = slots
    .map((slot) => ({ slot, distance: Math.abs(center(slot) - target) }))
    .sort((left, right) => left.distance - right.distance);

  const [nearest, second] = ranked;

  if (nearest === undefined) return undefined;

  const tolerance =
    COLUMN_TOLERANCE * Math.max(header.x1 - header.x0, nearest.slot.x1 - nearest.slot.x0);

  if (nearest.distance > tolerance) return undefined;

  if (second !== undefined && second.distance < COLUMN_MARGIN * nearest.distance) {
    return "blocked";
  }

  return nearest.slot;
};

type Evidence = {
  readonly topic: Topic;
  readonly picks: ReadonlyArray<Picked>;
};

const evidenceOf = (
  segment: Segment,
  topic: Topic,
  header: Header,
  aligned: boolean,
  servingColumns: boolean,
): Evidence | undefined => {
  const grammar = grammarOf(segment);
  const hasValues = grammar.cells.length > 0;

  if (!hasValues && grammar.valid) return undefined;

  const valid =
    grammar.valid &&
    phraseIsClean(segment.phrase) &&
    endsCleanly(segment) &&
    grammar.cells.every(inRange);

  if (!valid) return { topic, picks: ["blocked"] };

  const units: ReadonlyArray<CellUnit> = topic === "energy" ? ["kj", "kcal"] : ["g"];

  if (grammar.cells.some((cell) => !units.includes(cell.unit))) {
    return { topic, picks: ["blocked"] };
  }

  const slots = slotsOf(grammar.cells);

  const crowded = units.some(
    (unit) => slots.filter((slot) => slot.cells.some((cell) => cell.unit === unit)).length > 1,
  );

  if (crowded && !servingColumns) return { topic, picks: ["blocked"] };

  const pick = pickColumn(slots, header, aligned);

  if (pick === undefined) return undefined;

  const picks: ReadonlyArray<Picked> =
    pick === "blocked" ? ["blocked"] : pick.cells.map((cell) => ({ unit: cell.unit, cell }));

  return { topic, picks };
};

const preparedNear = (rows: ReadonlyArray<Row>, header: Header): boolean =>
  rows.some(
    (row, index) =>
      Math.abs(index - header.row) <= PREPARED_REACH &&
      row.tokens.some((token) => token.kind === "word" && PREPARED.test(token.folded)),
  );

const servingColumnsNear = (rows: ReadonlyArray<Row>, header: Header): boolean =>
  rows.some(
    (row, index) =>
      Math.abs(index - header.row) <= 1 &&
      row.tokens.some((token) => token.kind === "word" && isServingWord(token.folded)),
  );

type Collected = {
  readonly blocked: boolean;
  readonly cells: ReadonlyArray<Cell>;
};

const collect = (
  evidence: ReadonlyArray<Evidence>,
  topic: Topic,
  unit: CellUnit,
): Collected | undefined => {
  const picks = evidence.filter((item) => item.topic === topic).flatMap((item) => item.picks);

  if (picks.length === 0) return undefined;

  const cells = picks.flatMap((pick) =>
    pick !== "blocked" && pick.unit === unit ? [pick.cell] : [],
  );

  return { blocked: picks.includes("blocked"), cells };
};

const agreed = (collected: Collected | undefined): Cell | "blocked" | undefined => {
  if (collected === undefined) return undefined;

  if (collected.blocked) return "blocked";

  const [first, ...rest] = collected.cells;

  if (first === undefined) return undefined;

  return rest.every((cell) => cell.value === first.value) ? first : "blocked";
};

const caloriesOf = (evidence: ReadonlyArray<Evidence>): LabelRead<number> | undefined => {
  const kcal = agreed(collect(evidence, "energy", "kcal"));
  const kj = agreed(collect(evidence, "energy", "kj"));

  if (kcal === undefined || kcal === "blocked" || kj === "blocked") return undefined;

  if (kj !== undefined) {
    const expected = kcal.value * KJ_PER_KCAL;

    if (Math.abs(kj.value - expected) > Math.max(kj.value * KJ_TOLERANCE, KJ_ALLOWANCE)) {
      return undefined;
    }
  }

  return { value: kcal.value, box: kcal.box };
};

const GRAM_FIELDS = [
  "protein",
  "carbohydrates",
  "fat",
  "sugars",
  "saturatedFat",
  "fibre",
  "salt",
] as const;

const energyContinues = (segment: Segment): boolean => {
  const { cells } = grammarOf(segment);

  return (
    segment.phrase.length === 0 && cells.length > 0 && cells.every((cell) => cell.unit !== "g")
  );
};

export const readLabel = (lines: ReadonlyArray<TextLine>): LabelFrame => {
  const rows = rowsOf(lines);
  const segments = rows.flatMap(segmentsOf);

  const firstNutrientRow = segments.find((segment) => {
    const topic = topicOf(segment.phrase);

    return topic !== "none" && topic !== "ambiguous" && segment.cells.length > 0;
  })?.row;

  const candidates = segments.flatMap((segment) =>
    headersOf(segment, rows[segment.row]?.tokens ?? []),
  );

  const above =
    firstNutrientRow === undefined
      ? candidates
      : candidates.filter((header) => header.row <= firstNutrientRow);

  const lastRow = Math.max(...above.map((header) => header.row));
  const bases = new Set(candidates.map((header) => header.basis));

  const header =
    bases.size === 1 ? mergedHeader(above.filter((item) => item.row === lastRow)) : undefined;

  if (header === undefined || preparedNear(rows, header)) return EMPTY_LABEL_FRAME;

  const servingColumns = servingColumnsNear(rows, header);
  const aligned = servingColumns || header.standalone;
  const evidence: Array<Evidence> = [];
  let energyRow: number | undefined;

  segments.forEach((segment) => {
    if (segment.row <= header.row && segment.cells[0]?.text === "100") return;

    const topic = topicOf(segment.phrase);

    if (topic === "energy") energyRow = segment.row;

    const continued =
      topic === "none" &&
      energyRow !== undefined &&
      segment.row > energyRow &&
      segment.row - energyRow <= ENERGY_REACH &&
      energyContinues(segment);

    if (topic === "ambiguous" || (topic === "none" && !continued)) return;

    if (topic !== "energy" && !continued) energyRow = undefined;

    const found = evidenceOf(
      segment,
      topic === "none" ? "energy" : topic,
      header,
      aligned,
      servingColumns,
    );

    if (found !== undefined) evidence.push(found);
  });

  const values: Partial<Record<NutritionField, LabelRead<number>>> = {};
  const calories = caloriesOf(evidence);

  if (calories !== undefined) values.calories = calories;

  for (const field of GRAM_FIELDS) {
    const cell = agreed(collect(evidence, field, "g"));

    if (cell !== undefined && cell !== "blocked") {
      values[field] = { value: cell.value, box: cell.box };
    }
  }

  return { basis: { value: header.basis, box: header.box }, values };
};
