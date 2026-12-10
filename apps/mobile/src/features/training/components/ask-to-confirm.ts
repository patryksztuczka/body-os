import { Alert } from "react-native";

import { m } from "../../../paraglide/messages.js";

type Question = {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly onConfirm: () => void;
};

export const askToConfirm = ({ title, body, confirmLabel, cancelLabel, onConfirm }: Question) =>
  Alert.alert(title, body, [
    { text: cancelLabel, style: "cancel" },
    { text: confirmLabel, style: "destructive", onPress: onConfirm },
  ]);

export const askToDiscardChanges = (onConfirm: () => void) =>
  askToConfirm({
    title: m.training_unsaved_title(),
    body: m.training_unsaved_body(),
    confirmLabel: m.training_unsaved_discard(),
    cancelLabel: m.training_unsaved_stay(),
    onConfirm,
  });
