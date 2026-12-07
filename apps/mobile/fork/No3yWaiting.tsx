/**
 * Keeps an unanswered card in reach on the phone once the chat has moved on, like the Mac's ForkWaiting
 * (`.fork/customizations.yaml#fork-next-steps`).
 */
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { dismissForkOffer } from "@t3tools/client-runtime/fork-next-steps";
import {
  createForkWaitingAtom,
  forkWaitingAtEnd,
  type ForkWaitingItem,
  forkWaitingLabel,
  forkWaitingOpenedAtom,
} from "@t3tools/client-runtime/fork-waiting";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ForkNextStepsOffer,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";

import { AppText as Text } from "../src/components/ui/AppText";
import * as Dialog from "../src/components/ui/Dialog";
import { useSoftKeyboardShowing } from "../src/features/keyboard/useSoftKeyboardShowing";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentScope } from "../src/state/session";
import { environmentThreadShells, threadEnvironment } from "../src/state/threads";
import { useQuietThreadStructure } from "../src/state/use-thread-detail";
import { flatGlassPalette, type FlatGlassPalette, NO3Y_CONTROL_SIZE } from "./flatGlassTheme";
import { HugeIcon, type HugeIconData } from "./HugeIcon";
import { no3yCardDivider } from "./No3yGlassCard";
import { NO3Y_PANEL_MARGIN, No3yGlassLayer } from "./No3yGlass";
import { CARD_LINE, CARD_PADDING } from "./No3yMergeCards";
import { NO3Y_GLASS_RISE_IN, NO3Y_LAYOUT } from "./no3yMotion";
import { No3yNextStepRows } from "./No3yNextSteps";
import { No3yPillButton } from "./No3yPillButton";
import { useNo3yOpenThread } from "./No3yThreadParts";

const RADIUS = 22;

const waitingAtom = createForkWaitingAtom(environmentThreadShells);
const NOTHING_ATOM = Atom.make<ReadonlyArray<ForkWaitingItem>>([]);

export interface No3yWaitingPill {
  readonly label: string;
  readonly onPress: () => void;
}

/** The pill, once the chat no longer ends with what waits and while the card isn't showing. */
export function useNo3yWaitingPill(threadRef: ScopedThreadRef | null): No3yWaitingPill | null {
  const items = useAtomValue(threadRef === null ? NOTHING_ATOM : waitingAtom(threadRef));
  const openedAtom = forkWaitingOpenedAtom(threadRef === null ? "" : scopedThreadKey(threadRef));
  const opened = useAtomValue(openedAtom);
  const setOpened = useAtomSet(openedAtom);
  const typing = useSoftKeyboardShowing();
  const openThread = useNo3yOpenThread();
  const runs = useQuietThreadStructure(items.length === 0 ? null : threadRef)?.projection.runs;
  if (
    runs === undefined ||
    forkWaitingAtEnd(items, runs) ||
    (!typing && items.some((item) => opened.has(item.id)))
  ) {
    return null;
  }
  const [only] = items;
  return {
    label: forkWaitingLabel(items),
    onPress: () => {
      // React Native's own dismiss leaves the native composer focused.
      void KeyboardController.dismiss();
      // A card with one button would only open the thread.
      if (items.length === 1 && only !== undefined && only.kind !== "offer") {
        openThread(only.threadRef);
      } else setOpened(new Set(items.map((item) => item.id)));
    },
  };
}

/** Puts an offer away for good, on every device. No toast here to undo it from, so it asks first. */
function dismiss({ environmentId, threadId }: ScopedThreadRef, offer: ForkNextStepsOffer) {
  Dialog.confirm({
    title: "Dismiss these next steps?",
    message: offer.steps.map((step) => step.label).join("\n"),
    confirmText: "Dismiss",
    destructive: true,
    onConfirm: () =>
      void dismissForkOffer(offer.id, {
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
      }),
  });
}

function IconButton(props: {
  readonly icon: HugeIconData;
  readonly label: string;
  readonly palette: FlatGlassPalette;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      style={({ pressed }) => ({
        width: NO3Y_CONTROL_SIZE,
        height: NO3Y_CONTROL_SIZE,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <HugeIcon icon={props.icon} size={16} color={props.palette.quietInk} />
    </Pressable>
  );
}

function WaitingSection(props: {
  readonly item: ForkWaitingItem;
  readonly divider: boolean;
  readonly palette: FlatGlassPalette;
  /** Set when it is the only section, whose header is then the whole card's. */
  readonly onMinimize: (() => void) | undefined;
}) {
  const { item, palette } = props;
  const openThread = useNo3yOpenThread();
  const threadTitle = useAtomValue(
    environmentThreadShells.quietThreadShellAtom(item.threadRef),
    (shell) => shell?.title ?? "Thread",
  );
  const canDismiss = useEnvironmentScope(
    item.threadRef.environmentId,
    AuthOrchestrationOperateScope,
  );
  const open = () => openThread(item.threadRef);
  const action = item.kind === "question" ? "Answer" : "Review";
  return (
    <View style={no3yCardDivider(palette, props.divider)}>
      <View
        style={{
          minHeight: NO3Y_CONTROL_SIZE,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 16,
          paddingRight: 4,
        }}
      >
        <Pressable
          accessibilityRole={item.own ? "header" : "button"}
          disabled={item.own}
          onPress={open}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: NO3Y_CONTROL_SIZE,
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text numberOfLines={1} style={{ ...CARD_LINE, color: palette.metaInk }}>
            {item.own ? "Still open" : threadTitle}
          </Text>
        </Pressable>
        {props.onMinimize === undefined ? null : (
          <IconButton
            icon={ArrowDown01Icon}
            label="Minimize"
            palette={palette}
            onPress={props.onMinimize}
          />
        )}
        {item.kind !== "offer" ? (
          <View style={{ paddingRight: CARD_PADDING - 2 }}>
            <No3yPillButton
              compact
              palette={palette}
              label={action}
              accessibilityLabel={`${action}: ${threadTitle}`}
              outline={palette.faintInk}
              onPress={open}
            />
          </View>
        ) : canDismiss ? (
          <IconButton
            icon={Cancel01Icon}
            label="Dismiss next steps"
            palette={palette}
            onPress={() => dismiss(item.threadRef, item.offer)}
          />
        ) : null}
      </View>
      {item.kind === "offer" ? (
        <View style={no3yCardDivider(palette, true)}>
          <No3yNextStepRows thread={item.threadRef} offer={item.offer} />
        </View>
      ) : null}
    </View>
  );
}

/** The open card, above the composer. With the keyboard up there is no room, so the pill stands in. */
export function No3yWaitingCard(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const window = useWindowDimensions();
  const items = useAtomValue(waitingAtom(threadRef));
  const openedAtom = forkWaitingOpenedAtom(scopedThreadKey(threadRef));
  const opened = useAtomValue(openedAtom);
  const setOpened = useAtomSet(openedAtom);
  const typing = useSoftKeyboardShowing();
  if (typing || !items.some((item) => opened.has(item.id))) return null;
  const onMinimize = () => setOpened(new Set<string>());
  const several = items.length > 1;
  return (
    <Animated.View
      entering={NO3Y_GLASS_RISE_IN}
      layout={NO3Y_LAYOUT}
      style={{ ...NO3Y_PANEL_MARGIN, borderRadius: RADIUS, overflow: "hidden" }}
    >
      <No3yGlassLayer radius={RADIUS} />
      {several ? (
        <View
          style={{
            minHeight: NO3Y_CONTROL_SIZE,
            flexDirection: "row",
            alignItems: "center",
            paddingLeft: 16,
            paddingRight: 4,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ flex: 1, ...CARD_LINE, color: palette.foreground }}
          >
            {forkWaitingLabel(items)}
          </Text>
          <IconButton
            icon={ArrowDown01Icon}
            label="Minimize"
            palette={palette}
            onPress={onMinimize}
          />
        </View>
      ) : null}
      <ScrollView
        style={{ maxHeight: window.height * 0.36 }}
        bounces={false}
        keyboardShouldPersistTaps="handled"
      >
        {items.map((item, index) => (
          <WaitingSection
            key={item.id}
            item={item}
            divider={several || index > 0}
            palette={palette}
            onMinimize={several ? undefined : onMinimize}
          />
        ))}
      </ScrollView>
    </Animated.View>
  );
}
