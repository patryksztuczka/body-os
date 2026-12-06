import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { signOut } from "../api/session.ts";

export const SignOutButton = () => (
  <QuietButton label={m.auth_sign_out()} onPress={() => void signOut()} testID="sign-out" />
);
