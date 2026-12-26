/**
 * The live turn's one status line at the bottom of the no3y transcript — see
 * `.fork/customizations.yaml#no3y-mobile-redesign`: the bead ring, what the agent is doing now,
 * the turn's timer, and a chevron that opens the running tool group when there is one.
 */
import { toServerClock } from "@t3tools/client-runtime/clock";
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowUp01Icon from "@hugeicons/core-free-icons/ArrowUp01Icon";
import { useAtomValue } from "@effect/atom-react";
import {
  formatLiveThoughtPreview,
  type ThreadFeedStreamingTextSource,
} from "@t3tools/client-runtime/work-log/thread-feed";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Atom from "effect/reactivity/Atom";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useVisibleSecondClock } from "../src/features/threads/use-visible-second-clock";
import { environmentThreadDetails } from "../src/state/threads";
import { flatGlassPalette, NO3Y_FONT } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import { No3yBeadRing } from "./No3yBeadRing";
import { no3yTurnTimerLabel } from "./no3yLiveStatus";
import { NO3Y_FADE_IN } from "./no3yMotion";

const NO_STREAMING_TEXT = Atom.make<string | null>(null).pipe(
  Atom.withLabel("no3y-live-status-text:empty"),
);

/** The thought or reply the line previews as it streams; the feed's rows hold still through it. */
function useStreamingLabel(
  detailRef: ScopedThreadRef | null | undefined,
  source: ThreadFeedStreamingTextSource | undefined,
): string | null {
  const text = useAtomValue(
    detailRef == null || source === undefined
      ? NO_STREAMING_TEXT
      : source.type === "reasoning"
        ? environmentThreadDetails.reasoningTextAtom(detailRef, source.itemId)
        : environmentThreadDetails.assistantMessageTextAtom(detailRef, source.itemId),
  );
  return text === null ? null : formatLiveThoughtPreview(text) || null;
}

export function No3yLiveStatusLine(props: {
  readonly label: string;
  readonly environmentId: EnvironmentId;
  readonly detailRef?: ScopedThreadRef | null;
  /** Streams over `label` once it has text. */
  readonly streamingSource?: ThreadFeedStreamingTextSource | undefined;
  readonly startedAt: string | null;
  readonly minHeight: number;
  /** Present when the line stands for a tool group it can open. */
  readonly group?: { readonly expanded: boolean; readonly onToggle: () => void };
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const nowMs = toServerClock(props.environmentId, useVisibleSecondClock(props.startedAt !== null));
  const timer = props.startedAt === null ? null : no3yTurnTimerLabel(props.startedAt, nowMs);
  const label = useStreamingLabel(props.detailRef, props.streamingSource) ?? props.label;
  const content = (
    <>
      <No3yBeadRing color={palette.statusWorking} size={16} />
      <Text
        numberOfLines={1}
        style={{ flexShrink: 1, ...NO3Y_FONT.medium, fontSize: 15, color: palette.foreground }}
      >
        {label}
      </Text>
      {timer ? (
        <Text style={{ fontSize: 13, fontVariant: ["tabular-nums"], color: palette.metaInk }}>
          {timer}
        </Text>
      ) : null}
      <View style={{ flex: 1 }} />
      {props.group ? (
        <HugeIcon
          icon={props.group.expanded ? ArrowUp01Icon : ArrowDown01Icon}
          size={14}
          color={palette.quietInk}
        />
      ) : null}
    </>
  );
  const rowStyle = {
    minHeight: props.minHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 2,
  } as const;
  return props.group ? (
    <Animated.View entering={NO3Y_FADE_IN}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}${timer ? `, ${timer}` : ""}`}
        accessibilityState={{ expanded: props.group.expanded }}
        onPress={props.group.onToggle}
        style={({ pressed }) => [rowStyle, { opacity: pressed ? 0.6 : 1 }]}
      >
        {content}
      </Pressable>
    </Animated.View>
  ) : (
    <Animated.View
      entering={NO3Y_FADE_IN}
      accessible
      accessibilityLabel={`${label}${timer ? `, ${timer}` : ""}`}
      style={rowStyle}
    >
      {content}
    </Animated.View>
  );
}
