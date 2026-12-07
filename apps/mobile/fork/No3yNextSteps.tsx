/**
 * One-click next steps on the phone — see `.fork/customizations.yaml#fork-next-steps`. The Mac's
 * ForkNextSteps: the agent's own offer sits under its reply, a thread's latest offer under that
 * thread's row in its project's chat. A tap sends the step as the owner's message to the agent that
 * offered it; a risky one asks in an alert first.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  FORK_STEP_UNCONFIRMED,
  forkConfirmLabel,
  forkPickedLabel,
  forkPickedStepsAtom,
  sendForkNextStep,
} from "@t3tools/client-runtime/fork-next-steps";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ForkNextStepsOffer,
  type RunId,
  type ThreadId,
} from "@t3tools/contracts";
import { forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import { View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import * as Dialog from "../src/components/ui/Dialog";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentScope } from "../src/state/session";
import { environmentThreadShells } from "../src/state/threads";
import { flatGlassPalette, NO3Y_FONT } from "./flatGlassTheme";
import { No3yGlassCard, no3yCardDivider } from "./No3yGlassCard";
import { No3yPillButton } from "./No3yPillButton";
import { tellNo3yThread } from "./no3yTellThread";

type OfferThread = { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };

function isOpen(thread: OfferThread, offer: ForkNextStepsOffer): boolean {
  const shell = appAtomRegistry.get(
    environmentThreadShells.threadShellAtom(scopeThreadRef(thread.environmentId, thread.threadId)),
  );
  return shell !== null && forkOffersOnShell(shell.source).some(({ id }) => id === offer.id);
}

async function sendStep(thread: OfferThread, offer: ForkNextStepsOffer, index: number) {
  const confirmed = await sendForkNextStep(appAtomRegistry, offer.id, index, () =>
    tellNo3yThread(thread, offer.steps[index]!.label),
  );
  if (!confirmed) Dialog.alert(FORK_STEP_UNCONFIRMED.title, FORK_STEP_UNCONFIRMED.description);
}

/** The offer can close while its alert is up, such as when the owner answers on the Mac. */
function confirmStep(thread: OfferThread, offer: ForkNextStepsOffer, index: number) {
  if (isOpen(thread, offer)) void sendStep(thread, offer, index);
  else Dialog.alert("Nothing was sent", "Those steps closed before you confirmed.");
}

/** An offer's steps, for a card of the caller's own. */
export function No3yNextStepRows(props: {
  readonly thread: OfferThread;
  readonly offer: ForkNextStepsOffer;
}) {
  const { offer, thread } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const canSend = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const picked = useAtomValue(forkPickedStepsAtom, (steps) => steps[offer.id]);
  const pick = (index: number) => {
    const step = offer.steps[index]!;
    if (step.risky !== true) {
      void sendStep(thread, offer, index);
      return;
    }
    Dialog.confirm({
      title: step.label,
      message: step.detail,
      confirmText: forkConfirmLabel(step.button),
      destructive: true,
      onConfirm: () => confirmStep(thread, offer, index),
    });
  };
  return (
    <>
      {offer.steps.map((step, index) => {
        const label = picked?.index === index ? forkPickedLabel(picked) : step.button;
        return (
          <View
            key={step.label}
            style={[
              { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
              no3yCardDivider(palette, index > 0),
            ]}
          >
            <View style={{ gap: 2 }}>
              <Text
                style={{
                  ...NO3Y_FONT.regular,
                  fontSize: 16,
                  lineHeight: 22,
                  color: palette.foreground,
                }}
              >
                {step.label}
              </Text>
              {step.detail === undefined ? null : (
                <Text
                  style={{
                    ...NO3Y_FONT.regular,
                    fontSize: 15,
                    lineHeight: 20,
                    color: palette.metaInk,
                  }}
                >
                  {step.detail}
                </Text>
              )}
            </View>
            <View style={{ alignSelf: "flex-end" }}>
              <No3yPillButton
                compact
                palette={palette}
                label={label}
                accessibilityLabel={`${label}: ${step.label}`}
                primary={index === 0}
                outline={palette.faintInk}
                disabled={!canSend || picked !== undefined}
                onPress={() => pick(index)}
              />
            </View>
          </View>
        );
      })}
    </>
  );
}

/** The thread's latest open offer, or with `runId` the one that turn made. */
export function No3yNextSteps(props: OfferThread & { readonly runId?: RunId | null }) {
  const { runId } = props;
  const { themeAppearance } = useAppearancePreferences();
  const offer = useAtomValue(
    environmentThreadShells.threadShellAtom(scopeThreadRef(props.environmentId, props.threadId)),
    (shell) =>
      shell === null
        ? undefined
        : forkOffersOnShell(shell.source).find(
            (candidate) => runId === undefined || candidate.runId === runId,
          ),
  );
  if (offer === undefined) return null;
  return (
    <No3yGlassCard palette={flatGlassPalette(themeAppearance)}>
      <No3yNextStepRows thread={props} offer={offer} />
    </No3yGlassCard>
  );
}
