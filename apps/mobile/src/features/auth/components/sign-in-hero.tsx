import { BlurView } from "expo-blur";
import { Image, StyleSheet, Text, View } from "react-native";

import appIcon from "../../../../assets/icon.png";
import { m } from "../../../paraglide/messages.js";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";

const ICON_SIZE = 60;

const ICON_RADIUS = ICON_SIZE * 0.226;

const styles = StyleSheet.create({
  iconFrame: {
    borderRadius: ICON_RADIUS,
    boxShadow: "0 18px 30px -14px rgba(20, 30, 90, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.25)",
  },
  icon: { width: ICON_SIZE, height: ICON_SIZE, borderRadius: ICON_RADIUS },
  description: {
    textShadowColor: "rgba(34, 48, 116, 0.3)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 14,
  },
  pillTint: { backgroundColor: "rgba(38, 54, 122, 0.24)" },
  pillBorder: { borderColor: "rgba(255, 255, 255, 0.28)" },
});

const SessionExpiredPill = () => (
  <View
    className="flex-row items-center gap-2.5 overflow-hidden rounded-full border py-2.5 pr-4 pl-3"
    style={styles.pillBorder}
    testID="sign-in-session-expired"
  >
    <BlurView intensity={28} tint="light" style={StyleSheet.absoluteFill} />
    <View style={[StyleSheet.absoluteFill, styles.pillTint]} />
    <Icon name="clock" color={palette.inkOnHaze} size={18} />
    <Text className="font-sans-medium text-[13px] leading-[17px] text-ink-on-haze">
      {m.auth_sign_in_expired()}
    </Text>
  </View>
);

export const SignInHero = ({ expired }: { readonly expired: boolean }) => (
  <View className="items-center gap-[22px] px-8 pb-9">
    <View style={styles.iconFrame}>
      <Image
        source={appIcon}
        style={styles.icon}
        accessibilityRole="image"
        accessibilityLabel={m.app_title()}
      />
    </View>
    <View className="items-center gap-2.5">
      <Typography variant="display" className="text-center" accessibilityRole="header">
        {m.auth_sign_in_heading()}
      </Typography>
      {expired ? undefined : (
        <Text
          className="text-center font-sans text-[15px] leading-[21px] text-white/95"
          style={styles.description}
        >
          {m.auth_sign_in_description()}
        </Text>
      )}
    </View>
    {expired ? <SessionExpiredPill /> : undefined}
  </View>
);
