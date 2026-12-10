import { Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";

type VerifiedBadgeProps = {
  readonly testID?: string | undefined;
};

export const VerifiedBadge = ({ testID = "food-verified-badge" }: VerifiedBadgeProps) => (
  <View
    className="flex-row items-center gap-1 self-start rounded-full bg-status-ok-bg px-1.5 py-0.5"
    testID={testID}
  >
    <Icon name="check" color={palette.statusOk} size={11} />
    <Text className="font-sans-medium text-[11px] leading-[14px] text-status-ok">
      {m.food_verified_badge()}
    </Text>
  </View>
);
