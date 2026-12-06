import { fireEvent, render, screen } from "@testing-library/react";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { TodayScreen } from "./today-screen.tsx";

const localDay = (daysAgo: number) =>
  DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() }).pipe(
    DateTime.subtract({ days: daysAgo }),
  );

const longLabel = (day: DateTime.Zoned) =>
  DateTime.format(day, { locale: "pl-PL", weekday: "long", day: "numeric", month: "long" });

describe("TodayScreen", () => {
  it("opens on today and shows the last seven days", () => {
    render(<TodayScreen />);

    const today = localDay(0);

    expect(screen.getAllByRole("button", { name: /kompletność danych 0%$/ })).toHaveLength(7);
    expect(
      screen
        .getByTestId(`today-day-${DateTime.formatIsoDate(today)}`)
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByTestId("today-hero-date").textContent).toBe(longLabel(today));
  });

  it("shows the day a person picks in the strip", () => {
    render(<TodayScreen />);

    const weekAgo = localDay(6);

    fireEvent.click(screen.getByTestId(`today-day-${DateTime.formatIsoDate(weekAgo)}`));

    expect(screen.getByTestId("today-hero-date").textContent).toBe(longLabel(weekAgo));
  });

  it("shows dashes, not made-up numbers, before the watch has sent data", () => {
    render(<TodayScreen />);

    expect(screen.getByText("Czekam na dane z zegarka")).toBeTruthy();
    expect(screen.getAllByText("—")).toHaveLength(4);
  });
});
