import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { ReactNode } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { failureReason } from "./training-failure.ts";
import type { TrainingFailure } from "./training-failure.ts";
import { useLastLoaded } from "./use-last-loaded.ts";

const STALE_OPACITY = 0.55;

type TrainingUnavailableProps = {
  readonly reason: string;
  readonly onRetry: () => void;
};

export const TrainingUnavailable = ({ reason, onRetry }: TrainingUnavailableProps) => (
  <Card testID="training-unavailable">
    <Typography variant="body">{m.training_unavailable({ reason })}</Typography>
    <View className="flex-row">
      <QuietButton label={m.training_retry()} onPress={onRetry} testID="training-retry" />
    </View>
  </Card>
);

type LoadedProps<A extends object> = {
  readonly result: AsyncResult.AsyncResult<A, TrainingFailure>;
  readonly onRetry: () => void;
  readonly placeholder: ReactNode;
  readonly children: (value: A) => ReactNode;
};

export const Loaded = <A extends object>({
  result,
  onRetry,
  placeholder,
  children,
}: LoadedProps<A>) => {
  const { value, stale } = useLastLoaded(result);

  if (
    AsyncResult.isFailure(result) &&
    !result.waiting &&
    Option.isNone(AsyncResult.value(result))
  ) {
    return <TrainingUnavailable reason={failureReason(result.cause)} onRetry={onRetry} />;
  }

  if (value === undefined) return placeholder;

  return (
    <View
      className="gap-4"
      style={{ opacity: stale ? STALE_OPACITY : 1 }}
      pointerEvents={stale ? "none" : "auto"}
      aria-busy={stale}
    >
      {children(value)}
    </View>
  );
};
