import { escapeHtml, layout } from "./layout.ts";
import type { AccountMailData, RenderedMail } from "./layout.ts";

export const confirmEmail = (data: AccountMailData): RenderedMail => {
  const finePrint =
    "Link działa przez 24 godziny. Jeśli to nie Ty zakładasz konto, zignoruj tę wiadomość i nic się nie stanie.";

  return {
    subject: "Potwierdź swój e-mail",
    html: layout({
      preheader: "Jedno kliknięcie i Twoje konto body-os jest gotowe.",
      headline: "Potwierdź swój e-mail",
      bodyHtml: `Cześć ${escapeHtml(data.name)}, dzięki za założenie konta. Potwierdź adres <strong style="color:#141414;">${escapeHtml(data.email)}</strong>, żebyśmy wiedzieli, że konto należy do Ciebie.`,
      action: "Potwierdź e-mail",
      url: data.url,
      finePrint,
    }),
    text: [
      `Cześć ${data.name}, dzięki za założenie konta.`,
      `Potwierdź adres ${data.email}, żebyśmy wiedzieli, że konto należy do Ciebie:`,
      "",
      data.url,
      "",
      finePrint,
    ].join("\n"),
  };
};
