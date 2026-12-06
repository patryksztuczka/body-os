import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { AnalysisScreen } from "./analysis-screen.tsx";

describe("AnalysisScreen", () => {
  it("starts on patterns and switches to the experiment", () => {
    render(<AnalysisScreen />);

    expect(screen.getByTestId("analysis-patterns")).toBeTruthy();
    expect(screen.queryByTestId("analysis-experiment")).toBeNull();

    fireEvent.click(screen.getByTestId("analysis-view-experiment"));

    expect(screen.getByTestId("analysis-experiment")).toBeTruthy();
    expect(screen.queryByTestId("analysis-patterns")).toBeNull();
  });
});
