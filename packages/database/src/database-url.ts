import { Context, Layer } from "effect";
import type { Redacted } from "effect";

export class DatabaseUrl extends Context.Service<
  DatabaseUrl,
  { readonly url: Redacted.Redacted<string> }
>()("body-os/database/DatabaseUrl") {
  static readonly layer = (url: Redacted.Redacted<string>) => Layer.succeed(this, { url });
}
