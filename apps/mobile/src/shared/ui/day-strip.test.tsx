import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { DayStrip } from "./day-strip.tsx";
import type { StripDay } from "./day-strip.tsx";

const day = (key: string, dayOfMonth: number): StripDay => ({
  key,
  weekday: "pt.",
  dayOfMonth,
  label: `dzień ${dayOfMonth}`,
  completeness: 0.5,
});

const days = [day("2026-12-04", 4), day("2026-12-05", 5), day("2026-12-06", 6)];

describe("DayStrip", () => {
  it("shows each day and marks the selected one", () => {
    render(<DayStrip days={days} selected="2026-12-06" onSelect={() => undefined} testID="day" />);

    expect(
      screen.getAllByRole("button").map((button) => button.getAttribute("aria-label")),
    ).toStrictEqual(["dzień 4", "dzień 5", "dzień 6"]);
    expect(screen.getByTestId("day-2026-12-06").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("day-2026-12-04").getAttribute("aria-selected")).toBe("false");
  });

  it("reports the day a person taps", () => {
    const onSelect = vi.fn<(key: string) => void>();

    render(<DayStrip days={days} selected="2026-12-06" onSelect={onSelect} testID="day" />);
    fireEvent.click(screen.getByTestId("day-2026-12-05"));

    expect(onSelect.mock.calls).toStrictEqual([["2026-12-05"]]);
  });
});
