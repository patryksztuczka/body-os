import { cn } from "@body-os/ui/lib/utils";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

const styles = StyleSheet.create({
  card: {
    boxShadow:
      "inset 0 1px 0 #ffffff, 0 22px 40px -22px rgba(28, 42, 110, 0.42), 0 3px 10px -3px rgba(28, 42, 110, 0.1)",
  },
  blush: {
    backgroundImage:
      "radial-gradient(130% 100% at 100% 0%, rgba(255, 224, 238, 0.58) 0%, rgba(255, 224, 238, 0) 52%)",
  },
});

type CardProps = {
  readonly children: ReactNode;
  readonly className?: string;
  readonly testID?: string;
};

export const Card = ({ children, className, testID }: CardProps) => (
  <View
    className={cn("gap-3 rounded-[30px] bg-surface-card p-5", className)}
    style={styles.card}
    testID={testID}
  >
    {children}
  </View>
);

export const HeroCard = ({ children, className, testID }: CardProps) => (
  <View
    className={cn("gap-4 rounded-[30px] bg-surface-card p-5", className)}
    style={[styles.card, styles.blush]}
    testID={testID}
  >
    {children}
  </View>
);
