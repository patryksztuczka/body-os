import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { BodyScreen } from "./body-screen.tsx";

describe("BodyScreen", () => {
  it("starts on weigh-ins and switches to lab panels", () => {
    render(<BodyScreen />);

    expect(screen.getByTestId("body-weigh-ins")).toBeTruthy();

    fireEvent.click(screen.getByTestId("body-view-lab-panels"));

    expect(screen.getByTestId("body-lab-panels")).toBeTruthy();
    expect(screen.queryByTestId("body-weigh-ins")).toBeNull();
  });
});
