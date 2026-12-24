/**
 * Everything in a project's chat that waits on the owner at once, as one card on the phone — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. The Mac's ForkNeedsYouCard in the app's
 * glass card.
 */
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type {
  ForkNeedsYouCardLine,
  PlacedForkNeedsYouCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { useRef, useState } from "react";
import { Pressable, useWindowDimensions, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useNowMinuteMs } from "../src/lib/clock";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { useMessages } from "gt-react-native";
import { flatGlassPalette, NO3Y_CONTROL_SIZE } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import type { No3yAnswering } from "./no3yAnsweringHold";
import { no3yCardDivider, No3yGlassCard } from "./No3yGlassCard";
import {
  CARD_LINE,
  CARD_NOTE,
  CARD_PADDING,
  CardHeader,
  MergeAllFooter,
  MergeLine,
  TranscriptCard,
  useMergeAll,
} from "./No3yMergeCards";
import { statusAccessibilityLabel } from "./No3yStatusMark";
import { No3yThreadMark, useNo3yOpenThread, useNo3yThreadRead } from "./No3yThreadParts";
import { No3yAnsweringArea, No3yThreadRequestBody } from "./No3yThreadRequestBody";
import { type No3yFeedHost, readyCardsShown, useNo3yAnswering } from "./no3yTimelineCards";

/** Below the thread's bar, where an opened ask's line may scroll up to. */
const BAR_HEIGHT = 64;

type AskLine = Extract<ForkNeedsYouCardLine, { kind: "ask" }>;

// A thread that asks while its PR is ready has a line of each kind.
const lineKey = (line: ForkNeedsYouCardLine) => `${line.kind}:${scopedThreadKey(line.threadRef)}`;

/** Everything in the chat waiting on the owner at once: asks, oldest first, each answered in place
    under its line, then ready PRs. */
export function No3yNeedsYouCard(props: {
  readonly listId: string;
  readonly card: PlacedForkNeedsYouCard;
  /** Its row leaves the room around it. */
  readonly flush?: boolean;
}) {
  const { card } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const { host, answering } = useNo3yAnswering(props.listId);
  const asks = card.lines.filter((line): line is AskLine => line.kind === "ask");
  // The owner's pick (null: folded by hand); until then, or once it is answered, the oldest ask.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const oldest = asks[0] === undefined ? null : lineKey(asks[0]);
  const open =
    chosen === undefined || (chosen !== null && !asks.some((line) => lineKey(line) === chosen))
      ? oldest
      : chosen;
  const nowMs = useNowMinuteMs();
  const resolve = useMessages();
  const mergeAll = useMergeAll(card.mergeAll);
  const Card = props.flush === true ? No3yGlassCard : TranscriptCard;
  return (
    <No3yAnsweringArea answering={answering}>
      <Card palette={palette}>
        <CardHeader title={`${card.lines.length} need you`} palette={palette} />
        {card.lines.map((line) => {
          const key = lineKey(line);
          if (line.kind === "ready") {
            // The card holds the PR as its own ready card would, should checks run again.
            readyCardsShown.add(line.pr.url);
            return (
              <MergeLine
                key={key}
                line={line}
                now={false}
                stacked
                offersMerge={mergeAll.linesMerge}
                palette={palette}
              />
            );
          }
          return (
            <AskLineItem
              key={key}
              line={line}
              open={open === key}
              onToggle={() => setChosen(open === key ? null : key)}
              waited={formatCompactRelativeTime(
                line.since,
                resolve,
                Math.max(nowMs, Date.parse(line.since)),
              )}
              host={host}
              answering={answering}
            />
          );
        })}
        {card.mergeAll === null ? null : (
          <MergeAllFooter lines={card.mergeAll} mergeAll={mergeAll} palette={palette} />
        )}
      </Card>
    </No3yAnsweringArea>
  );
}

function AskLineItem(props: {
  readonly line: AskLine;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly waited: string;
  readonly host: No3yFeedHost | null;
  readonly answering: No3yAnswering | null;
}) {
  const { line, host, answering, open } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const openThread = useNo3yOpenThread();
  const { thread, status } = useNo3yThreadRead(line.threadRef);
  const title = thread?.title ?? "Thread";
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const section = useRef<ViewInstance>(null);
  const opening = useRef(false);
  // The held feed would leave what the owner just opened behind the composer.
  const showOpened = (contentHeight: number) => {
    if (!opening.current || contentHeight < NO3Y_CONTROL_SIZE) return;
    opening.current = false;
    section.current?.measureInWindow((_x, y, _width, height) => {
      const bottom = window.height - (host?.composerInset.get() ?? 0);
      const covered = y + height + CARD_PADDING - bottom;
      const room = y - insets.top - BAR_HEIGHT;
      if (covered > 0 && room > 0) answering?.reveal(Math.min(covered, room));
    });
  };
  const request =
    !open || thread === null || host === null || answering === null
      ? null
      : { host, answering, thread, requestId: line.requestId };
  return (
    <View ref={section} style={no3yCardDivider(palette, true)}>
      <View
        style={{
          minHeight: NO3Y_CONTROL_SIZE,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: CARD_PADDING,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${statusAccessibilityLabel(status)}, ${props.waited}`}
          onPress={() => openThread(line.threadRef)}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: NO3Y_CONTROL_SIZE,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <No3yThreadMark
            environmentId={line.threadRef.environmentId}
            thread={thread}
            status={status}
            palette={palette}
          />
          <Text numberOfLines={1} style={{ flex: 1, ...CARD_LINE, color: palette.foreground }}>
            {title}
          </Text>
          <Text style={{ ...CARD_NOTE, color: palette.metaInk }}>{props.waited}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${line.request === "question" ? "Answer" : "Review"}: ${title}`}
          accessibilityState={{ expanded: open }}
          onPress={() => {
            opening.current = !open;
            props.onToggle();
          }}
          style={({ pressed }) => ({
            width: NO3Y_CONTROL_SIZE,
            height: NO3Y_CONTROL_SIZE,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <HugeIcon
            icon={open ? ArrowDown01Icon : ArrowRight01Icon}
            size={16}
            color={palette.faintInk}
          />
        </Pressable>
      </View>
      {request === null ? null : (
        <View
          onLayout={(event) => showOpened(event.nativeEvent.layout.height)}
          style={no3yCardDivider(palette, true)}
        >
          <No3yThreadRequestBody {...request} kind={line.request} inStack />
        </View>
      )}
    </View>
  );
}
