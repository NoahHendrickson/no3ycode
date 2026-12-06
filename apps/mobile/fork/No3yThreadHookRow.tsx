/**
 * A thread's row in a host's transcript — see `.fork/customizations.yaml#no3y-sprint-transcript-rows`
 * (iOS kit Hook row 31:311, the Mac's ForkThreadHookRow). Shell data only, so no row opens a detail
 * stream.
 */
import { useIsFocused } from "@react-navigation/native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { ThreadPrDemandProvider } from "../src/state/thread-pr-demand";
import { useThreadPr } from "../src/state/use-thread-pr";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { rowChips, RowPullRequestChip } from "./No3yHostThreadRow";
import {
  No3yMergeCard,
  No3yMergeStrip,
  no3yReadyCard,
  No3yReadyToMergeCard,
} from "./No3yMergeCards";
import { No3yNextSteps } from "./No3yNextSteps";
import { statusAccessibilityLabel } from "./No3yStatusMark";
import { No3yThreadMark, useNo3yOpenThread, useNo3yThreadRead } from "./No3yThreadParts";
import type { No3yThreadRow } from "./no3yThreadRows";
import { useNo3yThreadRowItems } from "./no3yTimelineCards";

/** The arm from the reply above, turning into the row (kit Hook row 31:258). */
function Arm(props: { readonly color: string }) {
  return (
    <View style={{ width: 10, height: 22 }}>
      <Svg
        width={10.625}
        height={36.625}
        viewBox="0 0 10.625 36.625"
        fill="none"
        style={{ position: "absolute", left: 0, top: -6 }}
      >
        <Path
          d="M1 0.625V13.625C1 15.8341 2.79086 17.625 5 17.625H10"
          stroke={props.color}
          strokeWidth={1.25}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

/** The thread's own pull request, its state read as the Threads sheet reads it. */
function ThreadChip(props: {
  readonly thread: EnvironmentThreadShell;
  readonly palette: FlatGlassPalette;
}) {
  const chip = rowChips(props.thread, useThreadPr(props.thread))[0];
  return chip === undefined ? null : <RowPullRequestChip chip={chip} palette={props.palette} />;
}

function HookRow(
  props: ReturnType<typeof useNo3yThreadRead> & {
    readonly threadRef: ScopedThreadRef;
    readonly fallbackTitle: string | null;
    readonly palette: FlatGlassPalette;
  },
) {
  const { palette, threadRef, thread, status, activity } = props;
  const openThread = useNo3yOpenThread();
  const title = thread?.title ?? props.fallbackTitle ?? "Thread";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${statusAccessibilityLabel(status)}`}
      onPress={() => openThread(threadRef)}
      style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Arm color={palette.metaInk} />
        <No3yThreadMark
          environmentId={threadRef.environmentId}
          thread={thread}
          status={status}
          palette={palette}
        />
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            ...NO3Y_FONT.regular,
            fontSize: 15,
            lineHeight: 20,
            color: palette.metaInk,
          }}
        >
          {title}
        </Text>
        {thread === null ? null : <ThreadChip thread={thread} palette={palette} />}
      </View>
      {activity === null ? null : (
        <Text
          numberOfLines={1}
          style={{
            paddingLeft: 38,
            ...NO3Y_FONT.regular,
            fontSize: 13,
            lineHeight: 16,
            color: palette.faintInk,
          }}
        >
          {activity}
        </Text>
      )}
    </Pressable>
  );
}

/** A thread's row with the next steps it offers; a launched thread's ready-to-merge card instead,
    once its PR reads ready. */
function ThreadRow(props: {
  readonly row: Extract<No3yThreadRow, { readonly thread: object }>;
  readonly palette: FlatGlassPalette;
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
    <View>
      <HookRow
        {...read}
        threadRef={threadRef}
        fallbackTitle={row.fallbackTitle}
        palette={palette}
      />
      {row.offers ? <No3yNextSteps {...row.thread} /> : null}
    </View>
  );
}

/** A reply's thread rows, or a turn's rows standing on their own: one hooked row each, or the
    merge cards and the merge strip that stand for them. */
export function No3yThreadRowList(props: {
  /** The feed entry the list sits in. */
  readonly listId: string;
  readonly rows: ReadonlyArray<No3yThreadRow>;
  readonly standing?: boolean;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  // PR reads poll; a host screen left under a child thread stops asking until it shows again.
  const focused = useIsFocused();
  const items = useNo3yThreadRowItems(props.listId, props.rows);
  if (items.length === 0) return null;
  return (
    <ThreadPrDemandProvider visible={focused}>
      <View style={{ gap: 6, marginTop: props.standing ? 0 : 8, marginBottom: 4 }}>
        {items.map((item) => {
          if (item.kind === "card") {
            return item.card.kind === "needs-you" ? null : (
              <No3yMergeCard key={item.id} card={item.card} palette={palette} />
            );
          }
          if (item.kind === "strip") {
            return <No3yMergeStrip key={item.id} threadRefs={item.threadRefs} palette={palette} />;
          }
          const { row } = item;
          return "thread" in row ? (
            <ThreadRow key={item.id} row={row} palette={palette} />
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
    </ThreadPrDemandProvider>
  );
}
