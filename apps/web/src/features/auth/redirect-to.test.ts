import { describe, expect, it } from "vite-plus/test";

import { safeRedirectTo, signInPath } from "./redirect-to.ts";

describe("safeRedirectTo", () => {
  it("keeps a same-origin path with its query and hash", () => {
    expect(safeRedirectTo("/mcp?filter=open#top")).toBe("/mcp?filter=open#top");
  });

  it("falls back to the MCP page when there is no target", () => {
    expect(safeRedirectTo(null)).toBe("/mcp");
    expect(safeRedirectTo(undefined)).toBe("/mcp");
    expect(safeRedirectTo("")).toBe("/mcp");
  });

  it("refuses targets that leave the app", () => {
    for (const target of [
      "https://evil.example/steal",
      "//evil.example/steal",
      "/\\evil.example",
      "javascript:alert(1)",
      "mcp",
    ]) {
      expect(safeRedirectTo(target)).toBe("/mcp");
    }
  });
});

describe("signInPath", () => {
  it("carries the page the user wanted", () => {
    expect(signInPath("/mcp?x=1")).toBe("/sign-in?redirectTo=%2Fmcp%3Fx%3D1");
  });

  it("marks an expired session", () => {
    expect(signInPath("/mcp", true)).toBe("/sign-in?redirectTo=%2Fmcp&expired=1");
  });
});
