/**
 * A thread's row in a host's transcript — see `.fork/customizations.yaml#no3y-sprint-transcript-rows`
 * (iOS kit Hook row 31:311, the Mac's ForkThreadHookRow). Shell data only, so no row opens a detail
 * stream.
 */
import { useAtomValue } from "@effect/atom-react";
import { StackActions, useIsFocused, useNavigation } from "@react-navigation/native";
import { threadLaunchActivityLine } from "@t3tools/client-runtime/fork-thread-launches";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { AppText as Text } from "../src/components/ui/AppText";
import { startOpeningDetail } from "../src/features/layout/workspace/useSelectWorkspaceDetail";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useEnvironmentServerConfig } from "../src/state/entities";
import { environmentThreadShells } from "../src/state/threads";
import { ThreadPrDemandProvider } from "../src/state/thread-pr-demand";
import { useThreadPr } from "../src/state/use-thread-pr";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { resolveNo3yThreadCardStatusKind } from "./mobileStatusGrouping";
import { no3yHostRowActivity } from "./no3yHostSheet";
import { rowChips, RowPullRequestChip } from "./No3yHostThreadRow";
import { hasNo3yProviderMark, No3yProviderMark } from "./No3yProviderMark";
import { No3yNextSteps } from "./No3yNextSteps";
import { No3yStatusMark, statusAccessibilityLabel } from "./No3yStatusMark";
import type { No3yThreadRow } from "./no3yThreadRows";

const MARK = 16;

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

/** The provider's mark with the status in a 12pt badge at its corner; the status alone until the
    provider is known. */
function Mark(props: {
  readonly environmentId: EnvironmentId;
  readonly providerInstanceId: string | null;
  readonly status: SidebarV2CardStatusKind | null;
  readonly palette: FlatGlassPalette;
}) {
  const { palette } = props;
  const config = useEnvironmentServerConfig(props.environmentId);
  const provider =
    props.providerInstanceId === null
      ? undefined
      : config?.providers.find((candidate) => candidate.instanceId === props.providerInstanceId);
  if (
    provider === undefined ||
    (!hasNo3yProviderMark(provider.driver) && provider.iconUrl == null)
  ) {
    return <No3yStatusMark kind={props.status} palette={palette} size={MARK} />;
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
        <No3yStatusMark kind={props.status} palette={palette} size={10} />
      </View>
    </View>
  );
}

function useOpenThread() {
  const navigation = useNavigation();
  return (environmentId: EnvironmentId, threadId: ThreadId) => {
    const params = { environmentId: String(environmentId), threadId: String(threadId) };
    startOpeningDetail({ name: "Thread", params });
    navigation.dispatch(StackActions.push("Thread", params));
  };
}

/** The thread's own pull request, its state read as the Threads sheet reads it. */
function ThreadChip(props: {
  readonly thread: EnvironmentThreadShell;
  readonly palette: FlatGlassPalette;
}) {
  const chip = rowChips(props.thread, useThreadPr(props.thread))[0];
  return chip === undefined ? null : <RowPullRequestChip chip={chip} palette={props.palette} />;
}

function HookRow(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly fallbackTitle: string | null;
  readonly palette: FlatGlassPalette;
}) {
  const { palette } = props;
  const openThread = useOpenThread();
  const thread = useAtomValue(
    environmentThreadShells.threadShellAtom(scopeThreadRef(props.environmentId, props.threadId)),
  );
  // Woke only moves a thread between Completed and Idle, so no clock is needed here.
  const status =
    thread === null ? null : resolveNo3yThreadCardStatusKind(thread, { now: "", wokeAt: null });
  const title = thread?.title ?? props.fallbackTitle ?? "Thread";
  const activity =
    thread === null
      ? null
      : thread.archivedAt !== null
        ? "Archived"
        : status === "failed"
          ? threadLaunchActivityLine(thread.source.lastError)
          : no3yHostRowActivity(thread, status);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${statusAccessibilityLabel(status)}`}
      onPress={() => openThread(props.environmentId, props.threadId)}
      style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Arm color={palette.metaInk} />
        <Mark
          environmentId={props.environmentId}
          providerInstanceId={
            thread === null
              ? null
              : (thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId)
          }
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

/** A reply's thread rows, or a turn's rows standing on their own, one hooked row each. */
export function No3yThreadRowList(props: {
  readonly rows: ReadonlyArray<No3yThreadRow>;
  readonly standing?: boolean;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  // PR reads poll; a host screen left under a child thread stops asking until it shows again.
  const focused = useIsFocused();
  return (
    <ThreadPrDemandProvider visible={focused}>
      <View style={{ gap: 6, marginTop: props.standing ? 0 : 8, marginBottom: 4 }}>
        {props.rows.map((row) =>
          "thread" in row ? (
            <View key={row.id}>
              <HookRow
                environmentId={row.thread.environmentId}
                threadId={row.thread.threadId}
                fallbackTitle={row.fallbackTitle}
                palette={palette}
              />
              {row.offers ? <No3yNextSteps {...row.thread} /> : null}
            </View>
          ) : (
            <Text
              key={row.id}
              style={{ ...NO3Y_FONT.regular, fontSize: 15, lineHeight: 20, color: palette.metaInk }}
            >
              {row.label}
            </Text>
          ),
        )}
      </View>
    </ThreadPrDemandProvider>
  );
}
