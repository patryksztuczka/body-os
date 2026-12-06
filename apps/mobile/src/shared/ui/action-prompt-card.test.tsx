import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { ActionPromptCard } from "./action-prompt-card.tsx";

describe("ActionPromptCard", () => {
  it("asks its question and runs the action when a person taps the button", () => {
    const onAction = vi.fn<() => void>();

    render(
      <ActionPromptCard
        title="Poranny check-in"
        body="Jak się dziś czujesz?"
        actionLabel="Zacznij"
        onAction={onAction}
        testID="check-in"
      />,
    );

    expect(screen.getByText("Poranny check-in")).toBeTruthy();
    expect(screen.getByText("Jak się dziś czujesz?")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Zacznij" }));

    expect(onAction).toHaveBeenCalledOnce();
    expect(screen.getByTestId("check-in-action").textContent).toBe("Zacznij");
  });
});
