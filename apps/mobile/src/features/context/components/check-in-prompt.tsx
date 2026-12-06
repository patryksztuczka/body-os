import { checkIn } from "@body-os/client-runtime/context";
import type { CheckIn } from "@body-os/domain/context/check-in";
import type { Day } from "@body-os/domain/telemetry/day";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import { useState } from "react";

import { m } from "../../../paraglide/messages.js";
import { ActionPromptCard } from "../../../shared/ui/action-prompt-card.tsx";
import { failureReason } from "./check-in-failure.ts";
import { CheckInSheet } from "./check-in-sheet.tsx";

const summaryOf = (saved: CheckIn) => {
  const parts = [
    ...(saved.energy === null ? [] : [m.check_in_logged_energy({ value: saved.energy })]),
    ...(saved.soreness === null ? [] : [m.check_in_logged_soreness({ value: saved.soreness })]),
    ...(saved.tags.length === 0 ? [] : [m.check_in_logged_tags({ count: saved.tags.length })]),
    ...(saved.note === null ? [] : [m.check_in_logged_note()]),
  ];

  return parts.length === 0 ? m.check_in_logged_empty() : parts.join(" · ");
};

type CheckInPromptProps = {
  readonly day: Day;
  readonly dayLabel: string;
};

export const CheckInPrompt = ({ day, dayLabel }: CheckInPromptProps) => {
  const result = useAtomValue(checkIn(day));
  const refresh = useAtomRefresh(checkIn(day));
  const [open, setOpen] = useState(false);
  const saved = Option.flatten(AsyncResult.value(result));
  const failure = AsyncResult.isFailure(result) ? failureReason(result) : undefined;

  const card = Option.match(saved, {
    onSome: (logged) => ({
      title: m.check_in_logged_title(),
      body: summaryOf(logged),
      actionLabel: m.check_in_prompt_edit(),
    }),
    onNone: () => ({
      title: m.check_in_prompt_title(),
      body: AsyncResult.isInitial(result)
        ? m.check_in_prompt_loading()
        : failure === undefined
          ? m.check_in_prompt_pending()
          : m.check_in_prompt_failed({ reason: failure }),
      actionLabel: failure === undefined ? m.check_in_prompt_start() : m.check_in_prompt_retry(),
    }),
  });

  return (
    <>
      <ActionPromptCard
        title={card.title}
        body={card.body}
        actionLabel={card.actionLabel}
        actionDisabled={AsyncResult.isInitial(result)}
        onAction={() => (failure === undefined || Option.isSome(saved) ? setOpen(true) : refresh())}
        testID="today-check-in"
      />
      <CheckInSheet
        day={day}
        dayLabel={dayLabel}
        saved={saved}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
};
