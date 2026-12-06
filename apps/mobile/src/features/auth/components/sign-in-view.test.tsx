import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderOnPhone } from "../../../test/render.tsx";
import { signInFailure } from "../sign-in-failure.ts";
import type { SignInFailure } from "../sign-in-failure.ts";
import type { Credentials } from "./sign-in-form.tsx";
import { SignInView } from "./sign-in-view.tsx";

const renderSignIn = ({
  expired = false,
  failure,
  submitting = false,
  onSubmit = () => {},
}: {
  readonly expired?: boolean;
  readonly failure?: SignInFailure;
  readonly submitting?: boolean;
  readonly onSubmit?: (credentials: Credentials) => void;
} = {}) =>
  renderOnPhone(
    <SignInView expired={expired} failure={failure} submitting={submitting} onSubmit={onSubmit} />,
  );

const type = (testID: string, text: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value: text } });

describe("SignInView", () => {
  it("greets a returning user and sends what they typed", () => {
    const onSubmit = vi.fn<(credentials: Credentials) => void>();

    renderSignIn({ onSubmit });
    type("sign-in-email", "demo@example.com");
    type("sign-in-password", "demo12345");
    fireEvent.click(screen.getByTestId("sign-in-submit"));

    expect(screen.getByText("Witaj z powrotem")).toBeDefined();
    expect(screen.getByText("Zaloguj się, żeby zobaczyć swój dzień.")).toBeDefined();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      email: "demo@example.com",
      password: "demo12345",
    });
  });

  it("tells a user whose session expired to sign in again instead of the usual line", () => {
    renderSignIn({ expired: true });

    expect(screen.getByText("Sesja wygasła. Zaloguj się ponownie.")).toBeDefined();
    expect(screen.queryByText("Zaloguj się, żeby zobaczyć swój dzień.")).toBeNull();
  });

  it("says the email or password is wrong when the api refuses the credentials", () => {
    renderSignIn({
      failure: signInFailure({
        code: "INVALID_EMAIL_OR_PASSWORD",
        message: "Invalid email or password",
        statusText: "UNAUTHORIZED",
      }),
    });

    expect(screen.getByRole("alert").textContent).toBe("E-mail albo hasło się nie zgadzają.");
  });

  it("names the reason when signing in fails for another reason", () => {
    renderSignIn({ failure: signInFailure({ statusText: "Service Unavailable" }) });

    expect(screen.getByRole("alert").textContent).toBe("Nie udało się: Service Unavailable");
  });

  it("hides the password until the user asks to see it", () => {
    renderSignIn();
    const password = screen.getByTestId("sign-in-password");

    expect(password.getAttribute("type")).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Pokaż hasło" }));

    expect(password.getAttribute("type")).not.toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Ukryj hasło" }));

    expect(password.getAttribute("type")).toBe("password");
  });

  it("does not send twice while the first attempt is still running", () => {
    const onSubmit = vi.fn<(credentials: Credentials) => void>();

    renderSignIn({ submitting: true, onSubmit });
    fireEvent.click(screen.getByTestId("sign-in-submit"));
    fireEvent.keyDown(screen.getByTestId("sign-in-password"), { key: "Enter" });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId("sign-in-submit").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Loguję…")).toBeDefined();
  });

  it("signs in from the keyboard's go key on the password field", () => {
    const onSubmit = vi.fn<(credentials: Credentials) => void>();

    renderSignIn({ onSubmit });
    type("sign-in-email", "demo@example.com");
    type("sign-in-password", "demo12345");
    fireEvent.keyDown(screen.getByTestId("sign-in-password"), { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      email: "demo@example.com",
      password: "demo12345",
    });
  });
});
