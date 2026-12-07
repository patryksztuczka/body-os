import { describe, expect, it } from "vite-plus/test";

import { readLabel } from "./label-parser.ts";
import type { LabelFrame, TextLine } from "./label-parser.ts";
import type { NutritionReading } from "./product-draft.ts";
import { LABEL_TEXTS, linesOf } from "./testing/label-texts.ts";

const valuesOf = (frame: LabelFrame): NutritionReading =>
  Object.fromEntries(Object.entries(frame.values).map(([field, read]) => [field, read.value]));

const at = (top: number, ...entries: ReadonlyArray<readonly [string, number]>): TextLine => ({
  words: entries.map(([text, x]) => ({
    text,
    box: { x, y: top, width: 35, height: 16 },
  })),
});

const table = (...lines: ReadonlyArray<ReadonlyArray<readonly [string, number]>>) =>
  lines.map((entries, index) => at(index * 30, ...entries));

const transformed = (lines: ReadonlyArray<TextLine>, scale: number, offset: number) =>
  lines.map((line) => ({
    words: line.words.map(({ text, box }) => ({
      text,
      box: {
        x: box.x * scale + offset,
        y: box.y * scale,
        width: box.width * scale,
        height: box.height * scale,
      },
    })),
  }));

describe("readLabel on real labels", () => {
  it("has at least twenty real label texts", () => {
    expect(LABEL_TEXTS.length).toBeGreaterThanOrEqual(20);
  });

  describe.each(["cells", "rows"] as const)("when the OCR returns %s", (layout) => {
    it.each(LABEL_TEXTS.map((label) => [label.name, label] as const))("%s", (_name, label) => {
      const frame = readLabel(linesOf(label.text, layout));

      expect(frame.basis?.value).toBe(label.basis);
      expect(valuesOf(frame)).toStrictEqual(label.values);
    });
  });

  it("marks where on the label each value was read", () => {
    const frame = readLabel(
      linesOf(`
        Wartość odżywcza          w 100 g
        Białko                    19 g
      `),
    );

    expect(frame.basis?.box.x).toBeCloseTo(26 / 35);
    expect(frame.values.protein?.box.x).toBeCloseTo(26 / 35);
    expect(frame.values.protein?.box.y).toBeCloseTo(0.6);
  });
});

describe("readLabel abstains", () => {
  it("reads nothing without a per 100 g or per 100 ml basis", () => {
    expect(
      readLabel(
        linesOf(`
          Wartość energetyczna      548 kJ / 131 kcal
          Białko                    19 g
        `),
      ),
    ).toStrictEqual({ basis: undefined, values: {} });
  });

  it("reads nothing when the label has both a per 100 g and a per 100 ml column", () => {
    const frame = readLabel(
      linesOf(`
        Wartość odżywcza          w 100 g        w 100 ml
        Białko                    19 g           18 g
      `),
    );

    expect(frame).toStrictEqual({ basis: undefined, values: {} });
  });

  it("leaves out a value printed with a word it does not know", () => {
    for (const row of [
      "Białko                    ok. 19 g",
      "Białko                    około 19 g",
      "Białko                    mniej niż 0,5 g",
      "Białko                    19 g szacunkowo",
      "Białko                    ~19 g",
      "Białko                    ≥ 19 g",
      "Białko                    (19 g)",
      "Białko mleka              19 g",
      "Białko                    19 mg",
      "Białko                    19",
    ]) {
      const frame = readLabel(
        linesOf(`
          Wartość odżywcza          w 100 g
          ${row}
          Sól                       0,1 g
        `),
      );

      expect({ row, protein: frame.values.protein, salt: frame.values.salt?.value }).toStrictEqual({
        row,
        protein: undefined,
        salt: 0.1,
      });
    }
  });

  it("leaves out calories when kJ and kcal disagree, and never works them out from kJ", () => {
    const disagree = readLabel(
      linesOf(`
        Wartość odżywcza          w 100 g
        Wartość energetyczna      900 kJ / 131 kcal
      `),
    );

    const kjOnly = readLabel(
      linesOf(`
        Wartość odżywcza          w 100 g
        Wartość energetyczna      548 kJ
      `),
    );

    expect(disagree.values.calories).toBeUndefined();
    expect(kjOnly.values.calories).toBeUndefined();
  });

  it("leaves out a field read twice with different values", () => {
    const frame = readLabel(
      linesOf(`
        Wartość odżywcza          w 100 g
        Białko                    19 g
        Białko                    9 g
      `),
    );

    expect(frame.values.protein).toBeUndefined();
  });

  it("leaves out values above what 100 g can hold", () => {
    const frame = readLabel(
      linesOf(`
        Wartość odżywcza          w 100 g
        Wartość energetyczna      4184 kJ / 1000 kcal
        Węglowodany               190 g
      `),
    );

    expect(frame.values).toStrictEqual({});
  });

  it("does not take a serving value as the per 100 g value", () => {
    const frame = readLabel(
      linesOf(`
        Wartość odżywcza          w 100 g        w porcji 50 g
        Białko                                   9,5 g
      `),
    );

    expect(frame.values.protein).toBeUndefined();
  });
});

describe("readLabel on the Calwise prototype's rules", () => {
  it("uses the explicit per 100 g column instead of the serving column", () => {
    const frame = readLabel(
      table(
        [
          ["Per", 250],
          ["serving", 290],
          ["Per", 520],
          ["100", 560],
          ["g", 605],
        ],
        [
          ["Energy", 10],
          ["210", 250],
          ["kJ", 290],
          ["50", 335],
          ["kcal", 375],
          ["840", 535],
          ["kJ", 580],
          ["200", 625],
          ["kcal", 670],
        ],
        [
          ["Fat", 10],
          ["2.5", 265],
          ["g", 305],
          ["10", 570],
          ["g", 610],
        ],
        [
          ["Protein", 10],
          ["1.5", 265],
          ["g", 305],
          ["6", 570],
          ["g", 610],
        ],
      ),
    );

    expect(valuesOf(frame)).toStrictEqual({ calories: 200, fat: 10, protein: 6 });
  });

  it("does not infer a missing serving column heading", () => {
    const frame = readLabel(
      table(
        [
          ["Per", 500],
          ["100", 540],
          ["g", 585],
        ],
        [
          ["Protein", 10],
          ["2", 280],
          ["g", 320],
          ["7", 540],
          ["g", 585],
        ],
      ),
    );

    expect(frame.values).toStrictEqual({});
  });

  it("does not take package metadata for a column", () => {
    const frame = readLabel(
      table(
        [
          ["Serving", 10],
          ["size", 80],
          ["30", 150],
          ["g", 190],
        ],
        [
          ["Per", 500],
          ["100", 540],
          ["g", 585],
        ],
        [
          ["Protein", 10],
          ["2", 280],
          ["g", 320],
        ],
      ),
    );

    expect(frame.values).toStrictEqual({});
  });

  it("requires a value under the column whatever the scale or offset", () => {
    const nearby = table(
      [
        ["Per", 500],
        ["100", 540],
        ["g", 585],
      ],
      [
        ["Protein", 10],
        ["2", 450],
        ["g", 490],
      ],
    );

    const under = table(
      [
        ["Per", 500],
        ["100", 540],
        ["g", 585],
      ],
      [
        ["Protein", 10],
        ["7", 540],
        ["g", 585],
      ],
    );

    for (const [scale, offset] of [
      [1, 0],
      [0.5, 200],
      [2, 100],
    ] as const) {
      expect(readLabel(transformed(nearby, scale, offset)).values).toStrictEqual({});
      expect(readLabel(transformed(under, scale, offset)).values.protein?.value).toBe(7);
    }
  });

  it("keeps the nearest value when the serving column is narrow", () => {
    const frame = readLabel(
      table(
        [
          ["Serving", 440],
          ["Per", 500],
          ["100", 540],
          ["g", 585],
        ],
        [
          ["Protein", 10],
          ["2", 475],
          ["g", 515],
          ["7", 540],
          ["g", 585],
        ],
      ),
    );

    expect(frame.values.protein?.value).toBe(7);
  });

  it("rejects a prepared per 100 g column in English and Polish", () => {
    for (const header of [
      [
        ["Per", 480],
        ["100", 520],
        ["g", 565],
        ["as", 610],
        ["prepared", 650],
      ],
      [
        ["w", 480],
        ["100", 520],
        ["g", 565],
        ["po", 610],
        ["przygotowaniu", 650],
      ],
    ] as const) {
      const frame = readLabel(
        table(header, [
          ["Protein", 10],
          ["7", 520],
          ["g", 565],
        ]),
      );

      expect(frame).toStrictEqual({ basis: undefined, values: {} });
    }
  });

  it("rejects a prepared marker on the rows around the heading", () => {
    const frame = readLabel(
      table(
        [
          ["po", 500],
          ["przygotowaniu", 540],
        ],
        [
          ["w", 500],
          ["100", 540],
          ["g", 585],
        ],
        [
          ["Białko", 10],
          ["7", 540],
          ["g", 585],
        ],
      ),
    );

    expect(frame).toStrictEqual({ basis: undefined, values: {} });
  });

  it.each([
    ["less than", ["less", "than"]],
    ["approximately", ["approximately"]],
    ["mniej niż", ["mniej", "niż"]],
    ["około", ["około"]],
    ["co najwyżej", ["co", "najwyżej"]],
    ["greater or equal", [">", "="]],
  ] as const)("rejects a value qualified with %s", (_name, qualifier) => {
    const frame = readLabel(
      table(
        [
          ["Per", 500],
          ["100", 540],
          ["g", 585],
        ],
        [
          ["Protein", 10],
          ...qualifier.map((word, index) => [word, 380 + index * 45] as const),
          ["0.5", 540],
          ["g", 585],
        ],
        [
          ["Fat", 10],
          ["8", 540],
          ["g", 585],
        ],
      ),
    );

    expect(frame.values.protein).toBeUndefined();
    expect(frame.values.fat?.value).toBe(8);
  });

  it("allows a label colon and a table border between the columns", () => {
    const frame = readLabel(
      table(
        [
          ["Per", 280],
          ["serving", 320],
          ["Per", 500],
          ["100", 540],
          ["g", 585],
        ],
        [
          ["Protein:", 10],
          ["0.2g", 280],
          ["|", 500],
          ["7g", 540],
        ],
      ),
    );

    expect(frame.values.protein?.value).toBe(7);
  });
});
