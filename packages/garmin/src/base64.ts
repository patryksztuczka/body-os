const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const BASE64_LOOKUP = new Uint8Array(128).fill(255);

for (let index = 0; index < BASE64_ALPHABET.length; index += 1) {
  BASE64_LOOKUP[BASE64_ALPHABET.charCodeAt(index)] = index;
}

export const bytesToBase64 = (bytes: Uint8Array): string => {
  let output = "";

  for (let index = 0; index < bytes.length; index += 3) {
    const b0 = bytes[index] ?? 0;
    const hasB1 = index + 1 < bytes.length;
    const hasB2 = index + 2 < bytes.length;
    const b1 = hasB1 ? (bytes[index + 1] ?? 0) : 0;
    const b2 = hasB2 ? (bytes[index + 2] ?? 0) : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;

    output += BASE64_ALPHABET[(triple >> 18) & 63];
    output += BASE64_ALPHABET[(triple >> 12) & 63];
    output += hasB1 ? BASE64_ALPHABET[(triple >> 6) & 63] : "=";
    output += hasB2 ? BASE64_ALPHABET[triple & 63] : "=";
  }

  return output;
};

export const base64ToBytes = (encoded: string): Uint8Array | null => {
  const cleaned = encoded.replace(/\s+/g, "");

  if (cleaned.length === 0 || cleaned.length % 4 !== 0) return null;

  const padding = cleaned.endsWith("==") ? 2 : cleaned.endsWith("=") ? 1 : 0;
  const outputLength = (cleaned.length / 4) * 3 - padding;
  const output = new Uint8Array(outputLength);

  let outIndex = 0;

  for (let index = 0; index < cleaned.length; index += 4) {
    const c0 = cleaned.charCodeAt(index);
    const c1 = cleaned.charCodeAt(index + 1);
    const c2 = cleaned.charCodeAt(index + 2);
    const c3 = cleaned.charCodeAt(index + 3);

    const v0 = c0 < 128 ? (BASE64_LOOKUP[c0] ?? 255) : 255;
    const v1 = c1 < 128 ? (BASE64_LOOKUP[c1] ?? 255) : 255;
    const v2 = c2 === 61 ? 0 : c2 < 128 ? (BASE64_LOOKUP[c2] ?? 255) : 255;
    const v3 = c3 === 61 ? 0 : c3 < 128 ? (BASE64_LOOKUP[c3] ?? 255) : 255;

    if (v0 === 255 || v1 === 255 || v2 === 255 || v3 === 255) return null;

    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;

    if (outIndex < outputLength) output[outIndex++] = (triple >> 16) & 255;

    if (outIndex < outputLength) output[outIndex++] = (triple >> 8) & 255;

    if (outIndex < outputLength) output[outIndex++] = triple & 255;
  }

  return output;
};

export const bytesToHex = (bytes: Uint8Array): string => {
  let output = "";

  for (const byte of bytes) {
    output += byte.toString(16).padStart(2, "0");
  }

  return output;
};
