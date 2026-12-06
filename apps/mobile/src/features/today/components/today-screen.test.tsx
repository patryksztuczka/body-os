import { fireEvent, screen } from "@testing-library/react";
import { DateTime } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { nothingLogged } from "../../../test/clients.ts";
import { renderSignedIn } from "../../../test/render.tsx";
import { TodayScreen } from "./today-screen.tsx";

const localDay = (daysAgo: number) =>
  DateTime.makeZonedUnsafe(DateTime.nowUnsafe(), { timeZone: DateTime.zoneMakeLocal() }).pipe(
    DateTime.subtract({ days: daysAgo }),
  );

const longLabel = (day: DateTime.Zoned) =>
  DateTime.format(day, { locale: "pl-PL", weekday: "long", day: "numeric", month: "long" });

describe("TodayScreen", () => {
  it("opens on today and shows the last seven days", () => {
    renderSignedIn(<TodayScreen />, nothingLogged);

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
    renderSignedIn(<TodayScreen />, nothingLogged);

    const weekAgo = localDay(6);

    fireEvent.click(screen.getByTestId(`today-day-${DateTime.formatIsoDate(weekAgo)}`));

    expect(screen.getByTestId("today-hero-date").textContent).toBe(longLabel(weekAgo));
  });

  it("asks for the check-in of the Day picked in the strip", async () => {
    renderSignedIn(<TodayScreen />, nothingLogged);

    fireEvent.click(screen.getByTestId(`today-day-${DateTime.formatIsoDate(localDay(2))}`));
    fireEvent.click(await screen.findByRole("button", { name: "Zacznij" }));

    expect(screen.getByTestId("check-in-day").textContent).toBe(longLabel(localDay(2)));
  });

  it("shows dashes, not made-up numbers, before the watch has sent data", () => {
    renderSignedIn(<TodayScreen />, nothingLogged);

    expect(screen.getByText("Czekam na dane z zegarka")).toBeTruthy();
    expect(screen.getAllByText("—")).toHaveLength(4);
  });
});
