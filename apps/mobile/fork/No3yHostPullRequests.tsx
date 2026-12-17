import { LegendList } from "@legendapp/list/react-native";
import type { ThreadFamilyRead } from "@t3tools/client-runtime/state/threads";
import {
  capitalizeTerm,
  sourceControlClients,
  UNKNOWN_SOURCE_CONTROL_CLIENT,
} from "@t3tools/client-runtime/source-control-clients";
import {
  EMPTY_SPRINT_PULL_REQUESTS_VIEW,
  sprintPullRequestFilters,
  toggleSprintPullRequestValue,
  sprintPullRequestSections,
  sprintPullRequestTitle,
  sprintPullRequestWaitsOn,
  type SprintPullRequestsView,
} from "@t3tools/client-runtime/fork-sprint-pull-request-list";
import {
  sprintPullRequests,
  type SprintPullRequest,
} from "@t3tools/client-runtime/fork-sprint-pull-requests";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useState, type ReactElement } from "react";
import { Pressable, View } from "react-native";

import * as Dialog from "../src/components/ui/Dialog";
import { AppText as Text } from "../src/components/ui/AppText";
import { useNavigateToPullRequest } from "../src/native/useOpenPullRequest";
import { NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { pullRequestRowChip, RowPullRequestChip } from "./No3yHostThreadRow";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";

type Item =
  | { type: "section"; key: string; label: string; count: number; collapsed: boolean }
  | { type: "row"; key: string; row: SprintPullRequest };

type RowActions = {
  readonly palette: FlatGlassPalette;
  readonly onOpenThread: (thread: EnvironmentThreadShell) => void;
};

export function useHostPullRequestsPane(
  props: RowActions & {
    readonly active: boolean;
    readonly threads: readonly EnvironmentThreadShell[];
    readonly environmentId: string;
    readonly threadId: string;
    readonly familyRead: ThreadFamilyRead;
    readonly now: number;
    readonly paddingBottom: number;
    readonly renderEmpty: (text: string) => ReactElement;
  },
) {
  const [view, setView] = useState(EMPTY_SPRINT_PULL_REQUESTS_VIEW);
  if (!props.active) return null;
  const { threads, environmentId, threadId, familyRead } = props;
  const rows = sprintPullRequests(threads, { environmentId, threadId });
  const update = (patch: Partial<SprintPullRequestsView>) =>
    setView((current) => ({ ...current, ...patch }));
  const filters = sprintPullRequestFilters(rows, view, update);
  const emptyMessage =
    rows.length > 0
      ? "No pull requests match."
      : familyRead === "pending"
        ? "Loading pull requests…"
        : familyRead === "failed"
          ? "Could not load these threads."
          : "This project's threads have not opened any pull requests.";
  return {
    title: "Pull requests",
    searchLabel: "Search pull requests",
    closeLabel: "Close pull request search",
    filterLabel: "Filter pull requests",
    query: view.query,
    setQuery: (query: string) => update({ query }),
    filters,
    body: (
      <No3yHostPullRequests
        rows={rows}
        view={view}
        now={props.now}
        palette={props.palette}
        onOpenThread={props.onOpenThread}
        onFold={(key) => update({ folded: toggleSprintPullRequestValue(view.folded, key) })}
        paddingBottom={props.paddingBottom}
        emptyState={props.renderEmpty(emptyMessage)}
      />
    ),
  };
}

function No3yHostPullRequests(
  props: RowActions & {
    readonly rows: readonly SprintPullRequest[];
    readonly view: SprintPullRequestsView;
    readonly onFold: (key: string) => void;
    readonly now: number;
    readonly paddingBottom: number;
    readonly emptyState: ReactElement;
  },
) {
  const { rows, view, palette } = props;
  const openPr = useNavigateToPullRequest();
  const items: Item[] = [];
  for (const { key, label, rows: group } of sprintPullRequestSections(rows, view, props.now)) {
    const collapsed = view.folded.includes(key);
    items.push({ type: "section", key, label, count: group.length, collapsed });
    if (!collapsed) {
      for (const row of group) items.push({ type: "row", key: row.url, row });
    }
  }

  return (
    <LegendList
      style={{ flex: 1 }}
      data={items}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.type}
      estimatedItemSize={46}
      recycleItems
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: props.paddingBottom }}
      ListEmptyComponent={props.emptyState}
      renderItem={({ item, index }) => {
        if (item.type === "section") {
          return (
            <No3ySectionLabel
              label={item.label}
              count={item.count}
              unit="pull request"
              isFirst={index === 0}
              inProjectSheet
              collapsed={item.collapsed}
              onPress={() => props.onFold(item.key)}
            />
          );
        }
        return (
          <PullRequestRow
            row={item.row}
            palette={palette}
            openPr={openPr}
            onOpenThread={props.onOpenThread}
          />
        );
      }}
    />
  );
}

function PullRequestRow({
  row,
  palette,
  openPr,
  onOpenThread,
}: RowActions & {
  readonly row: SprintPullRequest;
  readonly openPr: ReturnType<typeof useNavigateToPullRequest>;
}) {
  const { thread } = row;
  const title = sprintPullRequestTitle(row);
  const waitsOn = sprintPullRequestWaitsOn(row);
  const chip = pullRequestRowChip(row);
  const { changeRequest } =
    sourceControlClients.findByChangeRequestUrl(row.url) ?? UNKNOWN_SOURCE_CONTROL_CLIENT;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[
          `${capitalizeTerm(changeRequest.singular)} #${row.number}`,
          row.title && title,
          row.snapshot && chip.tone,
          chip.tone === "open" &&
            row.snapshot &&
            (row.snapshot.autoMergeEnabled
              ? "Auto-merge enabled"
              : row.watchingUntilMerge && "Watching until merge"),
          row.stage !== "draft" && waitsOn?.label,
        ]
          .filter(Boolean)
          .join(", ")}
        onPress={() => {
          void openPr(row.url, {
            environmentId: thread.environmentId,
            projectId: thread.projectId,
          }).then((opened) => {
            if (!opened)
              Dialog.alert(
                `Unable to open ${changeRequest.shortLabel}`,
                `The ${changeRequest.singular} could not be opened.`,
              );
          });
        }}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: 46,
          paddingLeft: 18,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <RowPullRequestChip chip={chip} palette={palette} />
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            ...NO3Y_FONT.regular,
            fontSize: 16,
            color: palette.titleInk,
          }}
        >
          {title}
        </Text>
        {waitsOn && !waitsOn.onChip ? (
          <Text
            numberOfLines={1}
            style={{
              ...NO3Y_FONT.regular,
              maxWidth: "38%",
              flexShrink: 1,
              fontSize: 13,
              color: waitsOn.failed ? palette.statusFailed : palette.quietInk,
            }}
          >
            {waitsOn.label}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open thread, ${thread.title}`}
        onPress={() => onOpenThread(thread)}
        style={({ pressed }) => ({
          justifyContent: "center",
          minHeight: 46,
          minWidth: 44,
          maxWidth: "32%",
          paddingLeft: 12,
          paddingRight: 18,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text
          numberOfLines={1}
          style={{ ...NO3Y_FONT.regular, fontSize: 15, color: palette.quietInk }}
        >
          {thread.title}
        </Text>
      </Pressable>
    </View>
  );
}
