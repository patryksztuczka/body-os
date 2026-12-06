import { m } from "../../paraglide/messages.js";

const EVENING_FROM_HOUR = 18;

export const greetingAt = (hour: number) =>
  hour >= EVENING_FROM_HOUR ? m.today_greeting_evening() : m.today_greeting_day();
