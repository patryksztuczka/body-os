import { MailDeliveryError, Mailer } from "@body-os/core/mail";
import type { MailMessage } from "@body-os/core/mail";
import { Config, Context, Duration, Effect, Layer, Predicate } from "effect";

interface CloudflareEmailAddress {
  readonly email: string;
  readonly name: string;
}

export interface CloudflareEmailMessage {
  readonly from: string | CloudflareEmailAddress;
  readonly to: string | CloudflareEmailAddress;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export interface CloudflareEmailBindingApi {
  readonly send: (message: CloudflareEmailMessage) => Promise<{ readonly messageId: string }>;
}

export class CloudflareEmailBinding extends Context.Service<
  CloudflareEmailBinding,
  CloudflareEmailBindingApi
>()("body-os/mail/CloudflareEmailBinding") {}

interface CloudflareEmailOptions {
  readonly binding: CloudflareEmailBindingApi;
  readonly fromEmail: string;
  readonly fromName: string;
  readonly timeout?: Duration.Input | undefined;
}

const DEFAULT_TIMEOUT = Duration.seconds(10);

const address = (email: string, name: string): string | CloudflareEmailAddress =>
  name === "" ? email : { email, name };

const cloudflareEmailMessage = (
  options: Pick<CloudflareEmailOptions, "fromEmail" | "fromName">,
  message: MailMessage,
): CloudflareEmailMessage => ({
  from: address(options.fromEmail, options.fromName),
  to: address(message.to.email, message.to.name),
  subject: message.subject,
  html: message.html,
  text: message.text,
});

const messageOf = (cause: unknown): string =>
  Predicate.isError(cause) ? cause.message : String(cause);

const layer = (options: CloudflareEmailOptions) =>
  Layer.succeed(Mailer, {
    send: Effect.fn("CloudflareEmail.send")(function* (message: MailMessage) {
      const recipient = message.to.email;

      yield* Effect.tryPromise({
        try: () => options.binding.send(cloudflareEmailMessage(options, message)),
        catch: (cause) => new MailDeliveryError({ recipient, reason: messageOf(cause) }),
      }).pipe(
        Effect.timeoutOrElse({
          duration: options.timeout ?? DEFAULT_TIMEOUT,
          orElse: () =>
            Effect.fail(
              new MailDeliveryError({
                recipient,
                reason: "Cloudflare Email Service did not answer in time",
              }),
            ),
        }),
      );
    }),
  });

const layerConfig = Layer.unwrap(
  Effect.gen(function* () {
    const binding = yield* CloudflareEmailBinding;

    const fromEmail = yield* Config.String("MAIL_FROM_EMAIL");

    const fromName = yield* Config.String("MAIL_FROM_NAME").pipe(Config.withDefault("body-os"));

    return layer({ binding, fromEmail, fromName });
  }),
);

export const CloudflareEmailMailer = { layer, layerConfig };
