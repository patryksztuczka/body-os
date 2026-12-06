import { escapeHtml, layout } from "./layout.ts";
import type { AccountMailData, RenderedMail } from "./layout.ts";

export const resetPassword = (data: AccountMailData): RenderedMail => {
  const finePrint =
    "Link działa przez godzinę i tylko raz. Jeśli to nie Ty prosisz o reset, zignoruj tę wiadomość; Twoje hasło się nie zmieni.";

  return {
    subject: "Zresetuj hasło",
    html: layout({
      preheader: "Ustaw nowe hasło do swojego konta body-os.",
      headline: "Zresetuj hasło",
      bodyHtml: `Cześć ${escapeHtml(data.name)}, ktoś poprosił o zresetowanie hasła do konta <strong style="color:#141414;">${escapeHtml(data.email)}</strong>. Obecne hasło działa, dopóki nie ustawisz nowego.`,
      action: "Ustaw nowe hasło",
      url: data.url,
      finePrint,
    }),
    text: [
      `Cześć ${data.name}, ktoś poprosił o zresetowanie hasła do konta ${data.email}.`,
      "Obecne hasło działa, dopóki nie ustawisz nowego:",
      "",
      data.url,
      "",
      finePrint,
    ].join("\n"),
  };
};
