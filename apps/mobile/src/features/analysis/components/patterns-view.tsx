import { tagCorrelations } from "@body-os/client-runtime/diagnostics";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { Card } from "../../../shared/ui/card.tsx";
import { SkeletonLine, SkeletonTile } from "../../../shared/ui/skeleton-line.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { resultFailureOf } from "../../diagnostics/index.ts";
import { patternsOf } from "../patterns.ts";
import type { Patterns } from "../patterns.ts";
import { CorrelationRow } from "./correlation-row.tsx";
import { Loading, Unavailable } from "./load-state.tsx";

const SKELETON_ROWS = ["first", "second"] as const;

const PatternsSkeleton = () => (
  <Card>
    <SkeletonLine variant="title" width="55%" />
    <View>
      <SkeletonLine variant="caption" width="100%" />
      <SkeletonLine variant="caption" width="70%" />
    </View>
    {SKELETON_ROWS.map((row) => (
      <View key={row} className="flex-row items-start gap-3 border-t border-surface-divider pt-3">
        <View className="w-16">
          <SkeletonTile />
        </View>
        <View className="flex-1 gap-0.5">
          <SkeletonLine variant="body" width="45%" />
          <SkeletonLine variant="caption" width="60%" />
          <SkeletonLine variant="caption" width="90%" />
        </View>
      </View>
    ))}
  </Card>
);

const PatternsCards = ({ patterns }: { readonly patterns: Patterns }) => {
  if (patterns.confirmed.length === 0 && patterns.collecting.length === 0) {
    return (
      <Card testID="patterns-empty">
        <Typography variant="title">{m.patterns_empty_title()}</Typography>
        <Typography variant="body">{m.patterns_empty_body()}</Typography>
      </Card>
    );
  }

  return (
    <>
      <Card testID="patterns-confirmed">
        <Typography variant="title">{m.patterns_title()}</Typography>
        <Typography variant="caption">{m.patterns_body()}</Typography>
        {patterns.confirmed.length === 0 ? (
          <Typography variant="body">{m.patterns_confirmed_none()}</Typography>
        ) : (
          patterns.confirmed.map((correlation) => (
            <CorrelationRow
              key={`${correlation.tag}-${correlation.signal}`}
              correlation={correlation}
            />
          ))
        )}
      </Card>
      {patterns.collecting.length === 0 ? undefined : (
        <Card testID="patterns-collecting">
          <Typography variant="title">{m.patterns_collecting_title()}</Typography>
          <Typography variant="caption">{m.patterns_collecting_body()}</Typography>
          {patterns.collecting.map((collecting) => (
            <View
              key={collecting.tag}
              className="gap-0.5 border-t border-surface-divider pt-3"
              testID={`patterns-collecting-${collecting.tag}`}
            >
              <Typography variant="label">{collecting.tag}</Typography>
              <Typography variant="caption" numeric>
                {m.patterns_collecting_row({
                  with: collecting.nWith,
                  without: collecting.nWithout,
                  minimum: patterns.minimumRequired,
                })}
              </Typography>
            </View>
          ))}
        </Card>
      )}
    </>
  );
};

export const PatternsView = () => {
  const result = useAtomValue(tagCorrelations);
  const retry = useAtomRefresh(tagCorrelations);
  const failure = resultFailureOf(result);

  return (
    <View className="gap-4" testID="analysis-tag-correlations">
      {AsyncResult.isSuccess(result) ? (
        <PatternsCards patterns={patternsOf(result.value)} />
      ) : failure === undefined ? (
        <Loading testID="patterns-loading">
          <PatternsSkeleton />
        </Loading>
      ) : (
        <Unavailable reason={failure} onRetry={retry} testID="patterns-unavailable" />
      )}
    </View>
  );
};
