import { cn } from "@body-os/ui/lib/utils";
import { StyleSheet, Text } from "react-native";
import type { TextProps } from "react-native";

const variants = {
  display: "font-serif text-[40px] leading-[44px] tracking-[-0.88px] text-ink-on-haze",
  title: "font-serif-medium text-[22px] leading-[26px] text-ink-primary",
  reflective: "font-serif text-center text-[19px] leading-[26px] text-ink-on-haze",
  body: "font-sans text-[15px] leading-5 text-ink-primary",
  label: "font-sans-medium text-[15px] leading-5 text-ink-primary",
  caption: "font-sans text-[13px] leading-[17px] text-ink-secondary",
} as const;

type TypographyVariant = keyof typeof variants;

const styles = StyleSheet.create({
  onHaze: {
    textShadowColor: "rgba(34, 48, 116, 0.28)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 30,
  },
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

type TypographyProps = TextProps & {
  readonly variant: TypographyVariant;
  readonly numeric?: boolean;
  readonly className?: string;
};

export const Typography = ({
  variant,
  numeric = false,
  className,
  style,
  ...text
}: TypographyProps) => (
  <Text
    {...text}
    className={cn(variants[variant], className)}
    style={[
      variant === "display" || variant === "reflective" ? styles.onHaze : undefined,
      numeric ? styles.numeric : undefined,
      style,
    ]}
  />
);
