import { useState } from "react";

import { authClient } from "../api/auth-client.ts";
import { clearSessionExpired, useSessionExpired } from "../api/session.ts";
import { signInFailure } from "../sign-in-failure.ts";
import type { SignInFailure } from "../sign-in-failure.ts";
import type { Credentials } from "./sign-in-form.tsx";
import { SignInView } from "./sign-in-view.tsx";

export const SignInScreen = () => {
  const expired = useSessionExpired();
  const [failure, setFailure] = useState<SignInFailure | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

  const submit = async ({ email, password }: Credentials) => {
    setSubmitting(true);
    setFailure(undefined);

    const { error } = await authClient.signIn.email({ email: email.trim(), password });

    setSubmitting(false);

    if (error === null) {
      clearSessionExpired();
    } else {
      setFailure(signInFailure(error));
    }
  };

  return (
    <SignInView
      expired={expired}
      failure={failure}
      submitting={submitting}
      onSubmit={(credentials) => void submit(credentials)}
    />
  );
};
