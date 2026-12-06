import { screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { fakeAuthGateway, renderAuthPage } from "../testing/render-auth-page.tsx";
import { ResetPasswordPage } from "./reset-password-page.tsx";

describe("ResetPasswordPage", () => {
  it("refuses two different passwords before calling the API", async () => {
    const tokens: Array<string> = [];

    const gateway = fakeAuthGateway({
      resetPassword: (_password, token) => {
        tokens.push(token);

        return Promise.resolve({ ok: true });
      },
    });

    renderAuthPage(<ResetPasswordPage />, { path: "/reset-password?token=abc", gateway });

    await userEvent.type(screen.getByLabelText("Hasło"), "correct-horse");
    await userEvent.type(screen.getByLabelText("Powtórz hasło"), "correct-horsf");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz nowe hasło" }));

    expect(await screen.findByText("Hasła się różnią.")).toBeInTheDocument();
    expect(tokens).toEqual([]);
  });

  it("saves a matching password with the token from the link", async () => {
    const tokens: Array<string> = [];

    const gateway = fakeAuthGateway({
      resetPassword: (_password, token) => {
        tokens.push(token);

        return Promise.resolve({ ok: true });
      },
    });

    renderAuthPage(<ResetPasswordPage />, { path: "/reset-password?token=abc", gateway });

    await userEvent.type(screen.getByLabelText("Hasło"), "correct-horse");
    await userEvent.type(screen.getByLabelText("Powtórz hasło"), "correct-horse");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz nowe hasło" }));

    expect(await screen.findByRole("heading", { name: "Hasło zmienione." })).toBeInTheDocument();
    expect(tokens).toEqual(["abc"]);
  });

  it("explains an expired link instead of showing the form", () => {
    renderAuthPage(<ResetPasswordPage />, { path: "/reset-password?error=INVALID_TOKEN" });

    expect(screen.getByRole("link", { name: "Poproś o nowy link" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });
});
