import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

const styles = StyleSheet.create({
  tile: {
    backgroundImage: [
      {
        type: "linear-gradient",
        direction: "to bottom",
        colorStops: [{ color: "#ffffff" }, { color: "#eff1fa" }],
      },
    ],
    boxShadow: "inset 0 -3px 0 rgba(67, 85, 199, 0.09), 0 0 0 1px rgba(27, 34, 54, 0.06)",
  },
});

export const Tile = ({ children }: { readonly children: ReactNode }) => (
  <View className="size-12 items-center justify-center rounded-[14px]" style={styles.tile}>
    {children}
  </View>
);
