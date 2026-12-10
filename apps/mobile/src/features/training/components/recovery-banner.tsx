import { dailyCockpit } from "@body-os/client-runtime/diagnostics";
import type { Day } from "@body-os/domain/telemetry/day";
import { cn } from "@body-os/ui/lib/utils";
import { useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { RecoverySignal, recoverySignalOf } from "../recovery.ts";

type Tone = "quiet" | "ok" | "watch" | "alert";

const dotClassName: Record<Tone, string> = {
  quiet: "bg-ink-on-haze opacity-60",
  ok: "bg-status-ok",
  watch: "bg-status-watch",
  alert: "bg-status-alert",
};

const Banner = ({
  tone,
  title,
  lines,
}: {
  readonly tone: Tone;
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
}) => (
  <Glass radius={20} className="px-4 py-3">
    <View className="flex-row items-start gap-3" testID={`training-recovery-${tone}`}>
      <View className={cn("mt-1.5 size-2.5 rounded-full", dotClassName[tone])} />
      <View className="flex-1 gap-0.5">
        <Typography variant="label" className="text-ink-on-haze" testID="training-recovery-title">
          {title}
        </Typography>
        {lines.map((line) => (
          <Typography key={line} variant="caption" className="text-ink-on-haze opacity-90">
            {line}
          </Typography>
        ))}
      </View>
    </View>
  </Glass>
);

const BannerPlaceholder = () => (
  <Glass radius={20} className="px-4 py-3">
    <View
      className="flex-row items-start gap-3"
      accessible
      accessibilityLabel={m.training_loading()}
      testID="training-recovery-loading"
    >
      <Skeleton height={10} width={10} radius={999} tone="haze" className="mt-1.5" />
      <View className="flex-1 gap-0.5">
        <Skeleton height={20} width="55%" tone="haze" />
        <Skeleton height={17} width="85%" tone="haze" />
      </View>
    </View>
  </Glass>
);

export const RecoveryBanner = ({ today }: { readonly today: Day }) => {
  const result = useAtomValue(dailyCockpit(today));

  if (AsyncResult.isInitial(result)) return <BannerPlaceholder />;

  return Option.match(AsyncResult.value(result), {
    onNone: () => undefined,
    onSome: (cockpit) =>
      RecoverySignal.$match(recoverySignalOf(cockpit), {
        NoTelemetry: () => (
          <Banner
            tone="quiet"
            title={m.training_recovery_label()}
            lines={[m.training_recovery_no_telemetry()]}
          />
        ),
        Normal: ({ headline, verdict }) => <Banner tone="ok" title={headline} lines={[verdict]} />,
        Depressed: ({ severity, headline, recommendation }) => (
          <Banner
            tone={severity}
            title={headline}
            lines={[m.training_recovery_depressed_advice(), ...Option.toArray(recommendation)]}
          />
        ),
      }),
  });
};
