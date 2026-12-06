import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderOnPhone } from "../../test/render.tsx";
import { FloatingIslandTabBar } from "./floating-island-tab-bar.tsx";
import type { IslandTab } from "./floating-island-tab-bar.tsx";

const tabs: ReadonlyArray<IslandTab<string>> = [
  { key: "Today", label: "Dziś", icon: "today", testID: "tab-today" },
  { key: "Analysis", label: "Analiza", icon: "analysis", testID: "tab-analysis" },
  { key: "Body", label: "Ciało", icon: "body", testID: "tab-body" },
  { key: "Training", label: "Trening", icon: "training", testID: "tab-training" },
];

describe("FloatingIslandTabBar", () => {
  it("names every tab for a screen reader and marks only the active one selected", () => {
    renderOnPhone(<FloatingIslandTabBar tabs={tabs} selected="Body" onSelect={() => undefined} />);

    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toStrictEqual([
      "Dziś",
      "Analiza",
      "Ciało",
      "Trening",
    ]);
    expect(screen.getByRole("tab", { selected: true })).toBe(screen.getByTestId("tab-body"));
  });

  it("writes out the label of the active tab only", () => {
    renderOnPhone(<FloatingIslandTabBar tabs={tabs} selected="Body" onSelect={() => undefined} />);

    expect(screen.getByTestId("tab-body").textContent).toBe("Ciało");
    expect(screen.getByTestId("tab-today").textContent).toBe("");
  });

  it("reports the tab a person taps and ignores a tap on the active one", () => {
    const onSelect = vi.fn<(key: string) => void>();

    renderOnPhone(<FloatingIslandTabBar tabs={tabs} selected="Today" onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId("tab-training"));
    fireEvent.click(screen.getByTestId("tab-today"));

    expect(onSelect.mock.calls).toStrictEqual([["Training"]]);
  });
});
