import { Option } from "effect";
import { describe, expect, it } from "vite-plus/test";

import {
  decimalText,
  formatDecimal,
  formatSignedDecimal,
  formatWhole,
  parseDecimal,
} from "./decimal.ts";

describe("parseDecimal", () => {
  it.each([
    ["82,4", 82.4],
    ["82.4", 82.4],
    [" 180 ", 180],
  ])("reads %s as %s", (text, value) => {
    expect(parseDecimal(text)).toStrictEqual(Option.some(value));
  });

  it.each(["", "abc", "82,4 kg", "-3", "1,2,3"])("refuses %j", (text) => {
    expect(parseDecimal(text)).toStrictEqual(Option.none());
  });
});

describe("formatDecimal", () => {
  it("writes a Polish decimal comma and a real minus sign", () => {
    expect(formatDecimal(82.44, 1)).toBe("82,4");
    expect(formatDecimal(-0.31, 2)).toBe("−0,31");
    expect(formatDecimal(-0.001, 2)).toBe("0,00");
  });

  it("signs a change", () => {
    expect(formatSignedDecimal(0.25, 2)).toBe("+0,25");
    expect(formatSignedDecimal(-0.25, 2)).toBe("−0,25");
    expect(formatSignedDecimal(0, 2)).toBe("0,00");
  });

  it("writes a stored value back as typed", () => {
    expect(decimalText(180)).toBe("180");
    expect(decimalText(5.25)).toBe("5,25");
  });
});

describe("formatWhole", () => {
  it("groups thousands with a space that does not break", () => {
    expect(formatWhole(2350)).toBe("2\u00a0350");
    expect(formatWhole(-412.6)).toBe("413");
  });
});
