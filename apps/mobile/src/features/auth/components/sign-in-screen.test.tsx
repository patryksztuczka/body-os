import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderOnPhone } from "../../../test/render.tsx";
import { SignInForm } from "./sign-in-screen.tsx";

type Credentials = { readonly email: string; readonly password: string };

type SignInResult = {
  readonly error: {
    readonly code?: string;
    readonly message?: string;
    readonly statusText: string;
  } | null;
};

const answering = (result: SignInResult) =>
  vi.fn<(credentials: Credentials) => Promise<SignInResult>>(async () => result);

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

const submit = async () => {
  await act(async () => {
    fireEvent.click(screen.getByTestId("sign-in-submit"));
  });
};

describe("SignInForm", () => {
  it("greets on the haze and keeps the failure line empty", () => {
    renderOnPhone(<SignInForm expired={false} signIn={answering({ error: null })} />);

    expect(screen.getByRole("heading", { name: "Witaj z powrotem" })).toBeTruthy();
    expect(screen.getByText("Zaloguj się, żeby zobaczyć swój dzień.")).toBeTruthy();
    expect(screen.getByTestId("sign-in-screen").closest('[data-testid="haze-dawn"]')).toBeTruthy();
    expect(screen.queryByTestId("sign-in-failure")).toBeNull();
  });

  it("signs in with the trimmed e-mail", async () => {
    const signIn = answering({ error: null });

    renderOnPhone(<SignInForm expired={false} signIn={signIn} />);
    type("sign-in-email", "  demo@example.com ");
    type("sign-in-password", "demo12345");
    await submit();

    expect(signIn).toHaveBeenCalledWith({ email: "demo@example.com", password: "demo12345" });
  });

  it("says the e-mail or password is wrong when the credentials do not match", async () => {
    const signIn = answering({
      error: { code: "INVALID_EMAIL_OR_PASSWORD", statusText: "Unauthorized" },
    });

    renderOnPhone(<SignInForm expired={false} signIn={signIn} />);
    type("sign-in-password", "wrong");
    await submit();

    expect(screen.getByTestId("sign-in-failure").textContent).toBe(
      "E-mail albo hasło się nie zgadzają.",
    );
  });

  it("names the reason of any other failure and clears it on the next edit", async () => {
    const signIn = answering({ error: { message: "Too many requests", statusText: "" } });

    renderOnPhone(<SignInForm expired={false} signIn={signIn} />);
    await submit();

    expect(screen.getByTestId("sign-in-failure").textContent).toBe(
      "Nie udało się: Too many requests",
    );

    type("sign-in-email", "demo@example.com");

    expect(screen.queryByTestId("sign-in-failure")).toBeNull();
  });

  it("shows it is signing in and refuses a second submit meanwhile", async () => {
    const signIn = vi.fn<(credentials: Credentials) => Promise<SignInResult>>(
      () => new Promise<SignInResult>(() => undefined),
    );

    renderOnPhone(<SignInForm expired={false} signIn={signIn} />);
    await submit();

    const button = screen.getByTestId("sign-in-submit");

    expect(button.textContent).toBe("Logowanie…");
    expect(button.getAttribute("aria-disabled")).toBe("true");

    await submit();

    expect(signIn).toHaveBeenCalledOnce();
  });

  it("shows and hides the password", () => {
    renderOnPhone(<SignInForm expired={false} signIn={answering({ error: null })} />);

    const password = screen.getByTestId("sign-in-password");

    expect(password.getAttribute("type")).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Pokaż hasło" }));

    expect(password.getAttribute("type")).not.toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Ukryj hasło" }));

    expect(password.getAttribute("type")).toBe("password");
  });

  it("says the session expired in place of the description", () => {
    renderOnPhone(<SignInForm expired signIn={answering({ error: null })} />);

    expect(screen.getByText("Sesja wygasła. Zaloguj się ponownie.")).toBeTruthy();
    expect(screen.queryByText("Zaloguj się, żeby zobaczyć swój dzień.")).toBeNull();
  });
});
