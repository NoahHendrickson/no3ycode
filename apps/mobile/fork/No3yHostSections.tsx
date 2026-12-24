/**
 * Home's Projects rows and header — see `.fork/customizations.yaml#fork-sprints`,
 * `#no3y-home-sprint-tree` and `#fork-sprint-tiles`. No swipe: Archive is long-press only.
 */
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentThreadSearchMatch } from "@t3tools/client-runtime/state/thread-search";
import { memo, type ComponentProps } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { SPRINT_TILE_HEIGHT } from "@t3tools/client-runtime/fork-sprint-tile";

import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { scopedThreadKey } from "../src/lib/scopedEntities";
import type { ThreadListProvider } from "../src/state/thread-list-environments";
import type { ThreadRowProviderInstance } from "../src/features/threads/thread-provider-instance";
import { No3yThreadRowButton } from "./No3yThreadRow";
import { AppText as Text } from "../src/components/ui/AppText";
import { Menu } from "../src/components/ui/Menu";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { ThreadSearchMatchExcerpt } from "../src/features/threads/thread-search-match";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import type { No3yHostListItem } from "./mobileStatusGrouping";
import { liftedHostStatus, type LiftedStatus, type No3yHostSectionKey } from "./no3yHostThreads";
import { useNo3yToggleProgress } from "./no3yMotion";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";
import { No3ySprintTile } from "./No3ySprintTile";
import { No3yStatusMark, statusAccessibilityLabel } from "./No3yStatusMark";
import { useNo3yProjectsGrid } from "./useNo3yProjectsGrid";

function TreeChevron(props: {
  readonly open: boolean;
  readonly palette: FlatGlassPalette;
  readonly onToggle: () => void;
}) {
  const open = useNo3yToggleProgress(props.open);
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(open.get() - 1) * 90}deg` }],
  }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.open ? "Collapse threads" : "Show threads"}
      accessibilityState={{ expanded: props.open }}
      hitSlop={{ top: 13, bottom: 13, left: 8, right: 16 }}
      onPress={props.onToggle}
      style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
    >
      <Animated.View
        style={[
          { width: 20, height: 18, alignItems: "center", justifyContent: "center" },
          chevronStyle,
        ]}
      >
        <Svg width={16} height={16} viewBox="0 0 14 14">
          <Path
            d="M7 8.75C7.92231 8.75 10.5 5.25003 10.5 5.25003L3.5 5.25C3.50854 5.26159 6.07917 8.75 7 8.75Z"
            fill={props.palette.sectionInk}
            stroke={props.palette.sectionInk}
            strokeWidth={0.875}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}

/* fork:begin no3y-projects-grid — see .fork/customizations.yaml#no3y-projects-grid */
/** The Projects label: a long press offers Show as grid; the menu guards the tap, so opening it
    never also folds the section. */
function ProjectsSectionLabel(
  props: Omit<ComponentProps<typeof No3ySectionLabel>, "onTouchStart">,
) {
  const grid = useNo3yProjectsGrid();
  return (
    <Menu
      shouldOpenOnLongPress
      actions={[
        {
          id: "grid",
          title: "Show as grid",
          image: "square.grid.2x2",
          state: grid.on ? "on" : "off",
        },
      ]}
      onPressAction={({ nativeEvent }) => {
        if (nativeEvent.event === "grid") grid.toggle();
      }}
    >
      <No3ySectionLabel {...props} />
    </Menu>
  );
}
/* fork:end no3y-projects-grid */

export const No3yHostSectionHeader = memo(function No3yHostSectionHeader(props: {
  readonly section: No3yHostSectionKey;
  readonly count: number;
  readonly isFirst: boolean;
  readonly collapsed: boolean;
  readonly onToggle: (section: No3yHostSectionKey) => void;
}) {
  return (
    <ProjectsSectionLabel
      label="Projects"
      icon={Folder01Icon}
      count={props.count}
      unit="project"
      isFirst={props.isFirst}
      collapsed={props.collapsed}
      onPress={() => props.onToggle(props.section)}
    />
  );
});

/* fork:begin no3y-projects-grid — see .fork/customizations.yaml#no3y-projects-grid */
/** A project's long-press actions, on its row and its grid tile. */
export const NO3Y_HOST_MENU_ACTIONS = [
  { id: "rename", title: "Rename", image: "square.and.pencil" },
  { id: "archive", title: "Archive", image: "archivebox" },
];
/* fork:end no3y-projects-grid */

export function projectAccessibilityLabel(host: No3yHostListItem, status: LiftedStatus): string {
  const { title } = host.thread;
  if (status.kind === null) return title;
  // Children that need you read as a count; the project's own status reads as its mark does.
  if (status.kind === "input" && host.statusKind !== "input") {
    return `${title}, ${status.count === 1 ? "1 thread needs you" : `${status.count} threads need you`}`;
  }
  return `${title}, ${statusAccessibilityLabel(status.kind)}`;
}

export const No3yHostRow = memo(function No3yHostRow(props: {
  readonly item: No3yHostListItem;
  readonly selectedThreadKey: string | null;
  readonly lastThreadKey: string | null;
  readonly resolveProviderInstance: (
    thread: EnvironmentThreadShell,
  ) => ThreadRowProviderInstance | null;
  readonly providersByEnvironmentId: ReadonlyMap<EnvironmentId, ReadonlyArray<ThreadListProvider>>;
  /** Null until the device's preferences load, so a turned-down tree never flashes open. */
  readonly treeCollapsed: boolean | null;
  readonly searchMatch?: EnvironmentThreadSearchMatch | undefined;
  readonly searchQuery?: string | undefined;
  /** Opens the project, or one of its children. */
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onOpenThreads: (thread: EnvironmentThreadShell) => void;
  readonly onToggleTree: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const { thread, tree } = props.item;
  const hasTree = tree.branches.length > 0;
  const selectedThreadKey = props.selectedThreadKey ?? props.lastThreadKey;
  const selected = scopedThreadKey(thread.environmentId, thread.id) === selectedThreadKey;
  const status = liftedHostStatus(props.item);
  // A row showing a message match keeps to it; the tree waits for the search to clear.
  const treeShown = hasTree && props.treeCollapsed === false && !props.searchMatch;
  const moreLabel = `${tree.more} more ${tree.more === 1 ? "thread" : "threads"}`;
  return (
    <View style={{ paddingHorizontal: 10 }}>
      <Menu
        shouldOpenOnLongPress
        actions={[
          ...(hasTree && props.treeCollapsed !== null
            ? [
                props.treeCollapsed
                  ? { id: "tree", title: "Show threads", image: "chevron.down" }
                  : { id: "tree", title: "Collapse threads", image: "chevron.up" },
              ]
            : []),
          ...NO3Y_HOST_MENU_ACTIONS,
        ]}
        onPressAction={({ nativeEvent }) => {
          if (nativeEvent.event === "tree") props.onToggleTree(thread);
          if (nativeEvent.event === "rename") props.onRename(thread);
          if (nativeEvent.event === "archive") props.onArchive(thread);
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={projectAccessibilityLabel(props.item, status)}
          accessibilityState={{ selected }}
          accessibilityActions={
            hasTree && props.treeCollapsed !== null && !props.searchMatch
              ? [{ name: "tree", label: props.treeCollapsed ? "Show threads" : "Collapse threads" }]
              : []
          }
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === "tree") props.onToggleTree(thread);
          }}
          onPress={() => props.onOpen(thread)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderRadius: 14,
            paddingLeft: 8,
            paddingRight: 10,
            paddingVertical: 10,
            backgroundColor: selected
              ? palette.rowSelected
              : pressed
                ? palette.rowPressed
                : "transparent",
          })}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <No3ySprintTile sprint={thread} size={SPRINT_TILE_HEIGHT} />
              <Text
                numberOfLines={1}
                style={{
                  ...NO3Y_FONT.regular,
                  flexShrink: 1,
                  fontSize: 16,
                  lineHeight: 18,
                  color: palette.titleInk,
                }}
              >
                {thread.title}
              </Text>
              {hasTree && props.treeCollapsed !== null && !props.searchMatch ? (
                <TreeChevron
                  open={!props.treeCollapsed}
                  palette={palette}
                  onToggle={() => props.onToggleTree(thread)}
                />
              ) : null}
            </View>
            {props.searchMatch ? (
              <ThreadSearchMatchExcerpt
                sidebar={false}
                match={props.searchMatch}
                query={props.searchQuery ?? ""}
                selected={selected}
              />
            ) : null}
          </View>
          <No3yStatusMark kind={status.kind} palette={palette} idleMode="dot" />
        </Pressable>
      </Menu>
      {treeShown ? (
        <View style={{ paddingBottom: 10 }}>
          {tree.branches.map((branch) => {
            const key = scopedThreadKey(branch.thread.environmentId, branch.thread.id);
            return (
              <No3yThreadRowButton
                key={key}
                variant="projectChild"
                thread={branch.thread}
                statusKind={branch.statusKind}
                providerInstance={props.resolveProviderInstance(branch.thread)}
                providers={props.providersByEnvironmentId.get(branch.thread.environmentId)}
                selected={key === selectedThreadKey}
                palette={palette}
                onPress={() => props.onOpen(branch.thread)}
              />
            );
          })}
          {tree.more > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${moreLabel}, open Threads`}
              onPress={() => props.onOpenThreads(thread)}
              style={({ pressed }) => ({
                paddingLeft: 8,
                minHeight: 44,
                justifyContent: "center",
                opacity: pressed ? 0.65 : 1,
              })}
            >
              <Text
                style={{
                  ...NO3Y_FONT.regular,
                  fontSize: 15,
                  lineHeight: 16,
                  color: palette.metaInk,
                }}
              >
                {`+${moreLabel}`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});
