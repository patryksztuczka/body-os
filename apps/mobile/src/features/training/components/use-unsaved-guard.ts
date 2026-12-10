import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { useRef } from "react";

import { askToDiscardChanges } from "./ask-to-confirm.ts";

export const useUnsavedGuard = (unsaved: boolean) => {
  const navigation = useNavigation();
  const leaving = useRef(false);

  usePreventRemove(unsaved, ({ data }) => {
    const leave = () => navigation.dispatch(data.action);

    if (leaving.current) leave();
    else askToDiscardChanges(leave);
  });

  return {
    leave: () => {
      leaving.current = true;

      if (navigation.isFocused()) navigation.goBack();
    },
  };
};
