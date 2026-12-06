import { Mailer } from "@body-os/core/mail";
import type { MailMessage } from "@body-os/core/mail";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

import { CloudflareEmailMailer } from "./cloudflare-email.ts";
import type { CloudflareEmailBindingApi, CloudflareEmailMessage } from "./cloudflare-email.ts";

const sender = { fromEmail: "noreply@body-os.test", fromName: "body-os" };

const confirmation: MailMessage = {
  to: { email: "ana@example.com", name: "Ana" },
  subject: "Potwierdź swój e-mail",
  html: '<a href="https://app.example.com/verify?token=abc&amp;next=%2F">Potwierdź</a>',
  text: "Potwierdź: https://app.example.com/verify?token=abc&next=%2F",
};

const recordingBinding = () => {
  const sent: CloudflareEmailMessage[] = [];

  const binding: CloudflareEmailBindingApi = {
    send: (message) => {
      sent.push(message);

      return Promise.resolve({ messageId: `<${String(sent.length)}@body-os.test>` });
    },
  };

  return { binding, sent };
};

const send = (binding: CloudflareEmailBindingApi, message: MailMessage) =>
  Effect.gen(function* () {
    const mailer = yield* Mailer;

    yield* mailer.send(message);
  }).pipe(Effect.provide(CloudflareEmailMailer.layer({ binding, ...sender })));

describe("Mailer on Cloudflare Email Service", () => {
  it.effect("hands the binding the sender, recipient, subject and both parts", () =>
    Effect.gen(function* () {
      const { binding, sent } = recordingBinding();

      yield* send(binding, confirmation);

      assert.deepStrictEqual(sent, [
        {
          from: { email: "noreply@body-os.test", name: "body-os" },
          to: { email: "ana@example.com", name: "Ana" },
          subject: "Potwierdź swój e-mail",
          html: confirmation.html,
          text: confirmation.text,
        },
      ]);
    }),
  );

  it.effect("sends to the bare address when the recipient has no name", () =>
    Effect.gen(function* () {
      const { binding, sent } = recordingBinding();

      yield* send(binding, { ...confirmation, to: { email: "ana@example.com", name: "" } });

      assert.strictEqual(sent[0]?.to, "ana@example.com");
    }),
  );

  it.effect("sends from the bare address when the sender has no name", () =>
    Effect.gen(function* () {
      const { binding, sent } = recordingBinding();

      yield* Effect.gen(function* () {
        const mailer = yield* Mailer;

        yield* mailer.send(confirmation);
      }).pipe(
        Effect.provide(
          CloudflareEmailMailer.layer({ binding, fromEmail: "noreply@body-os.test", fromName: "" }),
        ),
      );

      assert.strictEqual(sent[0]?.from, "noreply@body-os.test");
    }),
  );

  it.effect("hands the binding a message that survives structured cloning", () =>
    Effect.gen(function* () {
      const { binding, sent } = recordingBinding();

      yield* send(binding, confirmation);

      assert.deepStrictEqual(structuredClone(sent[0]), sent[0]);
    }),
  );

  it.effect("reports a typed error with the binding's reason when the service refuses", () =>
    Effect.gen(function* () {
      const binding: CloudflareEmailBindingApi = {
        send: () => Promise.reject(new Error("destination address is not verified")),
      };

      const error = yield* send(binding, confirmation).pipe(Effect.flip);

      assert.strictEqual(error._tag, "MailDeliveryError");
      assert.strictEqual(error.recipient, "ana@example.com");
      assert.strictEqual(error.reason, "destination address is not verified");
    }),
  );

  it.effect("reports a typed error when the binding throws before it sends", () =>
    Effect.gen(function* () {
      const binding: CloudflareEmailBindingApi = {
        send: () => {
          throw new TypeError("send_email binding is not configured");
        },
      };

      const error = yield* send(binding, confirmation).pipe(Effect.flip);

      assert.strictEqual(error._tag, "MailDeliveryError");
      assert.strictEqual(error.reason, "send_email binding is not configured");
    }),
  );

  it.effect("reports a typed error when the service does not answer in time", () =>
    Effect.gen(function* () {
      const binding: CloudflareEmailBindingApi = {
        send: () => Promise.withResolvers<{ readonly messageId: string }>().promise,
      };

      const fiber = yield* send(binding, confirmation).pipe(Effect.flip, Effect.forkChild);

      yield* TestClock.adjust("10 seconds");

      const error = yield* Fiber.join(fiber);

      assert.strictEqual(error._tag, "MailDeliveryError");
      assert.strictEqual(error.recipient, "ana@example.com");
      assert.strictEqual(error.reason, "Cloudflare Email Service did not answer in time");
    }),
  );
});
