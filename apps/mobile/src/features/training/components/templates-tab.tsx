import { removeTemplate } from "@body-os/client-runtime/training";
import type { Exercise } from "@body-os/domain/training/exercise";
import { MAX_WATCH_STEPS } from "@body-os/domain/training/planned-workout";
import type { Template, TemplateId } from "@body-os/domain/training/template";
import { useAtom } from "@effect/atom-react";
import { Exit, Option } from "effect";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { m } from "../../../paraglide/messages.js";
import { useHaptics } from "../../../shared/haptics.tsx";
import { PrimaryButton, QuietButton } from "../../../shared/ui/buttons.tsx";
import { Card } from "../../../shared/ui/card.tsx";
import { Glass } from "../../../shared/ui/glass.tsx";
import { Icon } from "../../../shared/ui/icon.tsx";
import { palette } from "../../../shared/ui/palette.ts";
import { Typography } from "../../../shared/ui/typography.tsx";
import { plansOf, watchPreviewOf, workingSetsIn } from "../workout-plan.ts";
import { Badge, IconButton, StatusLine } from "./controls.tsx";
import type { Status } from "./controls.tsx";
import { TemplateSheet } from "./template-sheet.tsx";
import { failureReason } from "./training-failure.ts";

const WatchBadge = ({
  template,
  catalog,
}: {
  readonly template: Template;
  readonly catalog: ReadonlyArray<Exercise>;
}) => {
  const { steps, tooLong, notOnWatch } = watchPreviewOf(plansOf(template.exercises, catalog));

  return (
    <View className="flex-row flex-wrap gap-1.5">
      <Badge
        tone={tooLong ? "watch" : "quiet"}
        label={m.training_watch_steps({ steps, max: MAX_WATCH_STEPS })}
        testID={`training-template-steps-${template.id}`}
      />
      {notOnWatch.length === 0 ? undefined : (
        <Badge
          tone="watch"
          label={m.training_template_not_on_watch({ count: notOnWatch.length })}
          testID={`training-template-unmapped-${template.id}`}
        />
      )}
    </View>
  );
};

type TemplateCardProps = {
  readonly template: Template;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onStart: () => void;
  readonly onPlan: () => void;
  readonly onEdit: () => void;
};

const TemplateCard = ({ template, catalog, onStart, onPlan, onEdit }: TemplateCardProps) => {
  const haptics = useHaptics();
  const [removing, remove] = useAtom(removeTemplate, { mode: "promiseExit" });
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<Status | undefined>(undefined);

  const confirmRemove = async (id: TemplateId) => {
    setStatus(undefined);

    const exit = await remove(id);

    if (Exit.isSuccess(exit)) {
      haptics.success();

      return;
    }

    haptics.failure();
    setConfirming(false);
    setStatus({
      tone: "alert",
      text: m.training_save_failed({ reason: failureReason(exit.cause) }),
    });
  };

  return (
    <Card testID={`training-template-${template.id}`}>
      <View className="flex-row items-start">
        <View className="flex-1 gap-1.5">
          <Typography variant="title">{template.name}</Typography>
          <Typography variant="caption" numeric>
            {m.training_template_summary({
              exercises: template.exercises.length,
              sets: workingSetsIn(template.exercises),
            })}
          </Typography>
          <WatchBadge template={template} catalog={catalog} />
        </View>
        <IconButton
          icon="edit"
          onPress={onEdit}
          accessibilityLabel={m.training_template_edit_label({ name: template.name })}
          tone="plain"
          testID={`training-template-edit-${template.id}`}
        />
        <IconButton
          icon="trash"
          onPress={() => setConfirming(true)}
          accessibilityLabel={m.training_template_remove_label({ name: template.name })}
          tone="plain"
          testID={`training-template-remove-${template.id}`}
        />
      </View>
      {status === undefined ? undefined : (
        <StatusLine status={status} testID={`training-template-failure-${template.id}`} />
      )}
      {confirming ? (
        <View
          className="flex-row items-center gap-2"
          testID={`training-template-confirm-${template.id}`}
        >
          <Typography variant="caption" className="flex-1" numberOfLines={2}>
            {m.training_template_remove_confirm({ name: template.name })}
          </Typography>
          <QuietButton
            label={m.training_template_remove_cancel()}
            onPress={() => setConfirming(false)}
            testID={`training-template-remove-cancel-${template.id}`}
          />
          <PrimaryButton
            label={m.training_template_remove_yes()}
            onPress={() => void confirmRemove(template.id)}
            disabled={removing.waiting}
            testID={`training-template-remove-confirm-${template.id}`}
          />
        </View>
      ) : (
        <View className="flex-row gap-2">
          <View className="flex-1">
            <PrimaryButton
              label={m.training_template_start()}
              onPress={onStart}
              testID={`training-template-start-${template.id}`}
            />
          </View>
          <View className="flex-1">
            <QuietButton
              label={m.training_template_plan()}
              onPress={onPlan}
              testID={`training-template-plan-${template.id}`}
            />
          </View>
        </View>
      )}
    </Card>
  );
};

type TemplatesTabProps = {
  readonly templates: ReadonlyArray<Template>;
  readonly catalog: ReadonlyArray<Exercise>;
  readonly onStart: (template: Template) => void;
  readonly onPlan: (template: Template) => void;
};

type Editing = { readonly open: boolean; readonly template: Option.Option<Template> };

export const TemplatesTab = ({ templates, catalog, onStart, onPlan }: TemplatesTabProps) => {
  const haptics = useHaptics();

  const [editing, setEditing] = useState<Editing>({ open: false, template: Option.none() });

  return (
    <View className="gap-4" testID="training-templates">
      {templates.length === 0 ? (
        <Card className="gap-3" testID="training-templates-empty">
          <View className="gap-1">
            <Typography variant="title">{m.training_templates_title()}</Typography>
            <Typography variant="caption">{m.training_templates_empty()}</Typography>
          </View>
          <QuietButton
            label={m.training_template_new()}
            onPress={() => setEditing({ open: true, template: Option.none() })}
            testID="training-template-new"
          />
        </Card>
      ) : (
        <>
          <View className="flex-row items-center justify-between gap-3">
            <Typography variant="title" accessibilityRole="header" className="text-ink-on-haze">
              {m.training_templates_title()}
            </Typography>
            <Pressable
              className="min-h-11 justify-center active:opacity-75"
              onPress={() => setEditing({ open: true, template: Option.none() })}
              accessibilityRole="button"
              accessibilityLabel={m.training_template_new()}
              testID="training-template-new"
            >
              <Glass radius={999} className="h-9 flex-row items-center gap-1.5 px-3.5">
                <Icon name="plus" color={palette.inkOnHaze} size={14} />
                <Text className="font-sans-medium text-[13px] leading-4 text-ink-on-haze">
                  {m.training_template_new()}
                </Text>
              </Glass>
            </Pressable>
          </View>
          {templates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              catalog={catalog}
              onStart={() => {
                haptics.selection();
                onStart(template);
              }}
              onPlan={() => onPlan(template)}
              onEdit={() => setEditing({ open: true, template: Option.some(template) })}
            />
          ))}
        </>
      )}
      <TemplateSheet
        open={editing.open}
        template={editing.template}
        catalog={catalog}
        onClose={() => setEditing({ ...editing, open: false })}
      />
    </View>
  );
};
