import { removeTemplate } from "@body-os/client-runtime/training";
import type { Template, TemplateId } from "@body-os/domain/training/template";
import { useAtom } from "@effect/atom-react";
import { Exit, Option } from "effect";
import { useState } from "react";
import { View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Typography } from "../../../shared/ui/typography.tsx";
import { failureReason } from "./training-failure.ts";

const totalSets = (template: Template) =>
  template.exercises.reduce((sum, exercise) => sum + exercise.targetSets, 0);

const TemplateRow = ({
  template,
  confirming,
  removing,
  onStart,
  onAskRemove,
  onCancelRemove,
  onRemove,
}: {
  readonly template: Template;
  readonly confirming: boolean;
  readonly removing: boolean;
  readonly onStart: () => void;
  readonly onAskRemove: () => void;
  readonly onCancelRemove: () => void;
  readonly onRemove: () => void;
}) => (
  <View
    className="gap-2 border-t border-surface-divider pt-3"
    testID={`training-template-${template.id}`}
  >
    <View className="flex-row items-center gap-3">
      <View className="flex-1 gap-0.5">
        <Typography variant="label">{template.name}</Typography>
        <Typography variant="caption" numeric>
          {m.training_template_summary({
            exercises: template.exercises.length,
            sets: totalSets(template),
          })}
        </Typography>
      </View>
      <QuietButton
        label={m.training_template_remove()}
        onPress={onAskRemove}
        testID={`training-template-remove-${template.id}`}
      />
      <PrimaryButton
        label={m.training_template_start()}
        onPress={onStart}
        testID={`training-template-start-${template.id}`}
      />
    </View>
    {confirming ? (
      <View
        className="flex-row items-center gap-2"
        testID={`training-template-confirm-${template.id}`}
      >
        <Typography variant="caption" className="flex-1">
          {m.training_template_remove_confirm({ name: template.name })}
        </Typography>
        <QuietButton
          label={m.training_template_remove_cancel()}
          onPress={onCancelRemove}
          testID={`training-template-remove-cancel-${template.id}`}
        />
        <PrimaryButton
          label={m.training_template_remove_yes()}
          onPress={onRemove}
          disabled={removing}
          testID={`training-template-remove-confirm-${template.id}`}
        />
      </View>
    ) : undefined}
  </View>
);

type TemplatesCardProps = {
  readonly templates: ReadonlyArray<Template>;
  readonly onStart: (template: Template) => void;
  readonly onStartAdHoc: () => void;
  readonly onNew: () => void;
};

export const TemplatesCard = ({ templates, onStart, onStartAdHoc, onNew }: TemplatesCardProps) => {
  const [confirming, setConfirming] = useState<Option.Option<TemplateId>>(Option.none());
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const [removing, remove] = useAtom(removeTemplate, { mode: "promiseExit" });
  const haptics = useHaptics();

  const confirmRemove = async (id: TemplateId) => {
    setFailure(undefined);

    const exit = await remove(id);

    if (Exit.isSuccess(exit)) {
      haptics.success();
      setConfirming(Option.none());

      return;
    }

    haptics.failure();
    setFailure(m.training_save_failed({ reason: failureReason(exit.cause) }));
  };

  return (
    <Card testID="training-templates">
      <View className="flex-row items-center gap-3">
        <Typography variant="title" className="flex-1">
          {m.training_templates_title()}
        </Typography>
        <QuietButton
          label={m.training_template_new()}
          onPress={onNew}
          testID="training-template-new"
        />
      </View>
      {templates.length === 0 ? (
        <Typography variant="caption" testID="training-templates-empty">
          {m.training_templates_empty()}
        </Typography>
      ) : (
        templates.map((template) => (
          <TemplateRow
            key={template.id}
            template={template}
            confirming={Option.contains(confirming, template.id)}
            removing={removing.waiting}
            onStart={() => {
              haptics.selection();
              onStart(template);
            }}
            onAskRemove={() => setConfirming(Option.some(template.id))}
            onCancelRemove={() => setConfirming(Option.none())}
            onRemove={() => void confirmRemove(template.id)}
          />
        ))
      )}
      {failure === undefined ? undefined : (
        <Typography
          variant="caption"
          className="text-status-alert"
          testID="training-templates-failure"
        >
          {failure}
        </Typography>
      )}
      <View className="flex-row border-t border-surface-divider pt-3">
        <QuietButton
          label={m.training_ad_hoc_start()}
          onPress={onStartAdHoc}
          testID="training-ad-hoc-start"
        />
      </View>
    </Card>
  );
};
