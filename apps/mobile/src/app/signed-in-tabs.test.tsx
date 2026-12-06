import { createStaticNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";

import { clientsWith, noCheckIns, noDiagnostics, nothingLogged } from "../test/clients.ts";
import { cockpitFor } from "../test/diagnostics.ts";
import { renderSignedIn } from "../test/render.tsx";
import { SignedInTabs } from "./signed-in-tabs.tsx";

const Tabs = createStaticNavigation(SignedInTabs);

const hazeAround = (testID: string) =>
  screen.getByTestId(testID).closest('[data-testid^="haze-"]')?.getAttribute("data-testid");

const tabIDs = ["tab-today", "tab-analysis", "tab-food", "tab-body", "tab-training"];

const selectedTabs = () =>
  tabIDs.filter((testID) => screen.getByTestId(testID).getAttribute("aria-selected") === "true");

const openTab = async (testID: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testID));
  });
};

describe("SignedInTabs", () => {
  it("opens on Dziś over the dawn haze", async () => {
    renderSignedIn(<Tabs />, nothingLogged);

    expect(await screen.findByTestId("today-screen")).toBeTruthy();
    expect(hazeAround("today-screen")).toBe("haze-dawn");
    expect(selectedTabs()).toStrictEqual(["tab-today"]);
  });

  it("shifts the dawn toward mist when recovery dropped", async () => {
    renderSignedIn(
      <Tabs />,
      clientsWith(noCheckIns, {
        ...noDiagnostics,
        getDailyCockpit: (day) => {
          const quiet = cockpitFor(day);

          return Effect.succeed(
            cockpitFor(day, {
              overallSeverity: "alert",
              dayStrip: quiet.dayStrip.map((status) => ({ ...status, hasTelemetry: true })),
            }),
          );
        },
      }),
    );

    expect(await screen.findByTestId("haze-shift-mist")).toBeTruthy();
    expect(hazeAround("today-screen")).toBe("haze-dawn");
  });

  it("keeps the plain dawn while there is nothing to worry about", async () => {
    renderSignedIn(<Tabs />, nothingLogged);

    await screen.findByTestId("today-hero-headline");

    expect(screen.queryByTestId("haze-shift-mist")).toBeNull();
  });

  it.each([
    ["tab-analysis", "analysis-screen", "haze-mist"],
    ["tab-food", "food-screen", "haze-glow"],
    ["tab-body", "body-screen", "haze-mist"],
    ["tab-training", "training-screen", "haze-dusk"],
  ])("switches to %s, shows %s over %s", async (tab, screenID, haze) => {
    renderSignedIn(<Tabs />, nothingLogged);
    await screen.findByTestId("today-screen");

    await openTab(tab);

    expect(await screen.findByTestId(screenID)).toBeTruthy();
    expect(hazeAround(screenID)).toBe(haze);
    expect(selectedTabs()).toStrictEqual([tab]);
  });

  it("goes back to Dziś with the day a person picked", async () => {
    renderSignedIn(<Tabs />, nothingLogged);
    await screen.findByTestId("today-screen");

    const [firstDay] = screen.getAllByRole("button", { name: /kompletność danych/ });
    await act(async () => {
      fireEvent.click(firstDay!);
    });
    const picked = screen.getByTestId("today-hero-date").textContent;

    await openTab("tab-analysis");
    await openTab("tab-today");

    expect(selectedTabs()).toStrictEqual(["tab-today"]);
    expect(screen.getByTestId("today-hero-date").textContent).toBe(picked);
    expect(firstDay?.getAttribute("aria-selected")).toBe("true");
  });

  it("offers the account on every tab", async () => {
    renderSignedIn(<Tabs />, nothingLogged);
    await screen.findByTestId("today-screen");

    expect(screen.getByRole("button", { name: "Otwórz konto" })).toBeTruthy();
  });
});
