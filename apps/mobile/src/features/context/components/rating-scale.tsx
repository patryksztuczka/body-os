import { RATING_MAX, RATING_MIN } from "@body-os/domain/context/check-in";
import { cn } from "@body-os/ui/lib/utils";
import { Pressable, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Typography } from "../../../shared/ui/typography.tsx";

const ratings = Array.from(
  { length: RATING_MAX - RATING_MIN + 1 },
  (_, index) => RATING_MIN + index,
);

type RatingScaleProps = {
  readonly title: string;
  readonly hint: string;
  readonly selected: number | undefined;
  readonly onSelect: (rating: number) => void;
  readonly testID: string;
};

export const RatingScale = ({ title, hint, selected, onSelect, testID }: RatingScaleProps) => (
  <View className="gap-3">
    <View className="gap-0.5">
      <Typography variant="label">{title}</Typography>
      <Typography variant="caption">{hint}</Typography>
    </View>
    <View className="flex-row gap-2" accessibilityRole="radiogroup">
      {ratings.map((rating) => {
        const active = rating === selected;

        return (
          <Pressable
            key={rating}
            className={cn(
              "h-12 flex-1 items-center justify-center rounded-[14px] active:opacity-80",
              active ? "bg-tint-primary" : "bg-surface-quiet",
            )}
            onPress={() => onSelect(rating)}
            accessibilityRole="radio"
            aria-checked={active}
            accessibilityLabel={m.check_in_rating_label({ scale: title, value: rating })}
            testID={`${testID}-${rating}`}
          >
            <Typography
              variant="label"
              numeric
              className={active ? "text-ink-on-haze" : "text-ink-primary"}
            >
              {rating}
            </Typography>
          </Pressable>
        );
      })}
    </View>
  </View>
);
