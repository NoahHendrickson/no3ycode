/**
 * A thread's question or approval, answered in its project's chat on the phone, and everything that
 * waits on the owner at once as one "needs you" card — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. The Mac's ForkThreadRequestCard and
 * ForkNeedsYouCard in the app's glass cards.
 */
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { useAtomValue } from "@effect/atom-react";
import { useIsFocused } from "@react-navigation/native";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ForkRequestAnswer } from "@t3tools/client-runtime/fork-child-requests";
import type {
  ForkNeedsYouCardLine,
  PlacedForkNeedsYouCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { RuntimeRequestId } from "@t3tools/contracts";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  type TextInputInstance,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text, AppTextInput as TextInput } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { PendingApprovalCard } from "../src/features/threads/PendingApprovalCard";
import { useNowMinuteMs } from "../src/lib/clock";
import { relativeTime } from "../src/lib/time";
import { ThreadPrDemandProvider } from "../src/state/thread-pr-demand";
import { environmentThreadShells } from "../src/state/threads";
import { flatGlassPalette, NO3Y_CONTROL_SIZE, NO3Y_FONT } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import type { No3yAnswering } from "./no3yAnsweringHold";
import {
  useNo3yChildApproval,
  useNo3yChildQuestion,
  useNo3yGivenAnswers,
  useNo3yRequestPending,
} from "./no3yChildRequests";
import { no3yCardDivider, No3yGlassCard } from "./No3yGlassCard";
import { claimNo3yKeyboard } from "./no3yKeyboardOwner";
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
import { No3yPillButton } from "./No3yPillButton";
import { no3yInk, No3yQuestionOptions } from "./No3yQuestionOptions";
import { no3yQuestionFooter } from "./no3yQuestionPaging";
import { statusAccessibilityLabel } from "./No3yStatusMark";
import {
  No3yHookRow,
  No3yThreadMark,
  useNo3yOpenThread,
  useNo3yThreadRead,
} from "./No3yThreadParts";
import type { No3yThreadRequest } from "./no3yThreadRows";
import {
  type No3yFeedHost,
  readyCardsShown,
  useNo3yAnswering,
  useNo3yTimelineCards,
} from "./no3yTimelineCards";
import { NO3Y_TRANSCRIPT_GAP, type No3yRowGap } from "./no3yTranscriptSpacing";

function usePalette() {
  const { themeAppearance } = useAppearancePreferences();
  return { palette: flatGlassPalette(themeAppearance), ink: no3yInk(themeAppearance) };
}

interface RequestProps {
  readonly host: No3yFeedHost;
  readonly answering: No3yAnswering;
  readonly thread: EnvironmentThreadShell;
  readonly requestId: RuntimeRequestId;
}

/** What holds still while the owner's finger is on it, and between taps. */
function AnsweringArea(props: {
  readonly answering: No3yAnswering | null;
  readonly children: ReactNode;
}) {
  const { answering } = props;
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

/** The row of the feed a thread's question or approval stands in: its card while it is open, the
    question and its answer after; the "needs you" card when that stands here. */
export function No3yRequestRow(props: {
  readonly listId: string;
  readonly request: No3yThreadRequest;
  readonly room: No3yRowGap["room"];
}) {
  const { request, listId } = props;
  const { palette } = usePalette();
  const focused = useIsFocused();
  const { host, answering } = useNo3yAnswering(listId);
  const { needsYou } = useNo3yTimelineCards();
  const threadRef = scopeThreadRef(request.thread.environmentId, request.thread.threadId);
  const thread = useAtomValue(environmentThreadShells.quietThreadShellAtom(threadRef));
  const room = { paddingTop: props.room?.above ?? 8, paddingBottom: props.room?.below ?? 8 };
  const row = (
    <View style={{ paddingBottom: props.room?.below === 0 ? 0 : NO3Y_TRANSCRIPT_GAP }}>
      <No3yHookRow threadRef={threadRef} fallbackTitle={request.fallbackTitle} palette={palette} />
    </View>
  );
  const content = () => {
    if (needsYou?.anchor.kind === "report" && needsYou.anchor.reportKey === request.reportKey) {
      return (
        <View style={room}>
          <No3yNeedsYouCard listId={listId} card={needsYou} flush />
        </View>
      );
    }
    if (thread === null || host === null || answering === null) return row;
    // The question waits in the "needs you" card, so this is the thread's row.
    const stacked = needsYou?.lines.some(
      (line) =>
        line.kind === "ask" &&
        line.requestId === request.requestId &&
        line.threadRef.threadId === thread.id,
    );
    if (stacked === true) return row;
    const answered = (
      <AnsweredRequest
        host={host}
        thread={thread}
        request={request}
        room={room}
        fallback={request.launchedHere ? null : row}
      />
    );
    return request.requestId !== null && thread.source.pendingRuntimeRequest != null ? (
      <OpenRequest
        host={host}
        answering={answering}
        thread={thread}
        requestId={request.requestId}
        kind={request.kind}
        room={room}
        answered={answered}
      />
    ) : (
      answered
    );
  };
  return <ThreadPrDemandProvider visible={focused}>{content()}</ThreadPrDemandProvider>;
}

type Room = { readonly paddingTop: number; readonly paddingBottom: number };

/** The thread's row over its card, its arm turned down onto it. */
function RequestFrame(props: {
  readonly thread: EnvironmentThreadShell;
  readonly room: Room;
  readonly children: ReactNode;
}) {
  const { palette } = usePalette();
  return (
    <View style={props.room}>
      {/* Set in from the card's edge, so the arm drops onto the card rather than its corner. */}
      <View style={{ paddingLeft: 16 }}>
        <No3yHookRow
          arm="down"
          threadRef={scopeThreadRef(props.thread.environmentId, props.thread.id)}
          fallbackTitle={null}
          palette={palette}
        />
      </View>
      {props.children}
    </View>
  );
}

/** The open request; `answered` once the thread no longer waits on it, another still open. */
function OpenRequest(
  props: RequestProps & {
    readonly kind: "question" | "approval";
    readonly room: Room;
    readonly answered: ReactNode;
  },
) {
  const { thread, kind, room, answered, ...request } = props;
  if (useNo3yRequestPending(thread, request.requestId) === false) return answered;
  return (
    <RequestFrame thread={thread} room={room}>
      <AnsweringArea answering={request.answering}>
        {kind === "question" ? (
          <ThreadQuestion thread={thread} {...request} />
        ) : (
          <ThreadApproval thread={thread} {...request} />
        )}
      </AnsweringArea>
    </RequestFrame>
  );
}

/** A settled request: each question, then the owner's answer; `fallback` when none is known. */
function AnsweredRequest(props: {
  readonly host: No3yFeedHost;
  readonly thread: EnvironmentThreadShell;
  readonly request: No3yThreadRequest;
  readonly room: Room;
  readonly fallback: ReactNode;
}) {
  const { palette } = usePalette();
  const answers = useNo3yGivenAnswers(props.host, props.thread, props.request);
  if (answers === "loading") return null;
  if (answers === null) return props.fallback;
  return (
    <RequestFrame thread={props.thread} room={props.room}>
      <No3yGlassCard palette={palette}>
        {answers.map((entry: ForkRequestAnswer, index) => (
          <View
            key={entry.question}
            style={[{ gap: 6, padding: CARD_PADDING }, no3yCardDivider(palette, index > 0)]}
          >
            <Text style={{ ...NO3Y_FONT.regular, fontSize: 14, color: palette.metaInk }}>
              {entry.question}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ height: 20, justifyContent: "center" }}>
                <HugeIcon icon={Tick02Icon} size={16} color={palette.foreground} />
              </View>
              <Text style={{ flex: 1, ...CARD_LINE, color: palette.foreground }}>
                {entry.answer}
              </Text>
            </View>
          </View>
        ))}
      </No3yGlassCard>
    </RequestFrame>
  );
}

/** A thread's question with its options, an answer of the owner's own, and the way to the thread.
    While it loads the thread's row stands alone. */
function ThreadQuestion(props: RequestProps & { readonly inStack?: boolean }) {
  const { host, answering, thread, requestId } = props;
  const { palette, ink } = usePalette();
  const openThread = useNo3yOpenThread();
  const screenFocused = useIsFocused();
  const body = useRef<ViewInstance>(null);
  const controls = useNo3yChildQuestion(host, thread, requestId, answering.sending);
  if (controls === null) return null;
  const { question, index, count } = controls;
  const footer = no3yQuestionFooter(index, count);
  const muted = { ...NO3Y_FONT.medium, fontSize: 14, color: palette.metaInk } as const;
  const advance = () => {
    if (footer.primary === "next") controls.setIndex(index + 1);
    else void controls.submit();
  };
  const card = (
    <View ref={body} style={{ padding: CARD_PADDING, gap: 14 }}>
      {count > 1 || controls.dismissible ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ flex: 1, ...muted, fontVariant: ["tabular-nums"] }}>
            {count > 1 ? `Questions ${index + 1}/${count}` : "Question"}
          </Text>
          {controls.dismissible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss question without answering"
              disabled={controls.responding}
              hitSlop={14}
              onPress={() => void controls.dismiss()}
              style={{ opacity: controls.responding ? 0.4 : 1 }}
            >
              <HugeIcon icon={Cancel01Icon} size={16} color={palette.quietInk} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {controls.stale ? (
        <Text style={{ ...NO3Y_FONT.regular, fontSize: 14, color: palette.metaInk }}>
          The provider process for this request is no longer available. Interrupt or restart the run
          to continue.
        </Text>
      ) : null}
      <No3yQuestionOptions
        palette={palette}
        question={question}
        draft={controls.draft}
        disabled={!controls.canAnswer}
        environmentId={thread.environmentId}
        threadId={thread.id}
        workspaceRoot={thread.worktreePath}
        onSelect={controls.select}
      />
      {question.allowCustomAnswer === false ? null : (
        <TypedAnswer
          // The thread's own screen edits the same draft, which the native text does not follow.
          key={`${requestId}:${question.id}:${screenFocused}`}
          value={controls.draft?.customAnswer ?? ""}
          disabled={!controls.canAnswer}
          last={footer.primary === "submit"}
          answering={answering}
          card={body}
          onChangeText={controls.type}
          onSubmit={advance}
        />
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {footer.previous ? (
          <No3yPillButton
            compact
            palette={palette}
            label="Previous"
            outline={ink(0.24)}
            onPress={() => controls.setIndex(index - 1)}
          />
        ) : null}
        <View style={{ flex: 1 }} />
        <No3yPillButton
          compact
          palette={palette}
          label="Open thread"
          accessibilityLabel={`Open thread: ${thread.title}`}
          outline={ink(0.24)}
          onPress={() => openThread(scopeThreadRef(thread.environmentId, thread.id))}
        />
        <No3yPillButton
          compact
          palette={palette}
          label={footer.primary === "next" ? "Next" : controls.responding ? "Sending" : "Submit"}
          primary={footer.primary === "submit"}
          outline={ink(0.24)}
          disabled={footer.primary === "submit" && !controls.canSubmit}
          onPress={advance}
        />
      </View>
    </View>
  );
  return props.inStack === true ? card : <No3yGlassCard palette={palette}>{card}</No3yGlassCard>;
}

/** Room between the card's end and the keyboard. */
const KEYBOARD_GAP = 12;

/** The owner's own answer, sent with Submit like the options. */
function TypedAnswer(props: {
  readonly value: string;
  readonly disabled: boolean;
  readonly last: boolean;
  readonly answering: No3yAnswering;
  readonly card: { readonly current: ViewInstance | null };
  readonly onChangeText: (text: string) => void;
  readonly onSubmit: () => void;
}) {
  const { answering, card } = props;
  const { palette, ink } = usePalette();
  const input = useRef<TextInputInstance>(null);
  // A controlled value makes Fabric rebuild the native text on every keystroke, which discards
  // iOS's pending autocorrection; the only outside write is a picked option clearing the draft.
  const [initialText] = useState(props.value);
  const nativeText = useRef(props.value);
  useEffect(() => {
    if (props.value !== "" || nativeText.current === "") return;
    nativeText.current = "";
    input.current?.clear();
  }, [props.value]);
  const [focused, setFocused] = useState(false);
  // An unmounted input never blurs, so the cleanup ends its typing.
  useEffect(() => {
    if (!focused) return;
    const clearKeyboard = () => {
      const top = Keyboard.metrics()?.screenY;
      if (top === undefined) return;
      card.current?.measureInWindow((_x, y, _width, height) => {
        const covered = y + height + KEYBOARD_GAP - top;
        if (covered > 0) answering.reveal(covered);
      });
    };
    clearKeyboard();
    const shown = Keyboard.addListener("keyboardDidShow", clearKeyboard);
    return () => {
      shown.remove();
      answering.typing(false);
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the hold is the row's, whichever render made its handle
  }, [focused]);
  return (
    <TextInput
      ref={input}
      accessibilityLabel="Your own answer"
      defaultValue={initialText}
      editable={!props.disabled}
      placeholder="Or type your own answer"
      returnKeyType={props.last ? "send" : "next"}
      onChangeText={(text) => {
        nativeText.current = text;
        // A tap on another card took the hold. A correction committed on blur must not take it back.
        if (input.current?.isFocused()) answering.typing(true);
        props.onChangeText(text);
      }}
      onSubmitEditing={props.onSubmit}
      onFocus={() => {
        // The composer stays at rest under the keyboard.
        claimNo3yKeyboard("other");
        answering.typing(true);
        setFocused(true);
      }}
      onBlur={() => setFocused(false)}
      style={{
        ...NO3Y_FONT.regular,
        minHeight: NO3Y_CONTROL_SIZE,
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: ink(0.12),
        backgroundColor: ink(0.04),
        fontSize: 15,
        color: palette.foreground,
        opacity: props.disabled ? 0.5 : 1,
      }}
    />
  );
}

/** A thread's approval, decided as in the thread itself. */
function ThreadApproval(props: RequestProps & { readonly inStack?: boolean }) {
  const { palette } = usePalette();
  const controls = useNo3yChildApproval(
    props.host,
    props.thread,
    props.requestId,
    props.answering.sending,
  );
  if (controls === null) return null;
  const card = (
    <PendingApprovalCard
      no3yBare
      canOperateThread={controls.canOperate}
      approval={controls.approval}
      respondingApprovalId={controls.responding ? controls.approval.requestId : null}
      onRespond={(_requestId, decision) => controls.decide(decision)}
    />
  );
  return props.inStack === true ? card : <No3yGlassCard palette={palette}>{card}</No3yGlassCard>;
}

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
  const { palette } = usePalette();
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
  const mergeAll = useMergeAll(card.mergeAll);
  const Card = props.flush === true ? No3yGlassCard : TranscriptCard;
  return (
    <AnsweringArea answering={answering}>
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
              waited={relativeTime(line.since, Math.max(nowMs, Date.parse(line.since)))}
              host={host}
              answering={answering}
            />
          );
        })}
        {card.mergeAll === null ? null : (
          <MergeAllFooter lines={card.mergeAll} mergeAll={mergeAll} palette={palette} />
        )}
      </Card>
    </AnsweringArea>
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
  const { palette } = usePalette();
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
          {line.request === "question" ? (
            <ThreadQuestion {...request} inStack />
          ) : (
            <ThreadApproval {...request} inStack />
          )}
        </View>
      )}
    </View>
  );
}
