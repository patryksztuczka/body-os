import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { signOut, useSessionUser } from "../api/session.ts";

type AccountProfileViewProps = {
  readonly user: { readonly name: string; readonly email: string } | undefined;
  readonly onSignOut: () => void;
};

export const AccountProfileView = ({ user, onSignOut }: AccountProfileViewProps) => (
  <Card className="gap-5">
    <View className="flex-row items-center gap-4">
      <View className="size-12 items-center justify-center rounded-full bg-tint-soft">
        <Icon name="account" color={palette.tintPrimary} />
      </View>
      <View className="flex-1 gap-0.5">
        <Typography variant="caption">{m.account_signed_in_as()}</Typography>
        <Typography variant="title" numberOfLines={1} testID="account-name">
          {user?.name}
        </Typography>
        <Typography
          variant="body"
          className="text-ink-secondary"
          numberOfLines={1}
          testID="account-email"
        >
          {user?.email}
        </Typography>
      </View>
    </View>
    <QuietButton label={m.auth_sign_out()} onPress={onSignOut} testID="sign-out" />
  </Card>
);

export const AccountProfileCard = () => (
  <AccountProfileView user={useSessionUser()} onSignOut={() => void signOut()} />
);
