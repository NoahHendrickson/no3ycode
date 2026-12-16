/**
 * A thread's row in a host's transcript — see `.fork/customizations.yaml#no3y-sprint-transcript-rows`
 * (iOS kit Hook row 31:311, the Mac's ForkThreadHookRow). Shell data only, so no row opens a detail
 * stream.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import {
  No3yMergeCard,
  No3yMergeStrip,
  no3yReadyCard,
  No3yReadyToMergeCard,
} from "./No3yMergeCards";
import { No3yNextSteps } from "./No3yNextSteps";
import { No3yHookRowView, useNo3yThreadRead } from "./No3yThreadParts";
import { No3yNeedsYouCard } from "./No3yNeedsYouCard";
import type { No3yThreadRow } from "./no3yThreadRows";
import { useNo3yFeedHostKind, useNo3yThreadRowItems } from "./no3yTimelineCards";
import type { No3yRowGap } from "./no3yTranscriptSpacing";

const ROW_GAP = 6;

/** A thread's row with the next steps it offers; a launched thread's ready-to-merge card instead,
    once its PR reads ready. */
function ThreadRow(props: {
  readonly row: Extract<No3yThreadRow, { readonly thread: object }>;
  readonly palette: FlatGlassPalette;
  readonly joinPrevious: boolean;
}) {
  const { row, palette } = props;
  const threadRef = scopeThreadRef(row.thread.environmentId, row.thread.threadId);
  const read = useNo3yThreadRead(threadRef);
  const { thread, status, activity } = read;
  const ready = row.kind === "launch" && thread !== null ? no3yReadyCard(thread) : null;
  if (ready !== null && thread !== null) {
    return (
      <No3yReadyToMergeCard
        {...ready}
        thread={thread}
        status={status}
        activity={activity}
        palette={palette}
      />
    );
  }
  return (
    <View style={{ marginTop: props.joinPrevious ? -ROW_GAP : 0 }}>
      <No3yHookRowView
        {...read}
        threadRef={threadRef}
        fallbackTitle={row.fallbackTitle}
        palette={palette}
      />
      <No3yNextSteps {...row.thread} />
    </View>
  );
}

/** A reply's thread rows, or a turn's rows standing on their own: one hooked row each, or the
    merge cards and the merge strip that stand for them. */
export function No3yThreadRowList(props: {
  /** The feed entry the list sits in. */
  readonly listId: string;
  readonly rows: ReadonlyArray<No3yThreadRow>;
  /** The room around a standing list. */
  readonly room?: No3yRowGap["room"];
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const host = useNo3yFeedHostKind();
  const { items, threads } = useNo3yThreadRowItems(props.listId, props.rows);
  if (items.length === 0) return props.room ? <View style={{ height: props.room.empty }} /> : null;
  const threadByKey = new Map(threads.map((thread) => [thread.key, thread]));
  const projectRows = items.map((item) => {
    if (host !== "sprint" || item.kind !== "row" || !("thread" in item.row)) return undefined;
    const thread = threadByKey.get(scopedThreadKey(item.row.thread));
    return item.row.kind === "launch" && thread?.readyCard ? undefined : thread;
  });
  return (
    <View
      style={{
        gap: ROW_GAP,
        paddingTop: props.room?.above ?? 8,
        paddingBottom: props.room?.below ?? 4,
      }}
    >
      {items.map((item, index) => {
        if (item.kind === "card") {
          return item.card.kind === "needs-you" ? (
            <No3yNeedsYouCard key={item.id} listId={props.listId} card={item.card} />
          ) : (
            <No3yMergeCard key={item.id} card={item.card} palette={palette} />
          );
        }
        if (item.kind === "strip") {
          return <No3yMergeStrip key={item.id} threadRefs={item.threadRefs} palette={palette} />;
        }
        const { row } = item;
        return "thread" in row ? (
          <ThreadRow
            key={item.id}
            row={row}
            palette={palette}
            joinPrevious={
              projectRows[index] !== undefined && projectRows[index - 1]?.offers === false
            }
          />
        ) : (
          <Text
            key={item.id}
            style={{ ...NO3Y_FONT.regular, fontSize: 15, lineHeight: 20, color: palette.metaInk }}
          >
            {row.label}
          </Text>
        );
      })}
    </View>
  );
}
