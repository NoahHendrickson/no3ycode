/**
 * The row of a project's chat a thread's question or approval stands in on the phone — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`. The Mac's ForkThreadRequestCard in the
 * app's glass cards.
 */
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ForkRequestAnswer } from "@t3tools/client-runtime/fork-child-requests";
import { forkRequestPlace } from "@t3tools/client-runtime/fork-timeline-cards";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { RuntimeRequestId } from "@t3tools/contracts/baseSchemas";
import type { ReactNode } from "react";
import { View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { environmentThreadShells } from "../src/state/threads";
import { flatGlassPalette, NO3Y_FONT } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import type { No3yAnswering } from "./no3yAnsweringHold";
import {
  useNo3yGivenAnswers,
  useNo3yRequestAskedAt,
  useNo3yRequestPending,
} from "./no3yChildRequests";
import { no3yCardDivider, No3yGlassCard } from "./No3yGlassCard";
import { CARD_LINE, CARD_PADDING } from "./No3yMergeCards";
import { No3yNeedsYouCard } from "./No3yNeedsYouCard";
import { No3yAnsweringArea, No3yThreadRequestBody } from "./No3yThreadRequestBody";
import { No3yHookRow } from "./No3yThreadParts";
import type { No3yThreadRequest } from "./no3yThreadRows";
import {
  type No3yFeedHost,
  useNo3yAnswering,
  useNo3yQuestionShown,
  useNo3yTimelineCards,
} from "./no3yTimelineCards";
import { NO3Y_TRANSCRIPT_GAP, type No3yRowGap } from "./no3yTranscriptSpacing";

interface RowProps {
  readonly listId: string;
  readonly request: No3yThreadRequest;
  readonly room: No3yRowGap["room"];
}

type Room = { readonly paddingTop: number; readonly paddingBottom: number };

const roomStyle = (room: RowProps["room"]): Room => ({
  paddingTop: room?.above ?? 8,
  paddingBottom: room?.below ?? 8,
});

/** The request's card while it is open, the question and its answer after; the "needs you" card
    when that stands here. */
export function No3yRequestRow(props: RowProps) {
  const { listId, request } = props;
  const { host, answering } = useNo3yAnswering(listId);
  const cards = useNo3yTimelineCards();
  const thread = useAtomValue(
    environmentThreadShells.quietThreadShellAtom(
      scopeThreadRef(request.thread.environmentId, request.thread.threadId),
    ),
  );
  const place = forkRequestPlace(cards, request, thread);
  if (place === "needs-you" && cards.needsYou !== null) {
    return (
      <View style={roomStyle(props.room)}>
        <No3yNeedsYouCard listId={listId} card={cards.needsYou} flush />
      </View>
    );
  }
  if (thread === null || host === null || answering === null || place === "in-needs-you") {
    return <RequestThreadRow {...props} />;
  }
  return place === "open" && request.requestId !== null ? (
    <OpenRequest
      {...props}
      host={host}
      answering={answering}
      thread={thread}
      requestId={request.requestId}
    />
  ) : (
    <AnsweredRequest {...props} host={host} thread={thread} />
  );
}

/** Only the thread's row, when its request is drawn elsewhere or nothing is known of it. */
function RequestThreadRow({ request, room }: RowProps) {
  const { themeAppearance } = useAppearancePreferences();
  return (
    <View style={{ paddingBottom: room?.below === 0 ? 0 : NO3Y_TRANSCRIPT_GAP }}>
      <No3yHookRow
        threadRef={scopeThreadRef(request.thread.environmentId, request.thread.threadId)}
        fallbackTitle={request.fallbackTitle}
        palette={flatGlassPalette(themeAppearance)}
      />
    </View>
  );
}

/** The thread's row over its card, its arm turned down onto it. */
function RequestFrame(props: {
  readonly thread: EnvironmentThreadShell;
  readonly room: Room;
  readonly children: ReactNode;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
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

/** Without a card: the thread's row, unless a launch row here already draws the thread. */
function NoCard(props: RowProps) {
  return props.request.launchedHere ? (
    <View style={{ height: props.room?.empty ?? 0 }} />
  ) : (
    <RequestThreadRow {...props} />
  );
}

/** The open request, or its answer once the thread no longer waits on it but on another. A question
    that has left a project lead's chat is still open in its thread. */
function OpenRequest(
  props: RowProps & {
    readonly host: No3yFeedHost;
    readonly answering: No3yAnswering;
    readonly thread: EnvironmentThreadShell;
    readonly requestId: RuntimeRequestId;
  },
) {
  const { host, answering, thread, requestId } = props;
  const pending = useNo3yRequestPending(thread, requestId);
  const shown = useNo3yQuestionShown(requestId, useNo3yRequestAskedAt(thread, requestId));
  if (pending === false) return <AnsweredRequest {...props} />;
  if (props.request.kind === "question" && !shown) return <NoCard {...props} />;
  return (
    <RequestFrame thread={thread} room={roomStyle(props.room)}>
      <No3yAnsweringArea answering={answering}>
        <No3yThreadRequestBody
          kind={props.request.kind}
          host={host}
          answering={answering}
          thread={thread}
          requestId={requestId}
        />
      </No3yAnsweringArea>
    </RequestFrame>
  );
}

/** A settled request: each question, then the owner's answer. With none known, the thread's row,
    unless a launch row here already draws the thread. */
function AnsweredRequest(
  props: RowProps & { readonly host: No3yFeedHost; readonly thread: EnvironmentThreadShell },
) {
  const { request, room, thread } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const answers = useNo3yGivenAnswers(props.host, thread, request);
  if (answers === "loading") return <View style={{ height: room?.empty ?? 0 }} />;
  if (answers === null) return <NoCard listId={props.listId} request={request} room={room} />;
  return (
    <RequestFrame thread={thread} room={roomStyle(room)}>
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
