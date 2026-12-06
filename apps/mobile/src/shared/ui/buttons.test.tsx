import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { PrimaryButton, QuietButton } from "./buttons.tsx";

describe.each([
  ["PrimaryButton", PrimaryButton],
  ["QuietButton", QuietButton],
])("%s", (_, Button) => {
  it("runs its action when tapped", () => {
    const onPress = vi.fn<() => void>();

    render(<Button label="Zapisz" onPress={onPress} testID="save" />);
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));

    expect(onPress).toHaveBeenCalledOnce();
  });

  it("does nothing while disabled and says so to a screen reader", () => {
    const onPress = vi.fn<() => void>();

    render(<Button label="Zapisz" onPress={onPress} testID="save" disabled />);
    fireEvent.click(screen.getByTestId("save"));

    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByTestId("save").getAttribute("aria-disabled")).toBe("true");
  });
});
