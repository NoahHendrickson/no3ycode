/**
 * Everything in a project's chat that waits on the owner at once, as one card on the phone — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. The Mac's ForkNeedsYouCard in the app's
 * glass card.
 */
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import {
  type ForkNeedsYouCardLine,
  forkNeedsYouLineKey,
  forkNeedsYouOpenLine,
  type ForkThreadOffer,
  type PlacedForkNeedsYouCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import { type ReactNode, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useNowMinuteMs } from "../src/lib/clock";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { useMessages } from "gt-react-native";
import { flatGlassPalette, type FlatGlassPalette, NO3Y_CONTROL_SIZE } from "./flatGlassTheme";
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
import { No3yNextStepsSection } from "./No3yNextSteps";
import { statusAccessibilityLabel } from "./No3yStatusMark";
import { No3yThreadMark, useNo3yOpenThread, useNo3yThreadRead } from "./No3yThreadParts";
import { No3yAnsweringArea, No3yThreadRequestBody } from "./No3yThreadRequestBody";
import { type No3yFeedHost, readyCardsShown, useNo3yAnswering } from "./no3yTimelineCards";

/** Below the thread's bar, where an opened ask's line may scroll up to. */
const BAR_HEIGHT = 64;

type AskLine = Extract<ForkNeedsYouCardLine, { kind: "ask" }>;
type ReadyLine = Extract<ForkNeedsYouCardLine, { kind: "ready" }>;

/** Everything in the chat waiting on the owner at once: asks, oldest first, each answered in place
    under its line, then ready PRs. The next steps about a thread open under its line too. */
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
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const openKey = forkNeedsYouOpenLine(card.lines, chosen);
  const nowMs = useNowMinuteMs();
  const resolve = useMessages();
  const mergeAll = useMergeAll(card.mergeAll);
  const Card = props.flush === true ? No3yGlassCard : TranscriptCard;
  return (
    <No3yAnsweringArea answering={answering}>
      <Card palette={palette}>
        <CardHeader title={`${card.lines.length} need you`} palette={palette} />
        {card.lines.map((line) => {
          const key = forkNeedsYouLineKey(line);
          const disclosure = {
            open: openKey === key,
            onToggle: () => setChosen(openKey === key ? null : key),
            host,
            answering,
          };
          if (line.kind === "ready") {
            // The card holds the PR as its own ready card would, should checks run again.
            readyCardsShown.add(line.pr.url);
            return (
              <ReadyLineItem
                key={key}
                line={line}
                offersMerge={mergeAll.linesMerge}
                palette={palette}
                {...disclosure}
              />
            );
          }
          return (
            <AskLineItem
              key={key}
              line={line}
              waited={formatCompactRelativeTime(
                line.since,
                resolve,
                Math.max(nowMs, Date.parse(line.since)),
              )}
              {...disclosure}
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

/** Whether a line stands open, and what opening it takes. */
interface LineDisclosure {
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly host: No3yFeedHost | null;
  readonly answering: No3yAnswering | null;
}

/** Brings what the owner just opened under a line out from behind the composer. */
function useShowOpened({ open, onToggle, host, answering }: LineDisclosure) {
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
  return {
    section,
    toggle: () => {
      opening.current = !open;
      onToggle();
    },
    onOpenedLayout: (event: LayoutChangeEvent) => showOpened(event.nativeEvent.layout.height),
  };
}

/** A line's caret, which opens what waits under it. */
function LineCaret(props: {
  readonly label: string;
  readonly open: boolean;
  readonly onPress: () => void;
  readonly palette: FlatGlassPalette;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ expanded: props.open }}
      onPress={props.onPress}
      style={({ pressed }) => ({
        width: NO3Y_CONTROL_SIZE,
        height: NO3Y_CONTROL_SIZE,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <HugeIcon
        icon={props.open ? ArrowDown01Icon : ArrowRight01Icon}
        size={16}
        color={props.palette.faintInk}
      />
    </Pressable>
  );
}

/** What stands open under a line, ruled off from it. */
function LineSection(props: {
  readonly palette: FlatGlassPalette;
  readonly onLayout: (event: LayoutChangeEvent) => void;
  readonly children: ReactNode;
}) {
  return (
    <View onLayout={props.onLayout} style={no3yCardDivider(props.palette, true)}>
      {props.children}
    </View>
  );
}

/** The next steps about a line's thread. */
function LineSteps(props: {
  readonly offers: ReadonlyArray<ForkThreadOffer>;
  readonly palette: FlatGlassPalette;
  readonly onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { offers, ...section } = props;
  return offers.map(({ threadRef, offer }) => (
    <LineSection key={offer.id} {...section}>
      <No3yNextStepsSection thread={threadRef} offer={offer} />
    </LineSection>
  ));
}

function ReadyLineItem(
  props: LineDisclosure & {
    readonly line: ReadyLine;
    /** The card lets a ready line offer its own Merge. */
    readonly offersMerge: boolean;
    readonly palette: FlatGlassPalette;
  },
) {
  const { line, open, palette } = props;
  const { section, toggle, onOpenedLayout } = useShowOpened(props);
  return (
    <View ref={section}>
      <MergeLine
        line={line}
        now={false}
        stacked
        offersMerge={props.offersMerge}
        stepsOpen={open}
        toggle={
          line.offers.length === 0 ? null : (
            <LineCaret
              label={`Next steps for PR ${line.pr.number}`}
              open={open}
              onPress={toggle}
              palette={palette}
            />
          )
        }
        palette={palette}
      />
      {open ? <LineSteps offers={line.offers} palette={palette} onLayout={onOpenedLayout} /> : null}
    </View>
  );
}

function AskLineItem(props: LineDisclosure & { readonly line: AskLine; readonly waited: string }) {
  const { line, host, answering, open } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const openThread = useNo3yOpenThread();
  const { thread, status } = useNo3yThreadRead(line.threadRef);
  const title = thread?.title ?? "Thread";
  const { section, toggle, onOpenedLayout } = useShowOpened(props);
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
        <LineCaret
          label={`${line.request === "question" ? "Answer" : "Review"}: ${title}`}
          open={open}
          onPress={toggle}
          palette={palette}
        />
      </View>
      {request === null ? null : (
        <LineSection palette={palette} onLayout={onOpenedLayout}>
          <No3yThreadRequestBody {...request} kind={line.request} inStack />
        </LineSection>
      )}
      {open ? <LineSteps offers={line.offers} palette={palette} onLayout={onOpenedLayout} /> : null}
    </View>
  );
}
