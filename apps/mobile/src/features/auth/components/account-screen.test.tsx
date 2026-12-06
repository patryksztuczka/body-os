import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { AccountSheet } from "./account-screen.tsx";

const signedIn = { name: "Patryk", email: "demo@example.com" };

describe("AccountSheet", () => {
  it("shows who is signed in", () => {
    render(<AccountSheet user={signedIn} onClose={() => undefined} onSignOut={() => undefined} />);

    expect(screen.getByRole("heading", { name: "Konto" })).toBeTruthy();
    expect(screen.getByTestId("account-name").textContent).toBe("Patryk");
    expect(screen.getByTestId("account-email").textContent).toBe("demo@example.com");
  });

  it("closes from the sheet header", () => {
    const onClose = vi.fn<() => void>();

    render(<AccountSheet user={signedIn} onClose={onClose} onSignOut={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Zamknij" }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("signs out from a full-width button", () => {
    const onSignOut = vi.fn<() => void>();

    render(<AccountSheet user={signedIn} onClose={() => undefined} onSignOut={onSignOut} />);
    fireEvent.click(screen.getByRole("button", { name: "Wyloguj się" }));

    expect(onSignOut).toHaveBeenCalledOnce();
  });
});
