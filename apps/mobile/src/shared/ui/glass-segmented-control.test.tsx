import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { GlassSegmentedControl } from "./glass-segmented-control.tsx";

const segments = [
  { key: "patterns", label: "Wzorce" },
  { key: "experiment", label: "Eksperyment" },
] as const;

describe("GlassSegmentedControl", () => {
  it("marks the selected segment", () => {
    render(
      <GlassSegmentedControl
        segments={segments}
        selected="experiment"
        onSelect={() => undefined}
        testID="analysis-view"
      />,
    );

    expect(screen.getByRole("tab", { selected: true }).textContent).toBe("Eksperyment");
    expect(screen.getByRole("tab", { selected: false }).textContent).toBe("Wzorce");
  });

  it("reports the segment a person taps", () => {
    const onSelect = vi.fn<(key: "patterns" | "experiment") => void>();

    render(
      <GlassSegmentedControl
        segments={segments}
        selected="patterns"
        onSelect={onSelect}
        testID="analysis-view"
      />,
    );
    fireEvent.click(screen.getByTestId("analysis-view-experiment"));

    expect(onSelect.mock.calls).toStrictEqual([["experiment"]]);
  });
});
