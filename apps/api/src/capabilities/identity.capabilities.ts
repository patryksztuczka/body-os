import { implement } from "@body-os/capability";
import { CurrentUser } from "@body-os/domain/identity/current-user";
import { GetCurrentUser } from "@body-os/domain/identity/identity.contracts";
import { Effect } from "effect";

export const IdentityCapabilities = [
  implement(GetCurrentUser, () => CurrentUser.use(Effect.succeed)),
] as const;
