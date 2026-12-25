import { useContext } from "react";
import { Keyboard } from "react-native";

import { NativeWorkspaceTabActivityContext } from "../src/native/v5-workspace-context";
import { claimNo3yKeyboard } from "./no3yKeyboardOwner";

/**
 * A Home search field's `onFocus` — see `.fork/customizations.yaml#no3y-mobile-redesign`. iOS
 * gives a field left focused under a pushed page its keyboard back when Home returns, even on
 * another tab, whose dock it would cover: there it is dismissed.
 */
export function useNo3ySearchFocus(): () => void {
  const pane = useContext(NativeWorkspaceTabActivityContext);
  return () => {
    if (pane && !pane.isActive()) Keyboard.dismiss();
    else claimNo3yKeyboard("other");
  };
}
