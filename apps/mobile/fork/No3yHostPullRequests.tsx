import { LegendList } from "@legendapp/list/react-native";
import type { MenuAction } from "@react-native-menu/menu";
import {
  SPRINT_PULL_REQUEST_STATUSES,
  sprintPullRequestAreaLabel,
  sprintPullRequestAreas,
  sprintPullRequestSections,
  sprintPullRequestTitle,
  sprintPullRequestWaitsOn,
  type SprintPullRequestFilter,
} from "@t3tools/client-runtime/fork-sprint-pull-request-list";
import type { SprintPullRequest } from "@t3tools/client-runtime/fork-sprint-pull-requests";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useState, type ReactElement } from "react";
import { Pressable, View } from "react-native";

import * as Dialog from "../src/components/ui/Dialog";
import { AppText as Text } from "../src/components/ui/AppText";
import { useNavigateToPullRequest } from "../src/native/useOpenPullRequest";
import { NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { pullRequestRowChip, RowPullRequestChip } from "./No3yHostThreadRow";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";

function toggled<T>(list: readonly T[], value: T) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function useHostPullRequestFilters(rows: readonly SprintPullRequest[]) {
  const [statuses, setStatuses] = useState<SprintPullRequestFilter["statuses"]>([]);
  const [areas, setAreas] = useState<readonly string[]>([]);
  const options = sprintPullRequestAreas(rows, areas);
  const selected = statuses.length > 0 || areas.length > 0;
  const actions: MenuAction[] = [
    {
      id: "status",
      title: "Status",
      displayInline: true,
      subactions: SPRINT_PULL_REQUEST_STATUSES.map(({ key, label }) => ({
        id: key,
        title: label,
        state: statuses.includes(key) ? "on" : "off",
      })),
    },
  ];
  if (options.length > 0) {
    actions.push({
      id: "area",
      title: "Area",
      displayInline: true,
      subactions: options.map((area) => ({
        id: `area:${area}`,
        title: sprintPullRequestAreaLabel(area),
        state: areas.includes(area) ? "on" : "off",
      })),
    });
  }
  if (selected) actions.push({ id: "clear", title: "Clear filters" });
  const onPressAction = (id: string) => {
    const status = SPRINT_PULL_REQUEST_STATUSES.find(({ key }) => key === id);
    if (status) setStatuses(toggled(statuses, status.key));
    else if (id.startsWith("area:")) setAreas(toggled(areas, id.slice(5)));
    else if (id === "clear") {
      setStatuses([]);
      setAreas([]);
    }
  };
  return { statuses, areas, actions, selected, onPressAction };
}

type Item =
  | { type: "section"; key: string; label: string; count: number; collapsed: boolean }
  | { type: "row"; key: string; row: SprintPullRequest };

export function No3yHostPullRequests(props: {
  readonly rows: readonly SprintPullRequest[];
  readonly filter: SprintPullRequestFilter;
  readonly now: number;
  readonly palette: FlatGlassPalette;
  readonly paddingBottom: number;
  readonly emptyState: ReactElement;
  readonly onOpenThread: (thread: EnvironmentThreadShell) => void;
}) {
  const { rows, filter, palette } = props;
  const [folded, setFolded] = useState<readonly string[]>([]);
  const openPr = useNavigateToPullRequest();
  const items: Item[] = [];
  for (const { key, label, rows: group } of sprintPullRequestSections(rows, filter, props.now)) {
    const collapsed = folded.includes(key);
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
              onPress={() => setFolded((current) => toggled(current, item.key))}
            />
          );
        }
        const { row } = item;
        const { thread } = row;
        const title = sprintPullRequestTitle(row);
        const waitsOn = sprintPullRequestWaitsOn(row);
        const chip = pullRequestRowChip(row);
        return (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={[
                `Pull request #${row.number}`,
                row.title && title,
                row.snapshot && chip.tone,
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
                    Dialog.alert("Unable to open PR", "The pull request could not be opened.");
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
              onPress={() => props.onOpenThread(thread)}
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
      }}
    />
  );
}
