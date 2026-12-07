import { useNavigation } from "@react-navigation/native";
import { ScrollView, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { SheetHeader } from "../../../shared/ui/sheet-header.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { signOut, useSessionUser } from "../api/session.ts";

type AccountSheetProps = {
  readonly user: { readonly name: string; readonly email: string } | undefined;
  readonly onClose: () => void;
  readonly onSignOut: () => void;
};

export const AccountSheet = ({ user, onClose, onSignOut }: AccountSheetProps) => (
  <ScrollView
    className="flex-1 bg-surface-quiet"
    contentContainerClassName="gap-4 p-5 pb-12"
    contentInsetAdjustmentBehavior="automatic"
    testID="account-screen"
  >
    <SheetHeader
      title={m.account_title()}
      closeLabel={m.account_close()}
      onClose={onClose}
      closeTestID="account-close"
    />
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
  </ScrollView>
);

export const AccountScreen = () => {
  const navigation = useNavigation();

  return (
    <AccountSheet
      user={useSessionUser()}
      onClose={() => navigation.goBack()}
      onSignOut={() => void signOut()}
    />
  );
};
