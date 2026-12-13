import { describe, expect, it } from "vite-plus/test";

import { palette } from "./palette.ts";

import globalCss from "../../../global.css?raw";

const tokenValue = (name: string) =>
  new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "m").exec(globalCss)?.[1];

const gestaltTokens = {
  "ink-primary": "#1b2236",
  "ink-secondary": "#687190",
  "ink-tertiary": "#8a91ab",
  "ink-on-haze": "#ffffff",
  "surface-card": "#fdfdff",
  "surface-quiet": "#edeff8",
  "surface-divider": "rgba(27, 34, 54, 0.085)",
  "surface-glass": "rgba(255, 255, 255, 0.22)",
  "surface-glass-border": "rgba(255, 255, 255, 0.36)",
  "surface-glass-ink": "rgba(22, 28, 46, 0.78)",
  "surface-skeleton": "#edeff8",
  "surface-skeleton-on-haze": "rgba(255, 255, 255, 0.22)",
  "tint-primary": "#4355c7",
  "tint-soft": "rgba(67, 85, 199, 0.11)",
  "status-ok": "#1e7a56",
  "status-ok-bg": "#e7f5ee",
  "status-watch": "#b46218",
  "status-watch-bg": "#fdf1e4",
  "status-alert": "#c03a4b",
  "status-alert-bg": "#fdecef",
  "activity-run": "#4355c7",
  "activity-walk": "#1e7a56",
  "activity-ride": "#7d56c2",
  "activity-swim": "#2f86a6",
  "activity-other": "#687190",
};

describe("Gestalt colour tokens", () => {
  it.each(Object.entries(gestaltTokens))("global.css defines --%s as %s", (name, value) => {
    expect(tokenValue(name)).toBe(value);
    expect(tokenValue(`color-${name}`)).toBe(`var(--${name})`);
  });

  it("gives SVG drawings the same colours as the CSS tokens", () => {
    expect(palette).toStrictEqual({
      inkPrimary: tokenValue("ink-primary"),
      inkSecondary: tokenValue("ink-secondary"),
      inkTertiary: tokenValue("ink-tertiary"),
      inkOnHaze: tokenValue("ink-on-haze"),
      surfaceCard: tokenValue("surface-card"),
      surfaceQuiet: tokenValue("surface-quiet"),
      surfaceDivider: tokenValue("surface-divider"),
      tintPrimary: tokenValue("tint-primary"),
      tintSoft: tokenValue("tint-soft"),
      statusOk: tokenValue("status-ok"),
      statusOkBg: tokenValue("status-ok-bg"),
      statusWatch: tokenValue("status-watch"),
      statusAlert: tokenValue("status-alert"),
      activityRun: tokenValue("activity-run"),
      activityWalk: tokenValue("activity-walk"),
      activityRide: tokenValue("activity-ride"),
      activitySwim: tokenValue("activity-swim"),
      activityOther: tokenValue("activity-other"),
    });
  });
});
