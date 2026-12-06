import { describe, expect, it } from "vite-plus/test";

import { greetingAt } from "./greeting.ts";

describe("greetingAt", () => {
  it.each([
    [6, "Dzień dobry"],
    [17, "Dzień dobry"],
    [18, "Dobry wieczór"],
    [23, "Dobry wieczór"],
  ])("greets at %i:00 with %s", (hour, greeting) => {
    expect(greetingAt(hour)).toBe(greeting);
  });
});
