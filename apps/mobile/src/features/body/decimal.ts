import { Option } from "effect";

const DECIMAL = /^\d+(?:[.,]\d+)?$/;

const MINUS = "−";

export const parseDecimal = (text: string): Option.Option<number> => {
  const trimmed = text.trim();

  return DECIMAL.test(trimmed) ? Option.some(Number(trimmed.replace(",", "."))) : Option.none();
};

export const formatDecimal = (value: number, fractionDigits: number): string => {
  const fixed = Math.abs(value).toFixed(fractionDigits).replace(".", ",");
  const rounded = Number(Math.abs(value).toFixed(fractionDigits));

  return value < 0 && rounded !== 0 ? `${MINUS}${fixed}` : fixed;
};

export const formatSignedDecimal = (value: number, fractionDigits: number): string => {
  const formatted = formatDecimal(value, fractionDigits);
  const rounded = Number(Math.abs(value).toFixed(fractionDigits));

  return value > 0 && rounded !== 0 ? `+${formatted}` : formatted;
};

export const decimalText = (value: number): string => String(value).replace(".", ",");
