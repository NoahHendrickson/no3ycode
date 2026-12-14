/**
 * Home's Sprints and Coordinators rows and headers (iOS kit Host row 29:205) — see
 * `.fork/customizations.yaml#fork-sprints`, `#no3y-home-sprint-tree` and `#fork-sprint-tiles` (a sprint
 * row leads with its tile). No swipe: Archive is
 * long-press only.
 */
import ChevronDownIcon from "@hugeicons/core-free-icons/ChevronDownIcon";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import type { EnvironmentThreadSearchMatch } from "@t3tools/client-runtime/state/thread-search";
import { memo, useState, type ComponentProps, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import { SPRINT_TILE_HEIGHT } from "@t3tools/client-runtime/fork-sprint-tile";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";

import type { EnvironmentId } from "@t3tools/contracts";
import { scopedThreadKey } from "../src/lib/scopedEntities";
import type { ThreadListProvider } from "../src/state/thread-list-environments";
import { ProviderInstanceIcon } from "../src/components/ProviderIcon";
import type { ThreadRowProviderInstance } from "../src/features/threads/thread-provider-instance";
import { hasNo3yProviderMark, No3yProviderMark } from "./No3yProviderMark";
import { ProjectFavicon } from "../src/components/ProjectFavicon";
import { AppText as Text } from "../src/components/ui/AppText";
import { Menu } from "../src/components/ui/Menu";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { ThreadSearchMatchExcerpt } from "../src/features/threads/thread-search-match";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { HugeIcon, type HugeIconData } from "./HugeIcon";
import type { No3yHostListItem } from "./mobileStatusGrouping";
import { NO3Y_HOST_ICONS } from "./no3yHostSheet";
import { pullRequestRowChip, rowChips, RowPullRequestChip } from "./No3yHostThreadRow";
import {
  liftedHostStatus,
  type LiftedStatus,
  NO3Y_HOST_COUNT_BUCKETS,
  type No3yHostBranch,
  type No3yHostChildCounts,
  type No3yHostSectionKey,
} from "./no3yHostThreads";
import { useNo3yToggleProgress } from "./no3yMotion";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";
import { No3ySprintTile } from "./No3ySprintTile";
import { No3yStatusMark, statusAccessibilityLabel } from "./No3yStatusMark";
import { useNo3yProjectsGrid } from "./useNo3yProjectsGrid";

const COUNT_LABELS: Record<(typeof NO3Y_HOST_COUNT_BUCKETS)[number], string> = {
  input: "need you",
  working: "working",
  done: "completed",
};

const SECTIONS: Record<
  No3yHostSectionKey,
  { readonly label: string; readonly icon: HugeIconData; readonly unit: string }
> = {
  sprints: { label: "Projects", icon: NO3Y_HOST_ICONS.sprint, unit: "project" },
  coordinators: { label: "Coordinators", icon: NO3Y_HOST_ICONS.coordinator, unit: "coordinator" },
};

function countsLabel(counts: No3yHostChildCounts): string {
  return NO3Y_HOST_COUNT_BUCKETS.filter((bucket) => counts[bucket] > 0)
    .map((bucket) => `${counts[bucket]} ${COUNT_LABELS[bucket]}`)
    .join(", ");
}

const meta = { ...NO3Y_FONT.regular, fontSize: 14, lineHeight: 16 } as const;

function HostCounts(props: {
  readonly counts: No3yHostChildCounts;
  readonly palette: FlatGlassPalette;
}) {
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 16 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {NO3Y_HOST_COUNT_BUCKETS.map((bucket) =>
        props.counts[bucket] > 0 ? (
          <View key={bucket} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <No3yStatusMark kind={bucket} palette={props.palette} size={16} />
            <Text style={{ ...meta, fontVariant: ["tabular-nums"], color: props.palette.metaInk }}>
              {props.counts[bucket]}
            </Text>
          </View>
        ) : null,
      )}
    </View>
  );
}

/** The arm's column: the favicon's centre, where it hangs from, and where it ends, 8pt short of
    a branch's mark. */
const RAIL_X = 8;
const RAIL_END = 24;
const ARM_STROKE = 1.25;
const LINE_GAP = 8;
/** The arm leaves this far under the title line, clear of the favicon. */
const RAIL_START_GAP = 4;
/** Where the lines under the title start: the PR and counts, then the branches past the arm. */
const META_INSET = 20;
const BRANCH_INSET = 32;

type Rail = "through" | "branch" | "last";

/** One line's piece of the arm, from the gap above it: straight through, or turning into the line
    (and, for a branch with more below it, going on down). One path per line, so a translucent ink
    never doubles where pieces meet. */
function railPath(rail: Rail, gapAbove: number, height: number): string {
  const x = RAIL_X;
  const bottom = gapAbove + height;
  const middle = gapAbove + height / 2;
  const curve = `C ${x} ${middle - 2.77} ${x + 2.41} ${middle} ${x + 5.375} ${middle} H ${RAIL_END}`;
  switch (rail) {
    case "through":
      return `M ${x} 0 V ${bottom}`;
    case "branch":
      return `M ${x} 0 V ${bottom} M ${x} ${middle - 6.2} ${curve}`;
    case "last":
      return `M ${x} 0 V ${middle - 6.2} ${curve}`;
  }
}

/** A line under the title with its piece of the arm, drawn once the line has a height. */
function TreeLine(props: {
  readonly rail: Rail | null;
  readonly gapAbove: number;
  readonly color: string;
  readonly children: ReactNode;
}) {
  const [height, setHeight] = useState(0);
  return (
    <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      {props.rail === null || height === 0 ? null : (
        <Svg
          pointerEvents="none"
          width={RAIL_END + ARM_STROKE}
          height={height + props.gapAbove}
          style={{ position: "absolute", left: 0, top: -props.gapAbove }}
        >
          <Path
            d={railPath(props.rail, props.gapAbove, height)}
            stroke={props.color}
            strokeWidth={ARM_STROKE}
            fill="none"
          />
        </Svg>
      )}
      {props.children}
    </View>
  );
}

/** A child on the arm: its status mark, title and own PR chip. A tap opens it. */
function BranchRow(props: {
  readonly branch: No3yHostBranch;
  readonly palette: FlatGlassPalette;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
}) {
  const { thread, statusKind } = props.branch;
  const [chip] = rowChips(thread, null);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${thread.title}, ${statusAccessibilityLabel(statusKind)}`}
      onPress={() => props.onOpen(thread)}
      style={({ pressed }) => ({
        minHeight: 22,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingLeft: BRANCH_INSET,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <No3yStatusMark kind={statusKind} palette={props.palette} size={16} />
      <Text
        numberOfLines={1}
        style={{ ...meta, flex: 1, minWidth: 0, color: props.palette.titleInk }}
      >
        {thread.title}
      </Text>
      {chip === undefined ? null : <RowPullRequestChip chip={chip} palette={props.palette} />}
    </Pressable>
  );
}

function ProjectThreadRow(props: {
  readonly branch: No3yHostBranch;
  readonly provider: ThreadRowProviderInstance | null;
  readonly providers: ReadonlyArray<ThreadListProvider> | undefined;
  readonly selected: boolean;
  readonly palette: FlatGlassPalette;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
}) {
  const { thread, statusKind } = props.branch;
  const instanceId = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
  const { provider } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${thread.title}, ${statusAccessibilityLabel(statusKind)}`}
      accessibilityState={{ selected: props.selected }}
      onPress={() => props.onOpen(thread)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: 44,
        paddingLeft: 16,
        paddingRight: 10,
        borderRadius: 12,
        backgroundColor: props.selected
          ? props.palette.rowSelected
          : pressed
            ? props.palette.rowPressed
            : "transparent",
      })}
    >
      {!provider ? (
        <View style={{ width: 14 }} />
      ) : hasNo3yProviderMark(provider.driverKind) && !provider.showBadge ? (
        <No3yProviderMark provider={provider.driverKind} size={14} />
      ) : (
        <ProviderInstanceIcon
          iconUrl={
            props.providers?.find((candidate) => candidate.instanceId === instanceId)?.iconUrl
          }
          provider={provider.driverKind}
          size={14}
          displayName={provider.displayName}
          accentColor={provider.accentColor}
          showBadge={provider.showBadge}
          surfaceColor={props.palette.stageBackground}
        />
      )}
      <Text
        numberOfLines={1}
        style={{
          ...NO3Y_FONT.regular,
          fontSize: 16,
          lineHeight: 20,
          flex: 1,
          minWidth: 0,
          color: props.palette.titleInk,
        }}
      >
        {thread.title}
      </Text>
      <No3yStatusMark kind={statusKind} palette={props.palette} idleMode="dot" />
    </Pressable>
  );
}

function TreeChevron(props: {
  readonly project: boolean;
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
        {props.project ? (
          <Svg width={16} height={16} viewBox="0 0 14 14">
            <Path
              d="M7 8.75C7.92231 8.75 10.5 5.25003 10.5 5.25003L3.5 5.25C3.50854 5.26159 6.07917 8.75 7 8.75Z"
              fill={props.palette.sectionInk}
              stroke={props.palette.sectionInk}
              strokeWidth={0.875}
              strokeLinejoin="round"
            />
          </Svg>
        ) : (
          <HugeIcon icon={ChevronDownIcon} size={14} color={props.palette.sectionInk} filled />
        )}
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
  const { label, icon, unit } = SECTIONS[props.section];
  const labelProps = {
    label,
    icon,
    count: props.count,
    unit,
    isFirst: props.isFirst,
    collapsed: props.collapsed,
    onPress: () => props.onToggle(props.section),
  };
  /* fork:begin no3y-projects-grid — see .fork/customizations.yaml#no3y-projects-grid */
  if (props.section === "sprints") return <ProjectsSectionLabel {...labelProps} />;
  /* fork:end no3y-projects-grid */
  return <No3ySectionLabel {...labelProps} />;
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
  readonly project: EnvironmentProject | null;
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
  /** Opens the host, or one of its children from the arm. */
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onOpenThreads: (thread: EnvironmentThreadShell) => void;
  readonly onToggleTree: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const { thread, counts, tree, pullRequest, morePullRequests } = props.item;
  const counted = countsLabel(counts);
  const hasTree = tree.branches.length > 0;
  const project = isSprintThread(thread.source);
  const selectedThreadKey = props.selectedThreadKey ?? (project ? props.lastThreadKey : null);
  const selected = scopedThreadKey(thread.environmentId, thread.id) === selectedThreadKey;
  const projectStatus = project ? liftedHostStatus(props.item) : null;
  // A row showing a message match keeps to it; the tree waits for the search to clear.
  const treeShown = hasTree && props.treeCollapsed === false && !props.searchMatch;
  const hasMeta = !project && (pullRequest !== null || counted !== "");
  const moreLabel = `${tree.more} more ${tree.more === 1 ? "thread" : "threads"}`;
  const treeLines: ReadonlyArray<{ readonly key: string; readonly node: ReactNode }> = treeShown
    ? [
        ...tree.branches.map((branch) => ({
          key: scopedThreadKey(branch.thread.environmentId, branch.thread.id),
          node: project ? (
            <ProjectThreadRow
              branch={branch}
              provider={props.resolveProviderInstance(branch.thread)}
              providers={props.providersByEnvironmentId.get(branch.thread.environmentId)}
              selected={
                scopedThreadKey(branch.thread.environmentId, branch.thread.id) === selectedThreadKey
              }
              palette={palette}
              onOpen={props.onOpen}
            />
          ) : (
            <BranchRow branch={branch} palette={palette} onOpen={props.onOpen} />
          ),
        })),
        ...(tree.more > 0
          ? [
              {
                key: "more",
                node: (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${moreLabel}, open the Threads sheet`}
                    onPress={() => props.onOpenThreads(thread)}
                    style={({ pressed }) => ({
                      paddingLeft: project ? 38 : BRANCH_INSET,
                      minHeight: project ? 44 : undefined,
                      justifyContent: "center",
                      opacity: pressed ? 0.65 : 1,
                    })}
                  >
                    <Text style={{ ...meta, fontSize: project ? 15 : 13, color: palette.metaInk }}>
                      {`+${moreLabel}`}
                    </Text>
                  </Pressable>
                ),
              },
            ]
          : []),
      ]
    : [];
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
          accessibilityLabel={
            projectStatus
              ? projectAccessibilityLabel(props.item, projectStatus)
              : counted === ""
                ? thread.title
                : `${thread.title}, ${counted}`
          }
          accessibilityState={{ selected }}
          // Only coordinator branches are nested inside the host button.
          accessibilityActions={[
            ...(hasTree && props.treeCollapsed !== null && !props.searchMatch
              ? [{ name: "tree", label: props.treeCollapsed ? "Show threads" : "Collapse threads" }]
              : []),
            ...(!project && treeShown
              ? tree.branches.map((branch, index) => ({
                  name: `branch:${index}`,
                  label: `Open ${branch.thread.title}`,
                }))
              : []),
            ...(!project && treeShown && tree.more > 0
              ? [{ name: "threads", label: "Open Threads sheet" }]
              : []),
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === "tree") props.onToggleTree(thread);
            if (nativeEvent.actionName === "threads") props.onOpenThreads(thread);
            const branch = nativeEvent.actionName.startsWith("branch:")
              ? tree.branches[Number(nativeEvent.actionName.slice("branch:".length))]
              : undefined;
            if (branch !== undefined) props.onOpen(branch.thread);
          }}
          onPress={() => props.onOpen(thread)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderRadius: 14,
            paddingLeft: 8,
            paddingRight: 10,
            paddingVertical: project ? 10 : 12,
            backgroundColor: selected
              ? palette.rowSelected
              : pressed
                ? palette.rowPressed
                : "transparent",
          })}
        >
          <View style={{ flex: 1, minWidth: 0, gap: LINE_GAP }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {project ? (
                <No3ySprintTile sprint={thread} size={SPRINT_TILE_HEIGHT} />
              ) : props.project === null ? (
                <View style={{ width: 16, height: 16 }} />
              ) : (
                <ProjectFavicon
                  environmentId={thread.environmentId}
                  faviconPath={props.project.faviconPath}
                  projectIcon={props.project.projectIcon}
                  size={16}
                  projectTitle={props.project.title}
                  workspaceRoot={props.project.workspaceRoot}
                />
              )}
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
                  project={project}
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
            {hasMeta ? (
              <TreeLine
                rail={treeShown ? "through" : null}
                gapAbove={RAIL_START_GAP}
                color={palette.metaInk}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingLeft: META_INSET,
                  }}
                >
                  {pullRequest === null ? null : (
                    <RowPullRequestChip chip={pullRequestRowChip(pullRequest)} palette={palette} />
                  )}
                  {morePullRequests > 0 ? (
                    <Text
                      accessibilityLabel={`${morePullRequests} more pull requests`}
                      style={{ ...meta, color: palette.metaInk }}
                    >
                      {`+${morePullRequests}`}
                    </Text>
                  ) : null}
                  {counted === "" ? null : <HostCounts counts={counts} palette={palette} />}
                </View>
              </TreeLine>
            ) : null}
            {!project &&
              treeLines.map((line, index) => (
                <TreeLine
                  key={line.key}
                  rail={index === treeLines.length - 1 ? "last" : "branch"}
                  gapAbove={hasMeta || index > 0 ? LINE_GAP : RAIL_START_GAP}
                  color={palette.metaInk}
                >
                  {line.node}
                </TreeLine>
              ))}
          </View>
          {/* Under an open tree, centred on the title line, so it can't read as a branch's mark. */}
          <View style={!project && treeShown ? { alignSelf: "flex-start", marginTop: -1 } : null}>
            <No3yStatusMark
              kind={projectStatus ? projectStatus.kind : props.item.statusKind}
              palette={palette}
              idleMode="dot"
            />
          </View>
        </Pressable>
      </Menu>
      {project && treeShown ? (
        <View style={{ paddingBottom: 10 }}>
          {treeLines.map((line) => (
            <View key={line.key}>{line.node}</View>
          ))}
        </View>
      ) : null}
    </View>
  );
});
