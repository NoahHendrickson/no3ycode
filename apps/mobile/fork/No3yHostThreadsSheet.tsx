import { threadModelCopy as copy } from "@t3tools/client-runtime/fork-sprint-threads";
import { useMessages } from "gt-react-native";
/**
 * A project's Threads page or a coordinator's sheet — see `.fork/customizations.yaml#no3y-sprint-threads-sheet`
 * (iOS kit 35:1352): its children in the Mac panel's sections, search, a filter / sort menu and
 * the standard row swipes.
 */
import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import SlidersHorizontalIcon from "@hugeicons/core-free-icons/SlidersHorizontalIcon";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { AuthFilesystemReadScope, AuthFilesystemWriteScope } from "@t3tools/contracts/auth";
import { useEnvironmentScope } from "../src/state/session";
import { useThreadShell } from "../src/state/entities";
import type { sprintPullRequestFilters } from "@t3tools/client-runtime/fork-sprint-pull-request-list";
import { useHostPullRequestsPane } from "./No3yHostPullRequests";
import { No3yModelPool } from "./No3yModelPool";
import { useAtomValue } from "@effect/atom-react";
import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import ListFilterIcon from "@hugeicons/core-free-icons/ListFilterIcon";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import XIcon from "@hugeicons/core-free-icons/XIcon";
import type { MenuAction } from "@react-native-menu/menu";
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import {
  HOST_CHILD_GROUP_LABELS,
  HOST_CHILD_SORT_LABELS,
  HOST_CHILD_SORTS,
  type HostChildGroupKey,
  type HostChildSort,
} from "@t3tools/client-runtime/fork-bot-work-roster";
import { effectiveSnoozed, snoozeWakeLabel } from "@t3tools/client-runtime/state/thread-settled";
import { threadFamilyRead } from "@t3tools/client-runtime/state/threads";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useRef, useState } from "react";
import { TextInput, View } from "react-native";
import { GestureDetector, useNativeGesture } from "react-native-gesture-handler";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../src/components/ui/AppText";
import { SymbolView } from "../src/components/ui/AppSymbol";
import { Menu } from "../src/components/ui/Menu";
import { SwipeableScrollGateProvider } from "../src/features/home/thread-swipe-actions";
import { useThreadListActions } from "../src/features/home/useThreadListActions";
import { startOpeningDetail } from "../src/features/layout/workspace/useSelectWorkspaceDetail";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useThreadRowProviderInstanceResolver } from "../src/features/threads/thread-provider-instance";
import { useOpenThreadPullRequests } from "../src/features/threads/use-open-thread-pull-requests";
import { useThreadListNow } from "../src/features/threads/use-thread-list-now";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { uuidv4 } from "../src/lib/uuid";
import { useProjects } from "../src/state/entities";
import { threadListEnvironmentsAtom } from "../src/state/presentation";
import { threadFamilies } from "../src/state/threads";
import { flatGlassPalette, NO3Y_CONTROL_SIZE, NO3Y_FONT } from "./flatGlassTheme";
import { useNo3yTrayRestingInset } from "./No3yBottomTray";
import { HugeIcon } from "./HugeIcon";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { No3yCircleButton } from "./No3yControls";
import { No3yGlassLayer } from "./No3yGlass";
import { No3yGlassMenuButton } from "./No3yGlassMenuButton";
import {
  filterNo3yHostThreads,
  groupNo3yHostThreads,
  NO3Y_HOST_STATUS_FILTERS,
  type No3yHostStatusFilter,
} from "./no3yHostSheet";
import { useNo3ySwipeRowActivation } from "./useNo3ySwipeRowActivation";
import { claimNo3yKeyboard } from "./no3yKeyboardOwner";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";
import { No3yThreadRow } from "./No3yThreadRow";
import {
  useNo3yHostChildren,
  useNo3yHostFamily,
  useNo3yHostSectionFolds,
} from "./useNo3yThreadHost";

const PROJECT_VIEWS = [
  { id: "threads", label: "Threads" },
  { id: "pullRequests", label: "PRs" },
  { id: "notes", label: "Notes" },
] as const;
type ProjectView = (typeof PROJECT_VIEWS)[number]["id"];

type HostSheetListItem =
  | {
      readonly type: "section";
      readonly key: string;
      readonly groupKey: HostChildGroupKey;
      readonly count: number;
      readonly isFirst: boolean;
      readonly collapsed: boolean;
    }
  | {
      readonly type: "row";
      readonly key: string;
      readonly thread: EnvironmentThreadShell;
      readonly groupKey: HostChildGroupKey;
      readonly statusKind: SidebarV2CardStatusKind | null;
    };

const PROJECT_GROUP_ORDER: readonly (HostChildGroupKey | "all")[] = [
  "all",
  "input",
  "working",
  "done",
  "ready",
  "idle",
  "settled",
];
const PROJECT_GROUP_LABELS = { ...HOST_CHILD_GROUP_LABELS, input: "Attention needed" };
const PROJECT_STATUS_FILTERS = [...NO3Y_HOST_STATUS_FILTERS].sort(
  (a, b) => PROJECT_GROUP_ORDER.indexOf(a.id) - PROJECT_GROUP_ORDER.indexOf(b.id),
);
const HOST_SHEET_DRAW_DISTANCE = 400;

/** The filter menu's actions, and what each one does by its id. */
function filterMenu(
  input:
    | ReturnType<typeof sprintPullRequestFilters>
    | {
        readonly project: boolean;
        readonly status: No3yHostStatusFilter;
        readonly projectId: string | null;
        readonly projects: ReadonlyArray<{ readonly id: string; readonly title: string }>;
        readonly sort: HostChildSort;
        readonly setStatus: (status: No3yHostStatusFilter) => void;
        readonly setProjectId: (projectId: string | null) => void;
        readonly setSort: (sort: HostChildSort) => void;
      },
): { readonly actions: MenuAction[]; readonly handlers: ReadonlyMap<string, () => void> } {
  const handlers = new Map<string, () => void>();
  const item = (id: string, title: string, selected: boolean, run: () => void): MenuAction => {
    handlers.set(id, run);
    return { id, title, ...(selected ? { state: "on" as const } : {}) };
  };
  const section = (id: string, title: string, subactions: MenuAction[]): MenuAction => ({
    id,
    title,
    displayInline: true,
    subactions,
  });
  if ("groups" in input) {
    const actions = input.groups
      .filter((group) => group.options.length > 0)
      .map(({ label, options }) =>
        section(
          label,
          label,
          options.map((option) =>
            item(`${label}:${option.key}`, option.label, option.checked, option.onToggle),
          ),
        ),
      );
    if (input.filtered) actions.push(item("clear", "Clear filters", false, input.onClear));
    return { actions, handlers };
  }
  const actions = [
    section(
      "status",
      "Status",
      (input.project ? PROJECT_STATUS_FILTERS : NO3Y_HOST_STATUS_FILTERS).map(({ id, label }) =>
        item(
          `status:${id}`,
          input.project && id !== "all" ? PROJECT_GROUP_LABELS[id] : label,
          input.status === id,
          () => input.setStatus(id),
        ),
      ),
    ),
    ...(input.projects.length > 1
      ? [
          section("project", "Folder", [
            item("project:all", "All folders", input.projectId === null, () =>
              input.setProjectId(null),
            ),
            ...input.projects.map((project) =>
              item(`project:${project.id}`, project.title, input.projectId === project.id, () =>
                input.setProjectId(project.id),
              ),
            ),
          ]),
        ]
      : []),
    section(
      "sort",
      "Sort by",
      HOST_CHILD_SORTS.map((sort) =>
        item(`sort:${sort}`, HOST_CHILD_SORT_LABELS[sort], input.sort === sort, () =>
          input.setSort(sort),
        ),
      ),
    ),
  ];
  return { actions, handlers };
}

type HostThreadsProps = StaticScreenProps<{
  readonly environmentId: string;
  readonly threadId: string;
}>;

export function No3yProjectThreadsPage({ route }: HostThreadsProps) {
  return <No3yHostThreadsList route={route} presentation="page" />;
}

export function No3yHostThreadsSheet({ route }: HostThreadsProps) {
  return <No3yHostThreadsList route={route} presentation="sheet" />;
}

function No3yHostThreadsList({
  route,
  presentation,
}: HostThreadsProps & { readonly presentation: "page" | "sheet" }) {
  const m = useMessages();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const trayInset = useNo3yTrayRestingInset();
  const { project, top, bottom, onBack, dismiss } =
    presentation === "page"
      ? {
          project: true,
          top: insets.top,
          bottom: trayInset,
          onBack: navigation.goBack,
          dismiss: undefined,
        }
      : {
          project: false,
          top: 11,
          bottom: Math.max(insets.bottom, 18),
          onBack: undefined,
          dismiss: navigation.goBack,
        };
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const environmentId = EnvironmentId.make(route.params.environmentId);
  const threadId = ThreadId.make(route.params.threadId);
  const [editingModels, setEditingModels] = useState(false);
  const canRead = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const canWrite = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const host = useThreadShell(project ? scopeThreadRef(environmentId, threadId) : null);
  const canEditModels =
    canRead && canWrite && host?.archivedAt === null && host.worktreePath != null;
  const familyRead = useAtomValue(
    threadFamilies.familyAtom(environmentId, threadId),
    threadFamilyRead,
  );
  const threads = useNo3yHostChildren({ environmentId, threadId });
  const projects = useProjects();
  const now = useThreadListNow(threads);
  const nowMs = Date.parse(now);
  const {
    providersByEnvironmentId,
    settlementEnvironmentIds,
    snoozeEnvironmentIds,
    snoozePresetsByEnvironmentId,
    pinningEnvironmentIds,
    autoSettleOptOutEnvironmentIds,
    titleRegenerationEnvironmentIds,
  } = useAtomValue(threadListEnvironmentsAtom);
  const resolveProviderInstance = useThreadRowProviderInstanceResolver(providersByEnvironmentId);
  const openThreadPullRequests = useOpenThreadPullRequests();
  const actions = useThreadListActions();
  const openSwipeableRef = useRef<SwipeableMethods | null>(null);
  const listRef = useRef<LegendListRef>(null);
  const sheetScrollGesture = useNativeGesture();

  const [activeView, setActiveView] = useState<ProjectView>("threads");
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<No3yHostStatusFilter>("all");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [sort, setSort] = useState<HostChildSort>("activity");
  const folds = useNo3yHostSectionFolds({ environmentId, threadId });

  useNo3yHostFamily(environmentId, threadId, true);

  const all =
    activeView === "pullRequests"
      ? []
      : groupNo3yHostThreads(threads, { environmentId, threadId }, { now, sort });
  const childProjectIds = new Set(
    all.flatMap((group) => group.rows.map((row) => row.thread.projectId)),
  );
  const childProjects = projects
    .filter((project) => project.environmentId === environmentId && childProjectIds.has(project.id))
    .map((project) => ({ id: `${project.environmentId}:${project.id}`, title: project.title }));
  // A project whose threads all left no longer narrows the list, or the menu could not clear it.
  const activeProjectId =
    projectId !== null && childProjects.some((project) => project.id === projectId)
      ? projectId
      : null;
  const groups = filterNo3yHostThreads(all, {
    query: searching ? query : "",
    status,
    projectId: activeProjectId,
  });
  const items: HostSheetListItem[] = [];
  const sections = project
    ? [...groups].sort(
        (a, b) => PROJECT_GROUP_ORDER.indexOf(a.key) - PROJECT_GROUP_ORDER.indexOf(b.key),
      )
    : groups;
  sections.forEach((group, index) => {
    const collapsed = folds.folded(group.key);
    items.push({
      type: "section",
      key: `section:${group.key}`,
      groupKey: group.key,
      count: group.rows.length,
      isFirst: index === 0,
      collapsed,
    });
    if (!collapsed) {
      for (const { thread, statusKind } of group.rows) {
        items.push({
          type: "row",
          key: `${thread.environmentId}:${thread.id}`,
          thread,
          groupKey: group.key,
          statusKind,
        });
      }
    }
  });
  const activeLabel =
    PROJECT_VIEWS.find((view) => view.id === activeView)?.label ?? PROJECT_VIEWS[0].label;

  const { swipeEnabled, swipeRowActivation, activateVisibleRows, listHandlers } =
    useNo3ySwipeRowActivation({
      listRef,
      items,
      onScrollBeginDrag: () => openSwipeableRef.current?.close(),
    });

  const openThread = (params: ReactNavigation.RootParamList["Thread"]) => {
    startOpeningDetail({ name: "Thread", params });
    dismiss?.();
    navigation.dispatch(StackActions.push("Thread", params));
  };
  const openChild = (thread: EnvironmentThreadShell) =>
    openThread({ environmentId: String(thread.environmentId), threadId: String(thread.id) });
  const newThreadOnBranch = (thread: EnvironmentThreadShell) =>
    openThread({
      draft: {
        requestId: uuidv4(),
        environmentId: String(thread.environmentId),
        projectId: String(thread.projectId),
        branch: thread.branch,
        worktreePath: thread.worktreePath,
      },
    });
  const handleSwipeableWillOpen = (methods: SwipeableMethods) => {
    if (openSwipeableRef.current !== methods) openSwipeableRef.current?.close();
    openSwipeableRef.current = methods;
  };
  const handleSwipeableClose = (methods: SwipeableMethods) => {
    if (openSwipeableRef.current === methods) openSwipeableRef.current = null;
  };

  const prPane = useHostPullRequestsPane({
    active: activeView === "pullRequests",
    environmentId,
    threadId,
    threads,
    familyRead,
    now: nowMs,
    palette,
    paddingBottom: bottom + 18,
    onOpenThread: openChild,
    renderEmpty: (text) => <Quiet palette={palette}>{text}</Quiet>,
  });
  const pane = prPane ?? {
    searchLabel: "Search threads",
    closeLabel: "Close thread search",
    filterLabel: "Filter and sort threads",
    query,
    setQuery,
    filters: {
      project,
      status,
      projectId: activeProjectId,
      projects: childProjects,
      sort,
      setStatus,
      setProjectId,
      setSort,
    },
  };
  const menu = filterMenu(pane.filters);

  const closeSearch = () => {
    pane.setQuery("");
    setSearching(false);
  };

  const titleStyle = { ...NO3Y_FONT.medium, fontSize: 20, color: palette.foreground };
  const header = (
    <View
      style={{
        height: 64,
        paddingHorizontal: 16,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      {onBack ? (
        <No3yCircleButton
          palette={palette}
          accessibilityLabel="Back"
          icon={ArrowLeft01Icon}
          onPress={onBack}
        />
      ) : null}
      {searching ? (
        <View
          style={{
            flex: 1,
            height: NO3Y_CONTROL_SIZE,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 14,
          }}
        >
          <No3yGlassLayer radius={NO3Y_CONTROL_SIZE / 2} />
          <HugeIcon icon={Search01Icon} size={20} color={palette.foreground} filled />
          <TextInput
            accessibilityLabel={pane.searchLabel}
            value={pane.query}
            onChangeText={pane.setQuery}
            placeholder={pane.searchLabel}
            placeholderTextColor={palette.faintInk}
            autoFocus
            onFocus={() => claimNo3yKeyboard("other")}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            className="font-sans"
            style={{
              flex: 1,
              ...NO3Y_FONT.regular,
              fontSize: 14,
              color: palette.foreground,
              paddingVertical: 0,
            }}
          />
        </View>
      ) : project ? (
        <View style={{ flex: 1, alignItems: "flex-start", paddingLeft: 4 }}>
          <Menu
            accessible
            accessibilityRole="button"
            accessibilityLabel={`Switch project view, ${activeLabel}`}
            actions={PROJECT_VIEWS.map(({ id, label }) => ({
              id,
              title: label,
              state: id === activeView ? "on" : "off",
            }))}
            onPressAction={({ nativeEvent }) => {
              const view = PROJECT_VIEWS.find(({ id }) => id === nativeEvent.event);
              if (view) setActiveView(view.id);
            }}
          >
            <View
              style={{
                height: NO3Y_CONTROL_SIZE,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Text numberOfLines={1} style={{ ...titleStyle, flexShrink: 1 }}>
                {activeLabel}
              </Text>
              <SymbolView
                name={{ ios: "chevron.up.chevron.down", android: "keyboard_arrow_down" }}
                size={18}
                tintColor={palette.foreground}
                type="monochrome"
              />
            </View>
          </Menu>
        </View>
      ) : (
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{ ...titleStyle, flex: 1, paddingLeft: 4 }}
        >
          Threads
        </Text>
      )}
      {activeView !== "notes" ? (
        <>
          {!searching && activeView === "threads" && canEditModels ? (
            <No3yCircleButton
              palette={palette}
              accessibilityLabel={m(copy.models)}
              icon={SlidersHorizontalIcon}
              onPress={() => setEditingModels(true)}
            />
          ) : null}
          {searching ? (
            <No3yCircleButton
              palette={palette}
              accessibilityLabel={pane.closeLabel}
              icon={XIcon}
              onPress={closeSearch}
            />
          ) : (
            <No3yCircleButton
              palette={palette}
              accessibilityLabel={pane.searchLabel}
              icon={Search01Icon}
              onPress={() => {
                claimNo3yKeyboard("other");
                setSearching(true);
              }}
            />
          )}
          <No3yGlassMenuButton
            palette={palette}
            accessibilityLabel={pane.filterLabel}
            selected={prPane?.filters.filtered}
            icon={ListFilterIcon}
            filled={false}
            actions={menu.actions}
            onPressAction={(id) => menu.handlers.get(id)?.()}
          />
        </>
      ) : null}
    </View>
  );

  const renderItem = ({ item }: { readonly item: HostSheetListItem }) => {
    if (item.type === "section") {
      return (
        <No3ySectionLabel
          label={(project ? PROJECT_GROUP_LABELS : HOST_CHILD_GROUP_LABELS)[item.groupKey]}
          count={item.count}
          unit="thread"
          isFirst={item.isFirst}
          inProjectSheet={project}
          collapsed={item.collapsed}
          onPress={() => folds.toggle(item.groupKey)}
        />
      );
    }
    const { thread, statusKind } = item;
    const snoozed =
      snoozeEnvironmentIds.has(thread.environmentId) && effectiveSnoozed(thread, { now });
    return (
      <No3yThreadRow
        thread={thread}
        variant={project ? "projectChild" : "child"}
        statusKind={statusKind}
        statusSection={item.groupKey === "working" ? "working" : undefined}
        selected={false}
        snoozed={snoozed}
        snoozeWakeLabelText={
          snoozed && thread.snoozedUntil != null
            ? snoozeWakeLabel(thread.snoozedUntil, { now })
            : undefined
        }
        pinned={thread.pinnedAt != null}
        wokeAt={null}
        hasQueuedMessages={false}
        snoozePresetMinute={now}
        // The time the "Last activity" sort orders by (shared HostChildSort).
        timeLabel={formatCompactRelativeTime(
          thread.latestUserMessageAt ?? thread.updatedAt,
          m,
          nowMs,
        )}
        project={null}
        providerInstance={resolveProviderInstance(thread)}
        providers={providersByEnvironmentId.get(thread.environmentId)}
        environmentLabel={null}
        settlementSupported={settlementEnvironmentIds.has(thread.environmentId)}
        snoozeSupported={snoozeEnvironmentIds.has(thread.environmentId)}
        snoozePresets={snoozePresetsByEnvironmentId.get(thread.environmentId)}
        pinningSupported={pinningEnvironmentIds.has(thread.environmentId)}
        autoSettleOptOutSupported={autoSettleOptOutEnvironmentIds.has(thread.environmentId)}
        titleRegenerationSupported={titleRegenerationEnvironmentIds.has(thread.environmentId)}
        activationKey={item.key}
        simultaneousSwipeGesture={sheetScrollGesture}
        onSelectThread={openChild}
        onOpenThreadPullRequests={openThreadPullRequests}
        onDeleteThread={actions.confirmDeleteThread}
        onArchiveThread={actions.archiveThread}
        onRenameThread={actions.renameThread}
        onRegenerateThreadTitle={actions.regenerateThreadTitle}
        onNewThreadOnBranch={newThreadOnBranch}
        onSettleThread={actions.settleThread}
        onSnoozeThread={actions.snoozeThread}
        onUnsnoozeThread={actions.unsnoozeThread}
        onUnsettleThread={actions.unsettleThread}
        onPinThread={actions.pinThread}
        onUnpinThread={actions.unpinThread}
        onSetThreadAutoSettle={actions.setThreadAutoSettle}
        onSwipeableWillOpen={handleSwipeableWillOpen}
        onSwipeableClose={handleSwipeableClose}
      />
    );
  };

  const listExtraData = {
    now,
    providersByEnvironmentId,
    settlementEnvironmentIds,
    snoozeEnvironmentIds,
    snoozePresetsByEnvironmentId,
    pinningEnvironmentIds,
    autoSettleOptOutEnvironmentIds,
    titleRegenerationEnvironmentIds,
    themeAppearance,
  };

  const emptyMessage =
    activeView === "notes"
      ? "Not on the phone yet. Open this project on your Mac."
      : all.length > 0
        ? "No threads match."
        : familyRead === "pending"
          ? "Loading threads…"
          : familyRead === "failed"
            ? "Could not load these threads."
            : !project
              ? "This coordinator has not delegated any work."
              : "This project has not started any threads.";

  if (editingModels && canEditModels && host?.worktreePath)
    return (
      <No3yModelPool
        host={host}
        cwd={host.worktreePath}
        palette={palette}
        now={nowMs}
        bottomInset={bottom}
        onClose={() => setEditingModels(false)}
      />
    );
  return (
    // Match the opaque background behind each row's swipe actions.
    <View collapsable={false} style={{ flex: 1, backgroundColor: palette.stageBackground }}>
      <View style={{ paddingTop: top }}>{header}</View>
      {prPane?.body ??
        (activeView === "notes" ? (
          <View style={{ flex: 1, paddingBottom: bottom + 18 }}>
            <Quiet palette={palette}>{emptyMessage}</Quiet>
          </View>
        ) : (
          <SwipeableScrollGateProvider enabled={swipeEnabled} activation={swipeRowActivation}>
            <GestureDetector gesture={sheetScrollGesture}>
              <LegendList
                ref={listRef}
                style={{ flex: 1 }}
                data={items}
                extraData={listExtraData}
                renderItem={renderItem}
                keyExtractor={(item) => item.key}
                getItemType={(item) => item.type}
                ListEmptyComponent={<Quiet palette={palette}>{emptyMessage}</Quiet>}
                estimatedItemSize={64}
                drawDistance={HOST_SHEET_DRAW_DISTANCE}
                recycleItems
                onLoad={() => activateVisibleRows(items)}
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                {...listHandlers}
                scrollEventThrottle={16}
                contentContainerStyle={{ paddingBottom: bottom + 18 }}
              />
            </GestureDetector>
          </SwipeableScrollGateProvider>
        ))}
    </View>
  );
}

function Quiet(props: {
  readonly palette: ReturnType<typeof flatGlassPalette>;
  readonly children: string;
}) {
  return (
    <Text
      style={{
        paddingHorizontal: 20,
        paddingTop: 16,
        ...NO3Y_FONT.regular,
        fontSize: 14,
        lineHeight: 18,
        color: props.palette.quietInk,
      }}
    >
      {props.children}
    </Text>
  );
}
