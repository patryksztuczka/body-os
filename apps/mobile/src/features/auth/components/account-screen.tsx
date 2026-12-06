import { ScrollView } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { useSessionUser } from "../api/session.ts";
import { SignOutButton } from "./sign-out-button.tsx";

export const AccountScreen = () => {
  const user = useSessionUser();

  return (
    <ScrollView
      className="flex-1 bg-surface-quiet"
      contentContainerClassName="gap-4 p-5"
      contentInsetAdjustmentBehavior="automatic"
      testID="account-screen"
    >
      <Card>
        <Typography variant="caption">{m.account_signed_in_as()}</Typography>
        <Typography variant="title">{user?.name}</Typography>
        <Typography variant="body">{user?.email}</Typography>
        <SignOutButton />
      </Card>
    </ScrollView>
  );
};
