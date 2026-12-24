/**
 * One-click next steps on the phone — see `.fork/customizations.yaml#fork-next-steps`. The Mac's
 * ForkNextSteps: the agent's own offer sits under its reply (No3yReplyNextSteps), a thread's latest offer under that
 * thread's row in its project's chat. A tap sends the step as the owner's message to the agent that
 * offered it; a risky one asks in an alert first. Dismiss, under the steps, puts the whole card away.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  dismissForkOffer,
  FORK_STEP_UNCONFIRMED,
  forkConfirmLabel,
  forkPickedLabel,
  forkPickedStepsAtom,
  sendForkNextStep,
} from "@t3tools/client-runtime/fork-next-steps";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ForkNextStepsOffer } from "@t3tools/contracts/orchestrationV2";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { forkOffersOnShell } from "@t3tools/shared/forkNextSteps";
import type { ComponentProps } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import * as Dialog from "../src/components/ui/Dialog";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentScope } from "../src/state/session";
import { environmentThreadShells, threadEnvironment } from "../src/state/threads";
import {
  flatGlassPalette,
  type FlatGlassPalette,
  NO3Y_CONTROL_SIZE,
  NO3Y_FONT,
} from "./flatGlassTheme";
import { No3yGlassCard, no3yCardDivider } from "./No3yGlassCard";
import { No3yPillButton } from "./No3yPillButton";
import { tellNo3yThread } from "./no3yTellThread";
import { useNo3yOffersShown } from "./no3yTimelineCards";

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

/** Puts an offer away for good, on every device. No toast here to undo it from, so it asks first. */
export function dismissNo3yNextSteps(threadRef: ScopedThreadRef, offer: ForkNextStepsOffer) {
  Dialog.confirm({
    title: "Dismiss these next steps?",
    message: offer.steps.map((step) => step.label).join("\n"),
    confirmText: "Dismiss",
    destructive: true,
    onConfirm: () => void confirmDismiss(threadRef, offer),
  });
}

async function confirmDismiss(
  { environmentId, threadId }: ScopedThreadRef,
  offer: ForkNextStepsOffer,
) {
  const dismissed = await dismissForkOffer(offer.id, {
    setTag: async (tag, tagged) =>
      (
        await runAtomCommand(
          appAtomRegistry,
          threadEnvironment.setTag,
          { environmentId, input: { threadId, tag, tagged } },
          { label: threadEnvironment.setTag.label, reportFailure: true },
        )
      )._tag === "Success",
    readTags: () =>
      appAtomRegistry.get(
        environmentThreadShells.threadShellAtom(scopeThreadRef(environmentId, threadId)),
      )?.source.tags,
  });
  if (dismissed === null) {
    Dialog.alert("Those steps may still be open", "Check your connection, then try again.");
  }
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

/** The card's last line, for all of its steps. */
function DismissLine(props: {
  readonly thread: OfferThread;
  readonly offer: ForkNextStepsOffer;
  readonly palette: FlatGlassPalette;
}) {
  const { offer, palette, thread } = props;
  const canDismiss = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const picked = useAtomValue(forkPickedStepsAtom, (steps) => steps[offer.id] !== undefined);
  const disabled = !canDismiss || picked;
  return (
    <View style={[{ alignItems: "flex-end" }, no3yCardDivider(palette, true)]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss next steps"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() =>
          dismissNo3yNextSteps(scopeThreadRef(thread.environmentId, thread.threadId), offer)
        }
        style={({ pressed }) => ({
          minHeight: NO3Y_CONTROL_SIZE,
          justifyContent: "center",
          paddingHorizontal: 32,
          opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
        })}
      >
        <Text style={{ ...NO3Y_FONT.regular, fontSize: 15, color: palette.metaInk }}>Dismiss</Text>
      </Pressable>
    </View>
  );
}

/** An offer's steps and their Dismiss, for a card that holds other things too. */
export function No3yNextStepsSection(props: {
  readonly thread: OfferThread;
  readonly offer: ForkNextStepsOffer;
}) {
  const { themeAppearance } = useAppearancePreferences();
  return (
    <>
      <No3yNextStepRows {...props} />
      <DismissLine {...props} palette={flatGlassPalette(themeAppearance)} />
    </>
  );
}

export function No3yNextStepsCard(props: ComponentProps<typeof No3yNextStepsSection>) {
  const { themeAppearance } = useAppearancePreferences();
  return (
    <No3yGlassCard palette={flatGlassPalette(themeAppearance)}>
      <No3yNextStepsSection {...props} />
    </No3yGlassCard>
  );
}

/** The thread's latest offer the feed shows, under its row. */
export function No3yNextSteps(props: OfferThread) {
  const [offer] = useNo3yOffersShown(scopeThreadRef(props.environmentId, props.threadId));
  return offer === undefined ? null : <No3yNextStepsCard thread={props} offer={offer} />;
}
