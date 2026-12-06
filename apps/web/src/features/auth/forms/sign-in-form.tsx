import { mcpClientProfileBeforeSignIn } from "@body-os/client-runtime/identity";
import { Button } from "@body-os/ui/components/button";
import { useAtomValue } from "@effect/atom-react";
import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { ArrowRightIcon } from "lucide-react";
import { useState } from "react";
import { useForm, useFormState } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router";

import { m } from "../../../paraglide/messages.js";
import { PRIMARY_ACTION } from "../../../shared/ui/action.ts";
import { useAuthGateway } from "../api/auth-gateway-context.tsx";
import { AuthLayout } from "../components/auth-layout.tsx";
import { AuthHeading, ClientInitial, Notice } from "../components/auth-page.tsx";
import { SocialButtons } from "../components/social-buttons.tsx";
import { isMcpRequestExpired, mcpClientRequest } from "../mcp-client-request.ts";
import { absoluteUrl, safeRedirectTo } from "../redirect-to.ts";
import { SignInForm } from "./auth-form.schema.ts";
import type { SignInFormValues, SignInInput } from "./auth-form.schema.ts";
import { FormField, PasswordField } from "./form-field.tsx";

type Failure =
  | { readonly kind: "mcpRequestExpired" }
  | { readonly kind: "other"; readonly reason: string };

const McpRequestChip = ({ signedQuery }: { readonly signedQuery: string }) => {
  const profile = useAtomValue(mcpClientProfileBeforeSignIn(signedQuery));

  const client = Option.match(AsyncResult.value(profile), {
    onNone: () => m.auth_mcp_client_fallback(),
    onSome: (found) => found.displayName,
  });

  return (
    <p className="flex h-8 items-center gap-2 self-start rounded-full border border-input bg-surface-quiet pr-3 pl-1 text-[13px] leading-4 font-medium text-ink-primary">
      <ClientInitial name={client} />
      {m.auth_mcp_request({ client })}
    </p>
  );
};

export const SignInPage = () => {
  const navigate = useNavigate();
  const gateway = useAuthGateway();
  const [searchParams] = useSearchParams();
  const redirectTo = safeRedirectTo(searchParams.get("redirectTo"));
  const request = mcpClientRequest(searchParams);
  const [failure, setFailure] = useState<Failure | undefined>(undefined);

  const form = useForm<SignInFormValues, unknown, SignInInput>({
    resolver: effectTsResolver(SignInForm),
    defaultValues: { email: "", password: "" },
  });

  const { errors, isSubmitting } = useFormState({ control: form.control });

  const onSubmit = form.handleSubmit(async (input) => {
    const result = await gateway.signInEmail(input.email, input.password, absoluteUrl(redirectTo));

    if (result.ok && request !== undefined && result.url !== undefined) {
      gateway.followRedirect(result.url);
    } else if (result.ok) {
      await navigate(redirectTo);
    } else if (request !== undefined && isMcpRequestExpired(result.code)) {
      setFailure({ kind: "mcpRequestExpired" });
    } else {
      setFailure({ kind: "other", reason: result.message });
    }
  });

  return (
    <AuthLayout>
      <AuthHeading title={m.auth_sign_in_title()} description={m.auth_sign_in_description()}>
        {request === undefined ? undefined : (
          <McpRequestChip signedQuery={searchParams.toString()} />
        )}
      </AuthHeading>
      {searchParams.get("expired") === "1" ? (
        <Notice>{m.auth_session_expired()}</Notice>
      ) : undefined}
      <SocialButtons redirectTo={redirectTo} />
      <form noValidate className="flex flex-col gap-4" onSubmit={onSubmit}>
        <FormField
          id="email"
          type="email"
          autoComplete="email"
          label={m.auth_email()}
          placeholder={m.auth_email_placeholder()}
          error={errors.email === undefined ? undefined : m.auth_email_invalid()}
          {...form.register("email")}
        />
        <PasswordField
          id="password"
          autoComplete="current-password"
          label={m.auth_password()}
          placeholder={m.auth_password_placeholder()}
          error={errors.password === undefined ? undefined : m.auth_password_invalid()}
          {...form.register("password")}
        />
        {failure?.kind === "mcpRequestExpired" ? (
          <Notice tone="error">{m.auth_mcp_request_expired()}</Notice>
        ) : undefined}
        {failure?.kind === "other" ? (
          <Notice tone="error">{m.auth_failed({ reason: failure.reason })}</Notice>
        ) : undefined}
        <Button type="submit" className={`${PRIMARY_ACTION} w-full`} disabled={isSubmitting}>
          {m.auth_sign_in_submit()}
          <ArrowRightIcon aria-hidden="true" className="size-[18px]" strokeWidth={2} />
        </Button>
      </form>
    </AuthLayout>
  );
};
