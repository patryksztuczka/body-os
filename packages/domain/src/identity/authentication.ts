import { HttpApiMiddleware } from "effect/http-api";

import { AuthenticationUnavailableError, UnauthorizedError } from "./authentication.errors.ts";
import type { CurrentUser } from "./current-user.ts";

export class HttpAuthentication extends HttpApiMiddleware.Service<
  HttpAuthentication,
  { provides: CurrentUser }
>()("body-os/domain/identity/HttpAuthentication", {
  error: [UnauthorizedError, AuthenticationUnavailableError],
}) {}
