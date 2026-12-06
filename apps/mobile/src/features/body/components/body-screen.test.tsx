import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { BodyScreen } from "./body-screen.tsx";

describe("BodyScreen", () => {
  it("starts on weight and girths and switches to blood results", () => {
    render(<BodyScreen />);

    expect(screen.getByTestId("body-measurements")).toBeTruthy();

    fireEvent.click(screen.getByTestId("body-view-labs"));

    expect(screen.getByTestId("body-labs")).toBeTruthy();
    expect(screen.queryByTestId("body-measurements")).toBeNull();
  });
});
