import type { NutritionBasis } from "@body-os/domain/nutrition/nutrition-values";

import type { TextLine, TextWord } from "../label-parser.ts";
import type { NutritionReading } from "../product-draft.ts";

export type LabelLayout = "cells" | "rows";

const CELL = /\S+(?: \S+)*/g;

const WORD = /\S+/g;

const ROW_HEIGHT = 0.6;

const dedent = (text: string): ReadonlyArray<string> => {
  const lines = text.split("\n");

  while (lines[0]?.trim() === "") lines.shift();

  while (lines.at(-1)?.trim() === "") lines.pop();

  const indent = Math.min(
    ...lines.flatMap((line) => (line.trim() === "" ? [] : [/^ */.exec(line)?.[0].length ?? 0])),
  );

  return lines.map((line) => line.slice(indent));
};

const wordsOf = (
  text: string,
  start: number,
  row: number,
  columns: number,
  rows: number,
): ReadonlyArray<TextWord> =>
  Array.from(text.matchAll(WORD), (match) => ({
    text: match[0],
    box: {
      x: (start + match.index) / columns,
      y: (row + (1 - ROW_HEIGHT) / 2) / rows,
      width: match[0].length / columns,
      height: ROW_HEIGHT / rows,
    },
  }));

export const linesOf = (text: string, layout: LabelLayout = "cells"): ReadonlyArray<TextLine> => {
  const rows = dedent(text);
  const columns = Math.max(...rows.map((row) => row.length)) + 2;

  return rows.flatMap((row, index): ReadonlyArray<TextLine> => {
    if (layout === "rows") {
      const words = wordsOf(row, 0, index, columns, rows.length);

      return words.length === 0 ? [] : [{ words }];
    }

    return Array.from(row.matchAll(CELL), (cell) => ({
      words: wordsOf(cell[0], cell.index, index, columns, rows.length),
    }));
  });
};

export type LabelText = {
  readonly name: string;
  readonly text: string;
  readonly basis: NutritionBasis | undefined;
  readonly values: NutritionReading;
};

export const twarogPolttlusty: LabelText = {
  name: "twaróg półtłusty: kJ and kcal on two rows, %RWS and a wrapped saturates label",
  text: `
    Wartość odżywcza          w 100 g        w porcji 50 g    %RWS*
    Wartość energetyczna      548 kJ         274 kJ
                              131 kcal       66 kcal          3 %
    Tłuszcz                   4,0 g          2,0 g            6 %
    w tym kwasy tłuszczowe    2,6 g          1,3 g            13 %
    nasycone
    Węglowodany               3,5 g          1,8 g            1 %
    w tym cukry               3,5 g          1,8 g            2 %
    Białko                    19 g           9,5 g            19 %
    Sól                       0,1 g          0,05 g           2 %
    *Referencyjna wartość spożycia dla przeciętnej osoby dorosłej
  `,
  basis: "g",
  values: {
    calories: 131,
    fat: 4,
    saturatedFat: 2.6,
    carbohydrates: 3.5,
    sugars: 3.5,
    protein: 19,
    salt: 0.1,
  },
};

export const skyr: LabelText = {
  name: "skyr naturalny: a title basis and kJ/kcal on one line",
  text: `
    Wartość odżywcza w 100 g:
    Wartość energetyczna               263 kJ / 62 kcal
    Tłuszcz                            0 g
    - w tym kwasy tłuszczowe nasycone  0 g
    Węglowodany                        4,0 g
    - w tym cukry                      4,0 g
    Białko                             11 g
    Sól                                0,10 g
  `,
  basis: "g",
  values: {
    calories: 62,
    fat: 0,
    saturatedFat: 0,
    carbohydrates: 4,
    sugars: 4,
    protein: 11,
    salt: 0.1,
  },
};

export const chlebZytni: LabelText = {
  name: "chleb żytni razowy: a slice column and fibre",
  text: `
    Wartość odżywcza                     100 g        1 kromka (40 g)
    Wartość energetyczna                 1004 kJ      402 kJ
                                         238 kcal     95 kcal
    Tłuszcz                              1,5 g        0,6 g
    w tym kwasy tłuszczowe nasycone      0,3 g        0,1 g
    Węglowodany                          44 g         18 g
    w tym cukry                          2,9 g        1,2 g
    Błonnik                              7,8 g        3,1 g
    Białko                               6,4 g        2,6 g
    Sól                                  1,1 g        0,44 g
  `,
  basis: "g",
  values: {
    calories: 238,
    fat: 1.5,
    saturatedFat: 0.3,
    carbohydrates: 44,
    sugars: 2.9,
    fibre: 7.8,
    protein: 6.4,
    salt: 1.1,
  },
};

export const jogurtNaturalny: LabelText = {
  name: "jogurt naturalny: Polish and English on every row",
  text: `
    Wartość odżywcza / Nutrition facts                    w 100 g / per 100 g
    Wartość energetyczna / Energy                           257 kJ / 61 kcal
    Tłuszcz / Fat                                                2,5 g
    w tym kwasy tłuszczowe nasycone / of which saturates         1,6 g
    Węglowodany / Carbohydrate                                   5,4 g
    w tym cukry / of which sugars                                5,4 g
    Białko / Protein                                             4,3 g
    Sól / Salt                                                   0,13 g
  `,
  basis: "g",
  values: {
    calories: 61,
    fat: 2.5,
    saturatedFat: 1.6,
    carbohydrates: 5.4,
    sugars: 5.4,
    protein: 4.3,
    salt: 0.13,
  },
};

export const mleko: LabelText = {
  name: "mleko 2%: per 100 ml and a glass column",
  text: `
    Wartość odżywcza                    w 100 ml     w szklance 250 ml
    Wartość energetyczna                 209 kJ          523 kJ
                                         50 kcal         125 kcal
    Tłuszcz                              2,0 g           5,0 g
    w tym kwasy tłuszczowe nasycone      1,3 g           3,3 g
    Węglowodany                          4,8 g           12 g
    w tym cukry                          4,8 g           12 g
    Białko                               3,4 g           8,5 g
    Sól                                  0,10 g          0,25 g
  `,
  basis: "ml",
  values: {
    calories: 50,
    fat: 2,
    saturatedFat: 1.3,
    carbohydrates: 4.8,
    sugars: 4.8,
    protein: 3.4,
    salt: 0.1,
  },
};

export const twarogChudy: LabelText = {
  name: "twaróg chudy: values printed as less than are left out",
  text: `
    Wartość odżywcza          w 100 g
    Wartość energetyczna      356 kJ / 85 kcal
    Tłuszcz                   <0,5 g
    w tym kwasy tłuszczowe nasycone   <0,1 g
    Węglowodany               3,7 g
    w tym cukry               3,7 g
    Białko                    17 g
    Sól                       0,08 g
  `,
  basis: "g",
  values: { calories: 85, carbohydrates: 3.7, sugars: 3.7, protein: 17, salt: 0.08 },
};

export const kefir: LabelText = {
  name: "kefir: units in the label column and kJ/kcal as one cell",
  text: `
    Wartość odżywcza                        w 100 g
    Wartość energetyczna (kJ/kcal)          211/50
    Tłuszcz (g)                              2,0
    w tym kwasy tłuszczowe nasycone (g)      1,3
    Węglowodany (g)                          4,0
    w tym cukry (g)                          4,0
    Białko (g)                               3,4
    Sól (g)                                  0,10
  `,
  basis: "g",
  values: {
    calories: 50,
    fat: 2,
    saturatedFat: 1.3,
    carbohydrates: 4,
    sugars: 4,
    protein: 3.4,
    salt: 0.1,
  },
};

export const maslo: LabelText = {
  name: "masło: one paragraph that wraps a label away from its value",
  text: `
    Wartość odżywcza w 100 g: wartość energetyczna 3061 kJ/744 kcal;
    tłuszcz 82 g, w tym kwasy tłuszczowe nasycone 54 g; węglowodany
    0,7 g, w tym cukry 0,7 g; białko 0,7 g; sól 0,02 g.
  `,
  basis: "g",
  values: { calories: 744, fat: 82, saturatedFat: 54, sugars: 0.7, protein: 0.7, salt: 0.02 },
};

export const goudaPlastry: LabelText = {
  name: "ser gouda w plastrach: kJ / kcal in each column",
  text: `
    Wartość odżywcza           w 100 g               w plastrze 30 g
    Wartość energetyczna       1474 kJ / 355 kcal    442 kJ / 107 kcal
    Tłuszcz                    27 g                  8,1 g
    w tym kwasy tłuszczowe     18 g                  5,4 g
    nasycone
    Węglowodany                0 g                   0 g
    w tym cukry                0 g                   0 g
    Białko                     25 g                  7,5 g
    Sól                        1,6 g                 0,48 g
  `,
  basis: "g",
  values: {
    calories: 355,
    fat: 27,
    saturatedFat: 18,
    carbohydrates: 0,
    sugars: 0,
    protein: 25,
    salt: 1.6,
  },
};

export const platkiOwsiane: LabelText = {
  name: "płatki owsiane: dots for decimals and units glued to numbers",
  text: `
    Wartość odżywcza          w 100 g        w porcji 40 g    %RWS*
    Wartość energetyczna      1552kJ         621kJ
                              371kcal        148kcal          7%
    Tłuszcz                   7.0g           2.8g             4%
    w tym kwasy tłuszczowe    1.3g           0.5g             3%
    nasycone
    Węglowodany               60g            24g              9%
    w tym cukry               1.1g           0.4g             <1%
    Błonnik                   10g            4.0g
    Białko                    13g            5.2g             10%
    Sól                       0.01g          0.00g            0%
  `,
  basis: "g",
  values: {
    calories: 371,
    fat: 7,
    saturatedFat: 1.3,
    carbohydrates: 60,
    sugars: 1.1,
    fibre: 10,
    protein: 13,
    salt: 0.01,
  },
};

export const sokPomaranczowy: LabelText = {
  name: "sok pomarańczowy: per 100 ml and a 200 ml serving",
  text: `
    Wartość odżywcza            100 ml         Porcja 200 ml
    Wartość energetyczna        188 kJ         376 kJ
                                45 kcal        90 kcal
    Tłuszcz                     0 g            0 g
    w tym kwasy tłuszczowe      0 g            0 g
    nasycone
    Węglowodany                 10 g           20 g
    w tym cukry                 10 g           20 g
    Białko                      0,7 g          1,4 g
    Sól                         0 g            0 g
  `,
  basis: "ml",
  values: {
    calories: 45,
    fat: 0,
    saturatedFat: 0,
    carbohydrates: 10,
    sugars: 10,
    protein: 0.7,
    salt: 0,
  },
};

export const kabanosy: LabelText = {
  name: "kabanosy: the OCR drops Polish letters",
  text: `
    Wartosc odzywcza w 100 g produktu
    Wartosc energetyczna            1863 kJ/449 kcal
    Tluszcz                         38 g
    w tym kwasy tluszczowe nasycone 14 g
    Weglowodany                     1,5 g
    w tym cukry                     1,0 g
    Bialko                          25 g
    Sol                             3,2 g
  `,
  basis: "g",
  values: {
    calories: 449,
    fat: 38,
    saturatedFat: 14,
    carbohydrates: 1.5,
    sugars: 1,
    protein: 25,
    salt: 3.2,
  },
};

export const hummus: LabelText = {
  name: "hummus: a 50 g serving and a decimal dot in one cell",
  text: `
    Wartość odżywcza           100 g          Porcja 50 g
    Wartość energetyczna       1197 kJ        599 kJ
                               289 kcal       145 kcal
    Tłuszcz                    24 g           12 g
    w tym kwasy tłuszczowe     2,2 g          1,1 g
    nasycone
    Węglowodany                9,3 g          4,7 g
    w tym cukry                0.6 g          0,3 g
    Błonnik                    5,1 g          2,6 g
    Białko                     7,4 g          3,7 g
    Sól                        1,1 g          0,55 g
  `,
  basis: "g",
  values: {
    calories: 289,
    fat: 24,
    saturatedFat: 2.2,
    carbohydrates: 9.3,
    sugars: 0.6,
    fibre: 5.1,
    protein: 7.4,
    salt: 1.1,
  },
};

export const serekWiejski: LabelText = {
  name: "serek wiejski: the serving column comes first",
  text: `
    Wartość odżywcza            w porcji 200 g     w 100 g
    Wartość energetyczna        836 kJ             418 kJ
                                200 kcal           100 kcal
    Tłuszcz                     10 g               5,0 g
    w tym kwasy tłuszczowe nasycone  6,6 g         3,3 g
    Węglowodany                 4,0 g              2,0 g
    w tym cukry                 3,0 g              1,5 g
    Białko                      22 g               11 g
    Sól                         1,4 g              0,7 g
  `,
  basis: "g",
  values: {
    calories: 100,
    fat: 5,
    saturatedFat: 3.3,
    carbohydrates: 2,
    sugars: 1.5,
    protein: 11,
    salt: 0.7,
  },
};

export const czekoladaGorzka: LabelText = {
  name: "czekolada gorzka: a piece column and %RWS",
  text: `
    Wartość odżywcza            100 g          1 kostka (10 g)    %RWS*
    Wartość energetyczna        2385 kJ        239 kJ
                                576 kcal       58 kcal            3 %
    Tłuszcz                     43 g           4,3 g              6 %
    w tym kwasy tłuszczowe      26 g           2,6 g              13 %
    nasycone
    Węglowodany                 31 g           3,1 g              1 %
    w tym cukry                 28 g           2,8 g              3 %
    Błonnik                     11 g           1,1 g
    Białko                      9,5 g          1,0 g              2 %
    Sól                         0,02 g         0,00 g             0 %
  `,
  basis: "g",
  values: {
    calories: 576,
    fat: 43,
    saturatedFat: 26,
    carbohydrates: 31,
    sugars: 28,
    fibre: 11,
    protein: 9.5,
    salt: 0.02,
  },
};

export const makaron: LabelText = {
  name: "makaron: the dry product per 100 g and a cooked portion of 100 g",
  text: `
    Wartość odżywcza                     w 100 g suchego produktu    w porcji 100 g ugotowanego
    Wartość energetyczna                 1490 kJ                     590 kJ
                                         352 kcal                    139 kcal
    Tłuszcz                              1,5 g                       0,6 g
    w tym kwasy tłuszczowe nasycone      0,3 g                       0,1 g
    Węglowodany                          70 g                        28 g
    w tym cukry                          3,5 g                       1,4 g
    Błonnik                              3,0 g                       1,2 g
    Białko                               13 g                        5,2 g
    Sól                                  0,01 g                      0,00 g
  `,
  basis: "g",
  values: {
    calories: 352,
    fat: 1.5,
    saturatedFat: 0.3,
    carbohydrates: 70,
    sugars: 3.5,
    fibre: 3,
    protein: 13,
    salt: 0.01,
  },
};

export const kakaoRozpuszczalne: LabelText = {
  name: "kakao rozpuszczalne: a table with a prepared column is not read at all",
  text: `
    Wartość odżywcza          w 100 g        w 100 ml napoju
                              proszku        po przygotowaniu
    Wartość energetyczna      1610 kJ        318 kJ
                              381 kcal       75 kcal
    Tłuszcz                   3,1 g          1,8 g
    Węglowodany               80 g           11 g
    Białko                    5,0 g          3,2 g
  `,
  basis: undefined,
  values: {},
};

export const peanutButter: LabelText = {
  name: "masło orzechowe: the energy label on its own row above kJ and kcal",
  text: `
    Wartość odżywcza          100 g        porcja 15 g
    Wartość energetyczna
                              2577 kJ      387 kJ
                              621 kcal     93 kcal
    Tłuszcz                   50 g         7,5 g
    w tym kwasy tłuszczowe nasycone  9,1 g 1,4 g
    Węglowodany               13 g         2,0 g
    w tym cukry               4,6 g        0,7 g
    Blonnik                   8,0 g        1,2 g
    Białko                    26 g         3,9 g
    Sól                       0,0 g        0,0 g
  `,
  basis: "g",
  values: {
    calories: 621,
    fat: 50,
    carbohydrates: 13,
    sugars: 4.6,
    fibre: 8,
    protein: 26,
    salt: 0,
  },
};

export const serekWaniliowy: LabelText = {
  name: "serek waniliowy: the OCR reads the unit g as 9 and leaves protein out",
  text: `
    Wartość odżywcza          w 100 g
    Wartość energetyczna      523 kJ / 125 kcal
    Tłuszcz                   3,0 g
    w tym kwasy tłuszczowe    2,0 g
    nasycone
    Węglowodany               15 g
    w tym cukry               14 g
    Białko                    9,0 9
    Sól                       0,1 g
  `,
  basis: "g",
  values: { calories: 125, fat: 3, saturatedFat: 2, carbohydrates: 15, sugars: 14, salt: 0.1 },
};

export const mozzarella: LabelText = {
  name: "mozzarella: half a package column and a label that names sodium",
  text: `
    Wartość odżywcza          100 g        1/2 opakowania (63 g)
    Wartość energetyczna      1047 kJ      660 kJ
                              252 kcal     159 kcal
    Tluszcz                   18 g         11 g
    w tym kwasy tluszczowe nasycone   12 g 7,6 g
    Węglowodany               1,0 g        0,6 g
    w tym cukry               1,0 g        0,6 g
    Białko                    18 g         11 g
    Sól                       0,5g         0,3g
    Sód                       0,2 g        0,13 g
  `,
  basis: "g",
  values: {
    calories: 252,
    fat: 18,
    carbohydrates: 1,
    sugars: 1,
    protein: 18,
    salt: 0.5,
  },
};

export const calwisePolishDrink: LabelText = {
  name: "Calwise prototype: Polish drink with a decimal comma and a literal zero",
  text: `
    Wartość odżywcza                         w 100 ml
    Energia                               168 kJ  40 kcal
    Tłuszcz                                    0 g
    Węglowodany                               9,5 g
    w tym cukry                               9,5 g
    Białko                                    0,4 g
    Sól                                       0,03 g
  `,
  basis: "ml",
  values: { calories: 40, fat: 0, carbohydrates: 9.5, sugars: 9.5, protein: 0.4, salt: 0.03 },
};

export const calwiseEnglish: LabelText = {
  name: "Calwise prototype: English label with a serving column first",
  text: `
                        Per serving         Per 100 g
    Energy              210 kJ 50 kcal      840 kJ 200 kcal
    Fat                 2.5 g               10 g
    of which saturates  0.5 g               2 g
    Carbohydrate        5 g                 20 g
    of which sugars     1 g                 4 g
    Protein             1.5 g               6 g
    Salt                0.2 g               0.8 g
  `,
  basis: "g",
  values: {
    calories: 200,
    fat: 10,
    saturatedFat: 2,
    carbohydrates: 20,
    sugars: 4,
    protein: 6,
    salt: 0.8,
  },
};

export const LABEL_TEXTS: ReadonlyArray<LabelText> = [
  twarogPolttlusty,
  skyr,
  chlebZytni,
  jogurtNaturalny,
  mleko,
  twarogChudy,
  kefir,
  maslo,
  goudaPlastry,
  platkiOwsiane,
  sokPomaranczowy,
  kabanosy,
  hummus,
  serekWiejski,
  czekoladaGorzka,
  makaron,
  kakaoRozpuszczalne,
  peanutButter,
  serekWaniliowy,
  mozzarella,
  calwisePolishDrink,
  calwiseEnglish,
];
