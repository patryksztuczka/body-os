import {
  exercises,
  removeWatchAlias,
  strengthSession,
  updateExerciseMapping,
  watchAliases,
  weekTrainingLoad,
} from "@body-os/client-runtime/training";
import { EXERCISE_NAME_MAX_LENGTH, ExerciseName } from "@body-os/domain/training/exercise";
import type { Exercise, ExerciseId } from "@body-os/domain/training/exercise";
import type { StrengthSession, StrengthSessionId } from "@body-os/domain/training/strength-session";
import type { TrainingLoad } from "@body-os/domain/training/training-load";
import type { ExerciseWatchAlias } from "@body-os/domain/training/watch-alias";
import { cn } from "@body-os/ui/lib/utils";
import { useAtom, useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import type { StaticScreenProps } from "@react-navigation/native";
import { Exit, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { AreaTrendChart } from "../../../shared/charts/index.ts";
import { decimalText, formatDecimal, formatSignedDecimal } from "../../../shared/decimal.ts";
import { useHaptics } from "../../../shared/haptics.tsx";
import { dayOf, localNow } from "../../../shared/local-now.ts";
import { QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card, HeroCard } from "../../../shared/ui/card.tsx";
import { Skeleton } from "../../../shared/ui/skeleton.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { weekStartOf } from "../calendar.ts";
import {
  bestSetOf,
  chartPointsOf,
  chartTicksOf,
  exerciseHistoryOf,
  sessionsOfExercise,
  setsOfExercise,
} from "../exercise-history.ts";
import type { ExerciseHistory, ExerciseSession } from "../exercise-history.ts";
import { dayLabel, exerciseCaption, setText, watchNameText, weekdayLabel } from "../labels.ts";
import { isOnWatch } from "../workout-plan.ts";
import { Badge, IconButton, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { CreateExerciseSheet } from "./create-exercise-sheet.tsx";
import { DetailLayout } from "./detail-layout.tsx";
import { FavouriteStar } from "./favourite-star.tsx";
import { GarminExerciseSheet } from "./garmin-exercise-sheet.tsx";
import { Loaded } from "./loaded.tsx";
import { failureReason } from "./training-failure.ts";
import { ExerciseDetailSkeleton } from "./training-skeleton.tsx";

const TEST_ID = "training-exercise-detail";

const CHART_HEIGHT = 164;

const SHOWN_SESSIONS = 8;

const styles = StyleSheet.create({
  numeric: { fontVariant: ["lining-nums", "tabular-nums"] },
});

type SessionChildren = (session: StrengthSession | undefined) => ReactNode;

const FetchedSession = ({
  id,
  children,
}: {
  readonly id: StrengthSessionId;
  readonly children: SessionChildren;
}) => children(Option.getOrUndefined(AsyncResult.value(useAtomValue(strengthSession(id)))));

const WithSession = ({
  id,
  load,
  children,
}: {
  readonly id: StrengthSessionId;
  readonly load: TrainingLoad;
  readonly children: SessionChildren;
}) => {
  const recent = load.recentSessions.find((session) => session.id === id);

  return recent === undefined ? (
    <FetchedSession id={id}>{children}</FetchedSession>
  ) : (
    children(recent)
  );
};

const BestSet = ({
  exerciseId,
  load,
  history,
}: {
  readonly exerciseId: ExerciseId;
  readonly load: TrainingLoad;
  readonly history: ExerciseHistory;
}) =>
  Option.match(history.best, {
    onNone: () => undefined,
    onSome: (best) => (
      <WithSession id={best.strengthSessionId} load={load}>
        {(session) => {
          const set =
            session === undefined ? Option.none() : bestSetOf(setsOfExercise(session, exerciseId));

          return (
            <Typography variant="caption" numeric testID={`${TEST_ID}-best`}>
              {m.training_detail_best({
                set: Option.match(set, { onNone: () => "–", onSome: setText }),
                day: dayLabel(best.day),
              })}
            </Typography>
          );
        }}
      </WithSession>
    ),
  });

type HistoryCardProps = {
  readonly exercise: Exercise;
  readonly load: TrainingLoad;
  readonly history: ExerciseHistory;
  readonly selected: number;
  readonly onSelect: (index: number) => void;
};

const E1rmCard = ({ exercise, load, history, selected, onSelect }: HistoryCardProps) => {
  const { points, change } = history;
  const shown = points[selected];
  const chartPoints = useMemo(() => chartPointsOf(points), [points]);
  const chartTicks = useMemo(() => chartTicksOf(points), [points]);

  if (shown === undefined) {
    return (
      <HeroCard testID={`${TEST_ID}-e1rm`}>
        <Typography variant="title">{m.training_detail_e1rm()}</Typography>
        <Typography variant="caption" testID={`${TEST_ID}-empty`}>
          {m.training_detail_no_sessions()}
        </Typography>
      </HeroCard>
    );
  }

  return (
    <HeroCard testID={`${TEST_ID}-e1rm`}>
      <View className="gap-1">
        <View className="flex-row items-end justify-between gap-3">
          <View className="gap-0.5">
            <Typography variant="caption" numeric testID={`${TEST_ID}-e1rm-day`}>
              {m.training_detail_e1rm_day({ day: dayLabel(shown.day) })}
            </Typography>
            <Text style={styles.numeric} testID={`${TEST_ID}-e1rm-value`}>
              <Text className="font-serif-medium text-[40px] leading-[44px] tracking-[-0.4px] text-ink-primary">
                {formatDecimal(shown.e1rm, 1)}
              </Text>
              <Text className="font-serif-medium text-[22px] leading-[26px] text-ink-secondary">
                {" kg"}
              </Text>
            </Text>
          </View>
          {Option.match(change, {
            onNone: () => undefined,
            onSome: (delta) => (
              <View className="items-end gap-0.5 pb-1">
                <Typography variant="caption">{m.training_detail_change()}</Typography>
                <Typography variant="label" numeric testID={`${TEST_ID}-change`}>
                  {m.training_kg({ load: formatSignedDecimal(delta, 1) })}
                </Typography>
              </View>
            ),
          })}
        </View>
        <BestSet exerciseId={exercise.id} load={load} history={history} />
      </View>
      {points.length < 2 ? (
        <Typography variant="caption" testID={`${TEST_ID}-needs-two`}>
          {m.training_detail_needs_two()}
        </Typography>
      ) : (
        <View className="-mx-5">
          <AreaTrendChart
            points={chartPoints}
            ticks={chartTicks}
            svgHeight={CHART_HEIGHT}
            showDots
            selectedIndex={selected}
            onSelectIndex={onSelect}
            formatTick={decimalText}
            accessibilityLabel={m.training_detail_chart({ name: exercise.name })}
            testID={`${TEST_ID}-chart`}
          />
        </View>
      )}
    </HeroCard>
  );
};

const SessionRow = ({
  exerciseId,
  session: { id, day },
  load,
  selected,
  onPress,
}: {
  readonly exerciseId: ExerciseId;
  readonly session: ExerciseSession;
  readonly load: TrainingLoad;
  readonly selected: boolean;
  readonly onPress: (() => void) | undefined;
}) => (
  <Pressable
    className={cn(
      "-mx-2 min-h-14 justify-center gap-0.5 rounded-[14px] px-2 py-2 active:opacity-70",
      selected ? "bg-tint-soft" : undefined,
    )}
    onPress={onPress}
    disabled={onPress === undefined}
    accessibilityRole="button"
    aria-selected={selected}
    testID={`${TEST_ID}-session-${id}`}
  >
    <Typography variant="label" numeric>
      {weekdayLabel(day)}
    </Typography>
    <WithSession id={id} load={load}>
      {(session) =>
        session === undefined ? (
          <Skeleton height={17} width="70%" />
        ) : (
          <Typography variant="caption" numeric testID={`${TEST_ID}-session-${id}-sets`}>
            {setsOfExercise(session, exerciseId).map(setText).join(", ")}
          </Typography>
        )
      }
    </WithSession>
  </Pressable>
);

const SessionsCard = ({ exercise, load, history, selected, onSelect }: HistoryCardProps) => {
  const haptics = useHaptics();
  const sessions = sessionsOfExercise(load, exercise.id).slice(0, SHOWN_SESSIONS);

  return (
    <Card className="gap-2" testID={`${TEST_ID}-sessions`}>
      <Typography variant="title">{m.training_detail_sessions()}</Typography>
      {sessions.length === 0 ? (
        <Typography variant="caption">{m.training_detail_sessions_empty()}</Typography>
      ) : undefined}
      {sessions.map((session) => {
        const index = history.points.findIndex(
          ({ strengthSessionId }) => strengthSessionId === session.id,
        );

        const select = () => {
          haptics.selection();
          onSelect(index);
        };

        return (
          <SessionRow
            key={session.id}
            exerciseId={exercise.id}
            session={session}
            load={load}
            selected={index !== -1 && index === selected}
            onPress={index === -1 ? undefined : select}
          />
        );
      })}
    </Card>
  );
};

const ExerciseProgress = ({
  exercise,
  load,
}: {
  readonly exercise: Exercise;
  readonly load: TrainingLoad;
}) => {
  const history = useMemo(() => exerciseHistoryOf(load, exercise.id), [load, exercise.id]);
  const [picked, setPicked] = useState<number | undefined>(undefined);
  const selected = picked ?? history.points.length - 1;
  const props = { exercise, load, history, selected, onSelect: setPicked };

  return (
    <>
      <E1rmCard {...props} />
      <SessionsCard {...props} />
    </>
  );
};

const CopyCard = ({ exercise }: { readonly exercise: Exercise }) => {
  const navigation = useNavigation();
  const [copying, setCopying] = useState(false);

  const name = ExerciseName.make(
    m
      .training_exercise_copy_name({ name: exercise.name })
      .slice(0, EXERCISE_NAME_MAX_LENGTH)
      .trim(),
  );

  return (
    <Card testID={`${TEST_ID}-mapping`}>
      <Typography variant="title">{m.training_mapping_title()}</Typography>
      <View className="gap-1.5">
        <Badge tone="quiet" label={m.training_exercise_not_on_watch()} />
        <Typography variant="body" testID={`${TEST_ID}-copy-hint`}>
          {m.training_exercise_copy_hint()}
        </Typography>
      </View>
      <QuietButton
        label={m.training_exercise_copy()}
        onPress={() => setCopying(true)}
        testID={`${TEST_ID}-copy`}
      />
      <CreateExerciseSheet
        open={copying}
        prefill={{
          name,
          primaryMuscleGroup: exercise.primaryMuscleGroup,
          secondaryMuscleGroups: exercise.secondaryMuscleGroups,
          equipment: exercise.equipment,
        }}
        onCreated={({ id }) => {
          setCopying(false);
          navigation.navigate("ExerciseDetail", { exerciseId: id });
        }}
        onClose={() => setCopying(false)}
      />
    </Card>
  );
};

type WithCatalog = {
  readonly exercise: Exercise;
  readonly catalog: ReadonlyArray<Exercise>;
};

const MappingCard = ({ exercise, catalog }: WithCatalog) => {
  const haptics = useHaptics();
  const [saving, save] = useAtom(updateExerciseMapping, { mode: "promiseExit" });
  const [picking, setPicking] = useState(false);
  const [status, setStatus] = useState<Status | undefined>(undefined);
  const { garminCategory: category, garminExerciseName: code } = exercise;
  const onWatch = isOnWatch(exercise);
  const changeable = !exercise.builtIn;

  const assign = async ({ garminCategory, garminExerciseName }: Exercise) => {
    setPicking(false);
    setStatus(undefined);

    const exit = await save({ id: exercise.id, garminCategory, garminExerciseName });

    if (Exit.isSuccess(exit)) {
      haptics.success();
      setStatus({ tone: "ok", text: m.training_mapping_saved() });

      return;
    }

    haptics.failure();
    setStatus({
      tone: "alert",
      text: m.training_save_failed({ reason: failureReason(exit.cause) }),
    });
  };

  return (
    <Card testID={`${TEST_ID}-mapping`}>
      <Typography variant="title">{m.training_mapping_title()}</Typography>
      <View className="gap-1.5">
        <Badge
          tone={onWatch ? "ok" : "quiet"}
          label={onWatch ? m.training_exercise_on_watch() : m.training_exercise_not_on_watch()}
        />
        <Typography variant="body" testID={`${TEST_ID}-mapping-value`}>
          {category === null || code === null
            ? m.training_mapping_none()
            : watchNameText({ garminCategory: category, garminExerciseName: code }, catalog)}
        </Typography>
        {changeable ? undefined : (
          <Typography variant="caption">{m.training_mapping_fixed()}</Typography>
        )}
      </View>
      {changeable ? (
        <>
          <StatusLine status={status} testID={`${TEST_ID}-mapping-notice`} />
          <View className="flex-row">
            <QuietButton
              label={onWatch ? m.training_mapping_change() : m.training_mapping_assign()}
              onPress={() => setPicking(true)}
              disabled={saving.waiting}
              testID={`${TEST_ID}-mapping-change`}
            />
          </View>
          <GarminExerciseSheet
            open={picking}
            onPick={(garmin) => void assign(garmin)}
            onClose={() => setPicking(false)}
          />
        </>
      ) : undefined}
    </Card>
  );
};

const AliasesCard = ({
  aliases,
  catalog,
}: {
  readonly aliases: ReadonlyArray<ExerciseWatchAlias>;
  readonly catalog: ReadonlyArray<Exercise>;
}) => {
  const haptics = useHaptics();
  const [removing, remove] = useAtom(removeWatchAlias, { mode: "promiseExit" });
  const [status, setStatus] = useState<Status | undefined>(undefined);

  const forget = async ({ id }: ExerciseWatchAlias) => {
    setStatus(undefined);

    const exit = await remove(id);

    if (Exit.isSuccess(exit)) {
      haptics.success();

      return;
    }

    haptics.failure();
    setStatus({
      tone: "alert",
      text: m.training_save_failed({ reason: failureReason(exit.cause) }),
    });
  };

  return (
    <Card testID={`${TEST_ID}-aliases`}>
      <View className="gap-0.5">
        <Typography variant="title">{m.training_aliases_title()}</Typography>
        <Typography variant="caption">
          {aliases.length === 0 ? m.training_aliases_empty() : m.training_aliases_hint()}
        </Typography>
      </View>
      {aliases.map((alias) => (
        <View
          key={alias.id}
          className="min-h-11 flex-row items-center gap-3"
          testID={`${TEST_ID}-alias-${alias.id}`}
        >
          <Typography variant="body" className="flex-1">
            {watchNameText(alias, catalog)}
          </Typography>
          <IconButton
            icon="trash"
            onPress={() => void forget(alias)}
            disabled={removing.waiting}
            accessibilityLabel={m.training_alias_remove({ name: watchNameText(alias, catalog) })}
            testID={`${TEST_ID}-alias-remove-${alias.id}`}
          />
        </View>
      ))}
      {status === undefined ? undefined : (
        <StatusLine status={status} testID={`${TEST_ID}-aliases-notice`} />
      )}
    </Card>
  );
};

const ExerciseDetail = ({ exercise, catalog }: WithCatalog) => {
  const loadAtom = weekTrainingLoad(weekStartOf(dayOf(localNow())));
  const load = useAtomValue(loadAtom);
  const retryLoad = useAtomRefresh(loadAtom);
  const aliases = useAtomValue(watchAliases);
  const retryAliases = useAtomRefresh(watchAliases);

  return (
    <>
      <View className="gap-1">
        <Typography
          variant="title"
          accessibilityRole="header"
          className="text-[28px] leading-[34px] text-ink-on-haze"
          testID={`${TEST_ID}-name`}
        >
          {exercise.name}
        </Typography>
        <Typography variant="caption" className="text-ink-on-haze opacity-90">
          {exerciseCaption(exercise)}
        </Typography>
      </View>
      <Loaded result={load} onRetry={retryLoad} placeholder={<ExerciseDetailSkeleton />}>
        {(loaded) => <ExerciseProgress exercise={exercise} load={loaded} />}
      </Loaded>
      {exercise.builtIn && exercise.garminCategory === null ? (
        <CopyCard exercise={exercise} />
      ) : (
        <MappingCard exercise={exercise} catalog={catalog} />
      )}
      <Loaded
        result={aliases}
        onRetry={retryAliases}
        placeholder={
          <Card>
            <Skeleton height={26} width="55%" />
            <Skeleton height={17} width="85%" />
          </Card>
        }
      >
        {(all) => (
          <AliasesCard
            aliases={all.filter(({ exerciseId }) => exerciseId === exercise.id)}
            catalog={catalog}
          />
        )}
      </Loaded>
    </>
  );
};

type ExerciseDetailScreenProps = StaticScreenProps<{ readonly exerciseId: ExerciseId }>;

export const ExerciseDetailScreen = ({ route }: ExerciseDetailScreenProps) => {
  const catalog = useAtomValue(exercises);
  const retry = useAtomRefresh(exercises);
  const [failure, setFailure] = useState<string | undefined>(undefined);

  const exercise = Option.getOrUndefined(AsyncResult.value(catalog))?.find(
    ({ id }) => id === route.params.exerciseId,
  );

  return (
    <DetailLayout
      action={
        exercise === undefined ? undefined : (
          <FavouriteStar
            exercise={exercise}
            onHaze
            onFailure={setFailure}
            testID={`${TEST_ID}-favourite`}
          />
        )
      }
      testID={TEST_ID}
    >
      {failure === undefined ? undefined : (
        <Typography
          variant="caption"
          className="text-ink-on-haze"
          testID={`${TEST_ID}-favourite-failure`}
        >
          {failure}
        </Typography>
      )}
      <Loaded result={catalog} onRetry={retry} placeholder={<ExerciseDetailSkeleton />}>
        {(known) => {
          if (exercise !== undefined)
            return <ExerciseDetail key={exercise.id} exercise={exercise} catalog={known} />;

          if (catalog.waiting) return <ExerciseDetailSkeleton />;

          return (
            <Card testID={`${TEST_ID}-missing`}>
              <Typography variant="body">{m.training_detail_missing()}</Typography>
            </Card>
          );
        }}
      </Loaded>
    </DetailLayout>
  );
};
