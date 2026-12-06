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
  active: {
    boxShadow: "inset 0 -3px 0 rgba(27, 34, 54, 0.16), 0 6px 12px -6px rgba(67, 85, 199, 0.9)",
  },
});

type TileProps = {
  readonly children: ReactNode;
  readonly active?: boolean;
};

export const Tile = ({ children, active = false }: TileProps) => (
  <View
    className={
      active
        ? "size-12 items-center justify-center rounded-[14px] bg-tint-primary"
        : "size-12 items-center justify-center rounded-[14px]"
    }
    style={active ? styles.active : styles.tile}
  >
    {children}
  </View>
);
