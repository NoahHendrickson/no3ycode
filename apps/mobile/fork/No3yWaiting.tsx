/**
 * Keeps an unanswered card in reach on the phone once the chat has moved on, like the Mac's ForkWaiting
 * (`.fork/customizations.yaml#fork-next-steps`).
 */
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import {
  createForkWaitingAtom,
  forkWaitingAtEnd,
  type ForkWaiting,
  type ForkWaitingItem,
  forkWaitingLabel,
} from "@t3tools/client-runtime/fork-waiting";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Atom from "effect/reactivity/Atom";
import type { ReactNode } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useMessageTimeFormatter } from "../src/features/threads/useMessageTimeFormatter";
import { useEnvironmentScope } from "../src/state/session";
import { environmentThreadShells } from "../src/state/threads";
import { useQuietThreadStructure } from "../src/state/use-thread-detail";
import { flatGlassPalette, type FlatGlassPalette, NO3Y_CONTROL_SIZE } from "./flatGlassTheme";
import { HugeIcon, type HugeIconData } from "./HugeIcon";
import { no3yCardDivider } from "./No3yGlassCard";
import { NO3Y_PANEL_MARGIN, No3yGlassLayer } from "./No3yGlass";
import { CARD_LINE, CARD_PADDING } from "./No3yMergeCards";
import { NO3Y_GLASS_RISE_IN, NO3Y_LAYOUT } from "./no3yMotion";
import { dismissNo3yNextSteps, No3yNextStepRows } from "./No3yNextSteps";
import { No3yPillButton } from "./No3yPillButton";
import { useNo3yOpenThread } from "./No3yThreadParts";
import { no3yCardVisibility } from "./no3yTimelineCards";

const RADIUS = 22;

const waitingAtom = createForkWaitingAtom(environmentThreadShells, no3yCardVisibility);
const NOTHING_ATOM = Atom.writable(
  (): ForkWaiting => ({ items: [], open: false }),
  (_context, _open: boolean) => {},
);

export type No3yWaiting =
  | {
      readonly kind: "pill";
      readonly label: string;
      readonly isNextStep: boolean;
      readonly onPress: () => void;
    }
  | {
      readonly kind: "card";
      readonly items: ReadonlyArray<ForkWaitingItem>;
      readonly onMinimize: () => void;
    };

/**
 * The pill once the chat no longer ends with what waits, or the card it opens. With the keyboard up
 * there is no room for the card, so the pill stands in.
 */
export function useNo3yWaiting(input: {
  readonly threadRef: ScopedThreadRef | null;
  readonly keyboardVisible: boolean;
  /** The conversation's own question or approval needs the card's room; an open card returns after. */
  readonly blocked: boolean;
}): No3yWaiting | null {
  const { threadRef } = input;
  const atom = threadRef === null ? NOTHING_ATOM : waitingAtom(threadRef);
  const { items, open } = useAtomValue(atom);
  const setOpen = useAtomSet(atom);
  const openThread = useNo3yOpenThread();
  const runs = useQuietThreadStructure(items.length === 0 ? null : threadRef)?.projection.runs;
  if (input.blocked) return null;
  if (open && !input.keyboardVisible) {
    return { kind: "card", items, onMinimize: () => setOpen(false) };
  }
  if (runs === undefined || forkWaitingAtEnd(items, runs)) return null;
  const [only] = items;
  return {
    kind: "pill",
    label: forkWaitingLabel(items),
    isNextStep: items.length === 1 && only?.kind === "offer",
    onPress: () => {
      // React Native's own dismiss leaves the native composer focused.
      void KeyboardController.dismiss();
      // A card with one button would only open the thread.
      if (items.length === 1 && only !== undefined && only.kind !== "offer") {
        openThread(only.threadRef);
      } else setOpen(true);
    },
  };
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

function WaitingHeader(props: {
  readonly palette: FlatGlassPalette;
  readonly title: ReactNode;
  readonly onMinimize: (() => void) | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <View
      style={{
        minHeight: NO3Y_CONTROL_SIZE,
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 16,
        paddingRight: 4,
      }}
    >
      {props.title}
      {props.onMinimize === undefined ? null : (
        <IconButton
          icon={ArrowDown01Icon}
          label="Minimize"
          palette={props.palette}
          onPress={props.onMinimize}
        />
      )}
      {props.children}
    </View>
  );
}

function WaitingSection(props: {
  readonly item: ForkWaitingItem;
  readonly palette: FlatGlassPalette;
  /** Set when it is the only section, whose header is then the whole card's. */
  readonly onMinimize: (() => void) | undefined;
}) {
  const { item, palette } = props;
  const openThread = useNo3yOpenThread();
  const formatTime = useMessageTimeFormatter();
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
  const ownTitle = item.since === null ? "Still open" : `Still open from ${formatTime(item.since)}`;
  return (
    <View style={no3yCardDivider(palette, props.onMinimize === undefined)}>
      <WaitingHeader
        palette={palette}
        onMinimize={props.onMinimize}
        title={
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
              {item.own ? ownTitle : threadTitle}
            </Text>
          </Pressable>
        }
      >
        {item.kind !== "offer" ? (
          <View style={{ paddingRight: CARD_PADDING - 2 }}>
            <No3yPillButton
              compact
              palette={palette}
              label={action}
              accessibilityLabel={`${action}: ${threadTitle}`}
              onPress={open}
            />
          </View>
        ) : canDismiss ? (
          <IconButton
            icon={Cancel01Icon}
            label="Dismiss next steps"
            palette={palette}
            onPress={() => dismissNo3yNextSteps(item.threadRef, item.offer)}
          />
        ) : null}
      </WaitingHeader>
      {item.kind === "offer" ? (
        <View style={no3yCardDivider(palette, true)}>
          <No3yNextStepRows thread={item.threadRef} offer={item.offer} />
        </View>
      ) : null}
    </View>
  );
}

/** The open card, above the composer. */
export function No3yWaitingCard(props: {
  readonly items: ReadonlyArray<ForkWaitingItem>;
  readonly onMinimize: () => void;
}) {
  const { items, onMinimize } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const window = useWindowDimensions();
  const several = items.length > 1;
  return (
    <Animated.View
      entering={NO3Y_GLASS_RISE_IN}
      layout={NO3Y_LAYOUT}
      style={{ ...NO3Y_PANEL_MARGIN, borderRadius: RADIUS, overflow: "hidden" }}
    >
      <No3yGlassLayer radius={RADIUS} />
      {several ? (
        <WaitingHeader
          palette={palette}
          onMinimize={onMinimize}
          title={
            <Text
              accessibilityRole="header"
              style={{ flex: 1, ...CARD_LINE, color: palette.foreground }}
            >
              {forkWaitingLabel(items)}
            </Text>
          }
        />
      ) : null}
      <ScrollView
        style={{ maxHeight: window.height * 0.36 }}
        bounces={false}
        keyboardShouldPersistTaps="handled"
      >
        {items.map((item) => (
          <WaitingSection
            key={item.id}
            item={item}
            palette={palette}
            onMinimize={several ? undefined : onMinimize}
          />
        ))}
      </ScrollView>
    </Animated.View>
  );
}
