import { createTemplate, updateTemplate } from "@body-os/client-runtime/training";
import type { Exercise } from "@body-os/domain/training/exercise";
import { TemplateName } from "@body-os/domain/training/template";
import type { Template } from "@body-os/domain/training/template";
import { useAtom } from "@effect/atom-react";
import { Exit, Option, Schema } from "effect";
import { useState } from "react";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { SheetModal } from "../../../shared/ui/sheet-modal.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { plansOf, targetsOf } from "../workout-plan.ts";
import { Field, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { ExercisePlanEditor } from "./exercise-plan-editor.tsx";
import { failureReason } from "./training-failure.ts";
import { TrainingSheet } from "./training-sheet.tsx";
import { WatchPreview } from "./watch-preview.tsx";

const TEST_ID = "training-template";

const decodeName = Schema.decodeOption(TemplateName);

type TemplateFormProps = {
  readonly template: Option.Option<Template>;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onClose: () => void;
};

const TemplateForm = ({ template, catalog, onClose }: TemplateFormProps) => {
  const haptics = useHaptics();

  const [name, setName] = useState<string>(
    Option.match(template, { onNone: () => "", onSome: (edited) => edited.name }),
  );

  const [plans, setPlans] = useState(() =>
    Option.match(template, {
      onNone: () => [],
      onSome: ({ exercises }) => plansOf(exercises, catalog),
    }),
  );

  const [status, setStatus] = useState<Status | undefined>(undefined);
  const [creating, create] = useAtom(createTemplate, { mode: "promiseExit" });
  const [updating, update] = useAtom(updateTemplate, { mode: "promiseExit" });
  const saving = creating.waiting || updating.waiting;

  const refuse = (text: string) => {
    haptics.failure();
    setStatus({ tone: "alert", text });
  };

  const submit = async () => {
    const templateName = decodeName(name.trim());
    const exercises = targetsOf(plans);

    if (Option.isNone(templateName) || plans.length === 0) {
      refuse(m.training_template_invalid());

      return;
    }

    if (Option.isNone(exercises)) {
      refuse(m.training_plan_load_invalid());

      return;
    }

    setStatus(undefined);

    const content = { name: templateName.value, exercises: exercises.value };

    const exit = await Option.match(template, {
      onNone: () => create(content),
      onSome: ({ id }) => update({ id, ...content }),
    });

    if (Exit.isFailure(exit)) {
      refuse(m.training_save_failed({ reason: failureReason(exit.cause) }));

      return;
    }

    haptics.success();
    onClose();
  };

  return (
    <TrainingSheet
      title={
        Option.isNone(template)
          ? m.training_template_sheet_title()
          : m.training_template_sheet_edit_title()
      }
      onClose={onClose}
      footer={
        <>
          <WatchPreview plans={plans} testID={`${TEST_ID}-watch`} />
          <StatusLine status={status} testID={`${TEST_ID}-notice`} />
          <PrimaryButton
            label={saving ? m.training_template_saving() : m.training_template_save()}
            onPress={() => void submit()}
            disabled={saving}
            testID={`${TEST_ID}-save`}
          />
        </>
      }
      testID={`${TEST_ID}-sheet`}
    >
      <Card>
        <Typography variant="label">{m.training_template_name()}</Typography>
        <Field
          label={m.training_template_name()}
          value={name}
          onChange={setName}
          placeholder={m.training_template_name_placeholder()}
          testID={`${TEST_ID}-name`}
        />
      </Card>
      <ExercisePlanEditor plans={plans} onChange={setPlans} testID={TEST_ID} />
    </TrainingSheet>
  );
};

type TemplateSheetProps = {
  readonly open: boolean;
  readonly template: Option.Option<Template>;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onClose: () => void;
};

export const TemplateSheet = ({ open, ...form }: TemplateSheetProps) => (
  <SheetModal open={open} onClose={form.onClose}>
    <TemplateForm {...form} />
  </SheetModal>
);
