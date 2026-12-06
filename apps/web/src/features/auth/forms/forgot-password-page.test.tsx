import { screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { fakeAuthGateway, renderAuthPage } from "../testing/render-auth-page.tsx";
import { ForgotPasswordPage } from "./forgot-password-page.tsx";

describe("ForgotPasswordPage", () => {
  it("answers the same way whether or not the account exists", async () => {
    const gateway = fakeAuthGateway({
      requestPasswordReset: () =>
        Promise.resolve({ ok: false, status: 404, code: "USER_NOT_FOUND", message: "No user" }),
    });

    renderAuthPage(<ForgotPasswordPage />, { path: "/forgot-password", gateway });

    await userEvent.type(screen.getByLabelText("E-mail"), "nobody@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Wyślij link" }));

    expect(
      await screen.findByText(
        "Jeśli istnieje konto dla nobody@example.com, link do zresetowania hasła jest już w drodze.",
      ),
    ).toBeInTheDocument();
  });
});
