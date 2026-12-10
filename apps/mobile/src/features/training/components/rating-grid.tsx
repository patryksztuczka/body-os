import { cn } from "@body-os/ui/lib/utils";
import { Array as Arr, Option } from "effect";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { decimalText } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

type RatingGridProps = {
  readonly ratings: ReadonlyArray<number>;
  readonly columns: number;
  readonly picked: Option.Option<number>;
  readonly onPick: (rating: Option.Option<number>) => void;
  readonly title: string;
  readonly labelOf: (rating: string) => string;
  readonly disabled: boolean;
  readonly testID: string;
};

export const RatingGrid = ({
  ratings,
  columns,
  picked,
  onPick,
  title,
  labelOf,
  disabled,
  testID,
}: RatingGridProps) => {
  const haptics = useHaptics();

  return (
    <View
      className="gap-1.5"
      accessibilityRole="radiogroup"
      accessibilityLabel={title}
      testID={testID}
    >
      {Arr.chunksOf(ratings, columns).map((row) => (
        <View key={row.join()} className="flex-row gap-1.5">
          {row.map((rating) => {
            const isPicked = Option.contains(picked, rating);

            return (
              <Pressable
                key={rating}
                className={cn(
                  "h-11 flex-1 items-center justify-center rounded-full active:opacity-80 disabled:opacity-50",
                  isPicked ? "bg-tint-primary" : "bg-surface-quiet",
                )}
                onPress={() => {
                  haptics.selection();
                  onPick(isPicked ? Option.none() : Option.some(rating));
                }}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityState={{ disabled }}
                aria-checked={isPicked}
                accessibilityLabel={labelOf(decimalText(rating))}
                testID={`${testID}-${rating}`}
              >
                <Text
                  className={cn(
                    "font-sans-medium text-[14px] leading-5",
                    isPicked ? "text-ink-on-haze" : "text-ink-primary",
                  )}
                  style={styles.numeric}
                >
                  {decimalText(rating)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
};
