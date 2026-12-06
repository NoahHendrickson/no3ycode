/**
 * What a thread's row and the merge cards in a host's transcript share — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`: the thread read from its shell, its mark,
 * and opening it.
 */
import { useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation } from "@react-navigation/native";
import { threadLaunchActivityLine } from "@t3tools/client-runtime/fork-thread-launches";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { View } from "react-native";

import { startOpeningDetail } from "../src/features/layout/workspace/useSelectWorkspaceDetail";
import { useEnvironmentServerConfig } from "../src/state/entities";
import { environmentThreadShells } from "../src/state/threads";
import type { FlatGlassPalette } from "./flatGlassTheme";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { resolveNo3yThreadCardStatusKind } from "./mobileStatusGrouping";
import { no3yHostRowActivity } from "./no3yHostSheet";
import { hasNo3yProviderMark, No3yProviderMark } from "./No3yProviderMark";
import { No3yStatusMark } from "./No3yStatusMark";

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

export function useNo3yOpenThread() {
  const navigation = useNavigation();
  return (ref: ScopedThreadRef) => {
    const params = { environmentId: String(ref.environmentId), threadId: String(ref.threadId) };
    startOpeningDetail({ name: "Thread", params });
    navigation.dispatch(StackActions.push("Thread", params));
  };
}
