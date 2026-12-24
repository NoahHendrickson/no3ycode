/**
 * What a thread's question or approval is answered with, on its own card or under its line in the
 * "needs you" card — see `.fork/customizations.yaml#no3y-sprint-transcript-rows`.
 */
import { type ReactNode, useEffect } from "react";
import { View } from "react-native";

import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { PendingApprovalCard } from "../src/features/threads/PendingApprovalCard";
import { flatGlassPalette } from "./flatGlassTheme";
import type { No3yAnswering } from "./no3yAnsweringHold";
import { type No3yRequestProps, useNo3yChildApproval } from "./no3yChildRequests";
import { No3yGlassCard } from "./No3yGlassCard";
import { No3yThreadQuestion } from "./No3yThreadQuestion";

/** What holds still while the owner's finger is on it, and between taps. */
export function No3yAnsweringArea(props: {
  readonly answering: No3yAnswering | null;
  readonly children: ReactNode;
}) {
  const { answering } = props;
  const rowId = answering?.rowId;
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the hold is the row's, whichever render made its handle
  useEffect(() => () => answering?.gone(), [rowId]);
  return (
    <View
      onTouchStart={answering?.touch}
      onTouchEnd={answering?.leave}
      onTouchCancel={answering?.leave}
    >
      {props.children}
    </View>
  );
}

/** Draws nothing while the request loads. */
export function No3yThreadRequestBody(
  props: No3yRequestProps & { readonly kind: "question" | "approval" },
) {
  const { kind, ...request } = props;
  return kind === "question" ? (
    <No3yThreadQuestion {...request} />
  ) : (
    <ThreadApproval {...request} />
  );
}

/** A thread's approval, decided as in the thread itself. */
function ThreadApproval(props: No3yRequestProps) {
  const { themeAppearance } = useAppearancePreferences();
  const controls = useNo3yChildApproval(props);
  if (controls === null) return null;
  const palette = flatGlassPalette(themeAppearance);
  const card = (
    <PendingApprovalCard
      no3yPalette={palette}
      environmentId={props.thread.environmentId}
      canOperateThread={controls.canOperate}
      approval={controls.approval}
      respondingApprovalId={controls.responding ? controls.approval.requestId : null}
      onRespond={(_requestId, decision) => controls.decide(decision)}
    />
  );
  return props.inStack === true ? card : <No3yGlassCard palette={palette}>{card}</No3yGlassCard>;
}
