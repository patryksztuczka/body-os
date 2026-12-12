import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { AccountProfileView } from "./account-profile-card.tsx";

const signedIn = { name: "Patryk", email: "demo@example.com" };

describe("AccountProfileView", () => {
  it("shows who is signed in", () => {
    render(<AccountProfileView user={signedIn} onSignOut={() => undefined} />);

    expect(screen.getByTestId("account-name").textContent).toBe("Patryk");
    expect(screen.getByTestId("account-email").textContent).toBe("demo@example.com");
  });

  it("signs out from a full-width button", () => {
    const onSignOut = vi.fn<() => void>();

    render(<AccountProfileView user={signedIn} onSignOut={onSignOut} />);
    fireEvent.click(screen.getByRole("button", { name: "Wyloguj się" }));

    expect(onSignOut).toHaveBeenCalledOnce();
  });
});
