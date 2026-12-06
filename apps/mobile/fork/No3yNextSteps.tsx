/**
 * One-click next steps on the phone — see `.fork/customizations.yaml#fork-next-steps`. The Mac's
 * ForkNextSteps: the agent's own offer sits under its reply, a thread's offer under that thread's
 * row in its project's chat. A tap sends the step as the owner's message to the agent that
 * offered it; a risky one asks in an alert first.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { forkConfirmLabel } from "@t3tools/client-runtime/fork-next-steps";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ForkNextStepsOffer,
  type RunId,
  type ThreadId,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import * as Dialog from "../src/components/ui/Dialog";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentScope } from "../src/state/session";
import { environmentThreadShells } from "../src/state/threads";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { No3yGlassCard, no3yCardDivider } from "./No3yGlassCard";
import { tellNo3yThread } from "./no3yTellThread";

/** How long a sent step reads "Sent" while the thread's shell catches up and closes the offer. */
const SENT_MS = 5_000;
const BUTTON_HEIGHT = 36;

/** The step sent from each offer, by its place: outside the cards, since the feed remounts its
    rows and an offer can show in two threads. */
const sentStepsAtom = Atom.make<Readonly<Record<string, number>>>({}).pipe(
  Atom.keepAlive,
  Atom.withLabel("no3y-next-steps:sent"),
);

function forgetSentStep(offerId: string) {
  appAtomRegistry.update(sentStepsAtom, (sent) =>
    Object.fromEntries(Object.entries(sent).filter(([id]) => id !== offerId)),
  );
}

type OfferThread = { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };

function openOffer(thread: OfferThread): ForkNextStepsOffer | undefined {
  return appAtomRegistry.get(
    environmentThreadShells.threadShellAtom(scopeThreadRef(thread.environmentId, thread.threadId)),
  )?.source.forkNextSteps;
}

async function sendStep(thread: OfferThread, offer: ForkNextStepsOffer, index: number) {
  // Read here, not from the render: two taps can land before the first one draws, and the offer
  // can close while its alert is up.
  if (appAtomRegistry.get(sentStepsAtom)[offer.id] !== undefined) return;
  if (openOffer(thread)?.id !== offer.id) return;
  appAtomRegistry.update(sentStepsAtom, (sent) => ({ ...sent, [offer.id]: index }));
  if (await tellNo3yThread(thread, offer.steps[index]!.label)) {
    setTimeout(() => forgetSentStep(offer.id), SENT_MS);
    return;
  }
  forgetSentStep(offer.id);
  Dialog.alert("Could not send that step", "Try again, or type it in the composer.");
}

function StepButton(props: {
  readonly palette: FlatGlassPalette;
  readonly label: string;
  readonly step: string;
  readonly primary: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  const { palette } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${props.label}: ${props.step}`}
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      hitSlop={4}
      onPress={props.onPress}
      style={({ pressed }) => ({
        alignSelf: "flex-end",
        height: BUTTON_HEIGHT,
        minWidth: 88,
        paddingHorizontal: 16,
        borderRadius: BUTTON_HEIGHT / 2,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: props.primary ? 0 : StyleSheet.hairlineWidth,
        borderColor: palette.faintInk,
        backgroundColor: props.primary ? palette.primaryFill : "transparent",
        opacity: props.disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Text
        numberOfLines={1}
        style={{
          ...NO3Y_FONT.medium,
          fontSize: 15,
          color: props.primary ? palette.primaryInk : palette.foreground,
        }}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

function NextStepsCard(props: {
  readonly thread: OfferThread;
  readonly offer: ForkNextStepsOffer;
}) {
  const { offer, thread } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const canSend = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const sent = useAtomValue(sentStepsAtom, (steps) => steps[offer.id]);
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
      onConfirm: () => void sendStep(thread, offer, index),
    });
  };
  return (
    <No3yGlassCard palette={palette}>
      {offer.steps.map((step, index) => (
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
          <StepButton
            palette={palette}
            label={sent === index ? "Sent" : step.button}
            step={step.label}
            primary={index === 0}
            disabled={!canSend || sent !== undefined}
            onPress={() => pick(index)}
          />
        </View>
      ))}
    </No3yGlassCard>
  );
}

/** The thread's open offer; with `runId`, only where that turn made it. */
export function No3yNextSteps(props: OfferThread & { readonly runId?: RunId | null }) {
  const offer = useAtomValue(
    environmentThreadShells.threadShellAtom(scopeThreadRef(props.environmentId, props.threadId)),
    (shell) => shell?.source.forkNextSteps,
  );
  if (offer === undefined) return null;
  if (props.runId !== undefined && offer.runId !== props.runId) return null;
  return <NextStepsCard thread={props} offer={offer} />;
}
