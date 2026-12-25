/**
 * What the rows and cards in a host's transcript share — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`: the thread read from its shell, its mark,
 * its hooked row (iOS kit Hook row 31:311, the Mac's ForkThreadHookRow), and opening it.
 */
import { useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation } from "@react-navigation/native";
import { threadLaunchActivityLine } from "@t3tools/client-runtime/fork-thread-launches";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { AppText as Text } from "../src/components/ui/AppText";
import { startOpeningDetail } from "../src/features/layout/workspace/useSelectWorkspaceDetail";
import { resolveThreadProviderInstance } from "../src/features/threads/thread-provider-instance";
import { No3yThreadRowButton } from "./No3yThreadRow";
import { useNo3yProjectChildRows } from "./no3yTimelineCards";
import { useEnvironmentServerConfig } from "../src/state/entities";
import { environmentThreadShells } from "../src/state/threads";
import { useThreadPr } from "../src/state/use-thread-pr";
import { type FlatGlassPalette, NO3Y_FONT } from "./flatGlassTheme";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { resolveNo3yThreadCardStatusKind } from "./mobileStatusGrouping";
import { no3yHostRowActivity } from "./no3yHostSheet";
import { rowChips, RowPullRequestChip } from "./No3yHostThreadRow";
import { No3yProviderMark } from "./No3yProviderMark";
import { No3yStatusMark, statusAccessibilityLabel } from "./No3yStatusMark";

const MARK = 16;

/** A thread as its row reads it: its status, and the line under its title. */
export function useNo3yThreadRead(ref: ScopedThreadRef) {
  const thread = useAtomValue(environmentThreadShells.threadShellAtom(ref));
  // Woke only moves a thread between Completed and Idle, so no clock is needed here.
  const status =
    thread === null ? null : resolveNo3yThreadCardStatusKind(thread, { now: "", wokeAt: null });
  const activity =
    thread === null
      ? null
      : thread.archivedAt !== null
        ? "Archived"
        : status === "failed"
          ? threadLaunchActivityLine(thread.source.lastError)
          : no3yHostRowActivity(thread, status);
  return { thread, status, activity };
}

type ThreadRead = Pick<ReturnType<typeof useNo3yThreadRead>, "thread" | "status">;

export function No3yThreadMark(
  props: ThreadRead & {
    readonly environmentId: EnvironmentId;
    readonly palette: FlatGlassPalette;
  },
) {
  const { thread } = props;
  return (
    <Mark
      environmentId={props.environmentId}
      providerInstanceId={
        thread === null
          ? null
          : (thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId)
      }
      status={props.status}
      thread={thread}
      palette={props.palette}
    />
  );
}

/** The provider's mark with the status in a 12pt badge at its corner; the status alone until the
    provider is known. */
function Mark(props: {
  readonly environmentId: EnvironmentId;
  readonly providerInstanceId: string | null;
  readonly status: SidebarV2CardStatusKind | null;
  readonly thread: ThreadRead["thread"];
  readonly palette: FlatGlassPalette;
}) {
  const { palette } = props;
  const config = useEnvironmentServerConfig(props.environmentId);
  const provider =
    props.providerInstanceId === null
      ? undefined
      : config?.providers.find((candidate) => candidate.instanceId === props.providerInstanceId);
  if (provider === undefined) {
    return (
      <No3yStatusMark kind={props.status} thread={props.thread} palette={palette} size={MARK} />
    );
  }
  return (
    <View style={{ width: MARK, height: MARK }}>
      <No3yProviderMark provider={provider.driver} iconUrl={provider.iconUrl} size={MARK} />
      <View
        style={{
          position: "absolute",
          left: 7,
          top: 7,
          width: 12,
          height: 12,
          borderRadius: 6,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: palette.stageBackground,
        }}
      >
        <No3yStatusMark kind={props.status} thread={props.thread} palette={palette} size={10} />
      </View>
    </View>
  );
}

export function useNo3yOpenThread() {
  const navigation = useNavigation();
  return (ref: ScopedThreadRef) => {
    const params = { environmentId: String(ref.environmentId), threadId: String(ref.threadId) };
    startOpeningDetail({ name: "Thread", params });
    navigation.dispatch(StackActions.push("Thread", params));
  };
}

/** The arm joining the row to the reply above it (kit Hook row 31:258), or, turned down, to the card
    it heads. */
function Arm(props: { readonly color: string; readonly down: boolean }) {
  const stroke = {
    stroke: props.color,
    strokeWidth: 1.25,
    strokeLinecap: "round",
  } as const;
  return (
    <View style={{ width: 10, height: 22 }}>
      {props.down ? (
        <Svg
          width={10.625}
          height={20}
          viewBox="0 0 10.625 20"
          fill="none"
          style={{ position: "absolute", left: 0, top: 10 }}
        >
          <Path d="M1 19V5C1 2.79 2.79 1 5 1H10" {...stroke} />
        </Svg>
      ) : (
        <Svg
          width={10.625}
          height={36.625}
          viewBox="0 0 10.625 36.625"
          fill="none"
          style={{ position: "absolute", left: 0, top: -6 }}
        >
          <Path d="M1 0.625V13.625C1 15.8341 2.79086 17.625 5 17.625H10" {...stroke} />
        </Svg>
      )}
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

/** A thread's row: its arm, mark, title, PR and a line on what it is up to. A row heading a card
    leaves that line to the card. */
export function No3yHookRow(props: HookRowProps) {
  return <No3yHookRowView {...props} {...useNo3yThreadRead(props.threadRef)} />;
}

interface HookRowProps {
  readonly threadRef: ScopedThreadRef;
  readonly fallbackTitle: string | null;
  readonly arm?: "up" | "down";
  readonly palette: FlatGlassPalette;
}

/** No3yHookRow for a caller that has read the thread. */
export function No3yHookRowView(props: HookRowProps & ReturnType<typeof useNo3yThreadRead>) {
  const { palette, threadRef, thread, status, activity } = props;
  const openThread = useNo3yOpenThread();
  const projectRows = useNo3yProjectChildRows();
  if (projectRows && props.arm !== "down" && thread !== null) {
    return (
      <ProjectThreadRow
        thread={thread}
        activity={activity}
        status={status}
        palette={palette}
        onPress={() => openThread(threadRef)}
      />
    );
  }
  const title = thread?.title ?? props.fallbackTitle ?? "Thread";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${statusAccessibilityLabel(status)}`}
      onPress={() => openThread(threadRef)}
      style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Arm color={palette.metaInk} down={props.arm === "down"} />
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
      {activity === null || props.arm === "down" ? null : (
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

function ProjectThreadRow(props: {
  readonly activity: string | null;
  readonly thread: EnvironmentThreadShell;
  readonly status: SidebarV2CardStatusKind | null;
  readonly palette: FlatGlassPalette;
  readonly onPress: () => void;
}) {
  const providers = useEnvironmentServerConfig(props.thread.environmentId)?.providers;
  return (
    <No3yThreadRowButton
      variant="projectChild"
      activity={props.activity}
      thread={props.thread}
      statusKind={props.status}
      selected={false}
      palette={props.palette}
      providers={providers}
      providerInstance={resolveThreadProviderInstance(providers, props.thread)}
      onPress={props.onPress}
    />
  );
}
