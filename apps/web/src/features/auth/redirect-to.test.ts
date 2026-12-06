import { describe, expect, it } from "vite-plus/test";

import { safeRedirectTo, signInPath } from "./redirect-to.ts";

describe("safeRedirectTo", () => {
  it("keeps a same-origin path with its query and hash", () => {
    expect(safeRedirectTo("/oauth/consent?client_id=a#top")).toBe("/oauth/consent?client_id=a#top");
  });

  it("falls back to the start page when there is no target", () => {
    expect(safeRedirectTo(null)).toBe("/");
    expect(safeRedirectTo(undefined)).toBe("/");
    expect(safeRedirectTo("")).toBe("/");
  });

  it("refuses targets that leave the app", () => {
    for (const target of [
      "https://evil.example/steal",
      "//evil.example/steal",
      "/\\evil.example",
      "javascript:alert(1)",
      "oauth/consent",
    ]) {
      expect(safeRedirectTo(target)).toBe("/");
    }
  });
});

describe("signInPath", () => {
  it("carries the page the user wanted", () => {
    expect(signInPath("/oauth/consent?x=1")).toBe("/sign-in?redirectTo=%2Foauth%2Fconsent%3Fx%3D1");
  });

  it("marks an expired session", () => {
    expect(signInPath("/oauth/consent", true)).toBe(
      "/sign-in?redirectTo=%2Foauth%2Fconsent&expired=1",
    );
  });
});
