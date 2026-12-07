/**
 * A sprint's or coordinator's Threads sheet — see `.fork/customizations.yaml#no3y-sprint-threads-sheet`
 * (iOS kit 35:1352): its children in the Mac panel's sections, search, a filter / sort menu and
 * the standard row swipes. A tap closes the sheet and pushes the child over the host.
 */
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
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  TextInput,
  View,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { GestureDetector, useNativeGesture } from "react-native-gesture-handler";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../src/components/ui/AppText";
import { SegmentedControl } from "../src/components/ui/SegmentedControl";
import { createSwipeRowActivation } from "../src/features/home/swipe-row-activation";
import {
  SwipeableScrollGateProvider,
  useSwipeableScrollGate,
} from "../src/features/home/thread-swipe-actions";
import { useThreadListActions } from "../src/features/home/useThreadListActions";
import { startOpeningDetail } from "../src/features/layout/workspace/useSelectWorkspaceDetail";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useThreadRowProviderInstanceResolver } from "../src/features/threads/thread-provider-instance";
import { useOpenThreadPullRequests } from "../src/features/threads/use-open-thread-pull-requests";
import { useThreadListNow } from "../src/features/threads/use-thread-list-now";
import { relativeTime } from "../src/lib/time";
import { uuidv4 } from "../src/lib/uuid";
import { useProjects } from "../src/state/entities";
import { threadListEnvironmentsAtom } from "../src/state/presentation";
import { threadFamilies } from "../src/state/threads";
import { flatGlassPalette, NO3Y_CONTROL_SIZE, NO3Y_FONT } from "./flatGlassTheme";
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
import { claimNo3yKeyboard } from "./no3yKeyboardOwner";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";
import { No3yThreadRow } from "./No3yThreadRow";
import { useNo3yHostChildren, useNo3yHostFamily, useNo3yHostKind } from "./useNo3yThreadHost";

type Segment = "threads" | "pullRequests" | "notes";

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
      readonly statusKind: SidebarV2CardStatusKind | null;
    };

const ESTIMATED_HOST_SHEET_ROW_HEIGHT = 64;
const HOST_SHEET_DRAW_DISTANCE = 400;

const SEGMENTS: ReadonlyArray<{ readonly value: Segment; readonly label: string }> = [
  { value: "threads", label: "Threads" },
  { value: "pullRequests", label: "PRs" },
  { value: "notes", label: "Notes" },
];

/** The filter menu's actions, and what each one does by its id. */
function filterMenu(input: {
  readonly status: No3yHostStatusFilter;
  readonly projectId: string | null;
  readonly projects: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  readonly sort: HostChildSort;
  readonly setStatus: (status: No3yHostStatusFilter) => void;
  readonly setProjectId: (projectId: string | null) => void;
  readonly setSort: (sort: HostChildSort) => void;
}): { readonly actions: MenuAction[]; readonly handlers: ReadonlyMap<string, () => void> } {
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
  const actions = [
    section(
      "status",
      "Status",
      NO3Y_HOST_STATUS_FILTERS.map((option) =>
        item(`status:${option.id}`, option.label, input.status === option.id, () =>
          input.setStatus(option.id),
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

export function No3yHostThreadsSheet({
  route,
}: StaticScreenProps<{ readonly environmentId: string; readonly threadId: string }>) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const environmentId = EnvironmentId.make(route.params.environmentId);
  const threadId = ThreadId.make(route.params.threadId);
  const kind = useNo3yHostKind({ environmentId, threadId });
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
  const swipeRowActivation = useMemo(() => createSwipeRowActivation(), []);
  const activationTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(activationTimerRef.current), []);

  const [segment, setSegment] = useState<Segment>("threads");
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<No3yHostStatusFilter>("all");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [sort, setSort] = useState<HostChildSort>("activity");
  const [folded, setFolded] = useState<ReadonlySet<HostChildGroupKey>>(() => new Set(["settled"]));

  useNo3yHostFamily(environmentId, threadId, true);

  const all = useMemo(
    () => groupNo3yHostThreads(threads, { environmentId, threadId }, { now, sort }),
    [threads, environmentId, threadId, now, sort],
  );
  const childProjects = useMemo(() => {
    const childProjectIds = new Set(
      all.flatMap((group) => group.rows.map((row) => row.thread.projectId)),
    );
    return projects
      .filter(
        (project) => project.environmentId === environmentId && childProjectIds.has(project.id),
      )
      .map((project) => ({ id: project.id, title: project.title }));
  }, [all, projects, environmentId]);
  // A project whose threads all left no longer narrows the list, or the menu could not clear it.
  const activeProjectId =
    projectId !== null && childProjects.some((project) => project.id === projectId)
      ? projectId
      : null;
  const groups = useMemo(
    () =>
      filterNo3yHostThreads(all, {
        query: searching ? query : "",
        status,
        projectId: activeProjectId,
      }),
    [all, searching, query, status, activeProjectId],
  );
  const items = useMemo<ReadonlyArray<HostSheetListItem>>(() => {
    const flattened: HostSheetListItem[] = [];
    groups.forEach((group, index) => {
      const collapsed = folded.has(group.key);
      flattened.push({
        type: "section",
        key: `section:${group.key}`,
        groupKey: group.key,
        count: group.rows.length,
        isFirst: index === 0,
        collapsed,
      });
      if (!collapsed) {
        for (const { thread, statusKind } of group.rows) {
          flattened.push({
            type: "row",
            key: `${thread.environmentId}:${thread.id}`,
            thread,
            statusKind,
          });
        }
      }
    });
    return flattened;
  }, [groups, folded]);
  const activeSegment = kind === "sprint" ? segment : "threads";

  const activateVisibleRows = useCallback(
    (rows: ReadonlyArray<HostSheetListItem>) => {
      const state = listRef.current?.getState();
      if (state === undefined || !(state.end >= 0)) return;
      swipeRowActivation.activate(
        rows.slice(Math.max(0, state.start - 2), state.end + 3).map((row) => row.key),
      );
    },
    [swipeRowActivation],
  );
  const handleScrollBeginDrag = useCallback(() => {
    openSwipeableRef.current?.close();
  }, []);
  const handleListScroll = useCallback(
    (_event: NativeSyntheticEvent<NativeScrollEvent>) => {
      clearTimeout(activationTimerRef.current);
      activationTimerRef.current = setTimeout(
        () => activateVisibleRows(listRef.current?.getState().data ?? []),
        200,
      );
    },
    [activateVisibleRows],
  );
  const trackListTouches = useCallback(
    (event: GestureResponderEvent, started: boolean) => {
      const { changedTouches, touches } = event.nativeEvent;
      swipeRowActivation.trackTouches(
        started ? changedTouches.map((touch) => String(touch.identifier)) : [],
        touches.map((touch) => String(touch.identifier)),
      );
    },
    [swipeRowActivation],
  );
  const { swipeEnabled, scrollGateHandlers } = useSwipeableScrollGate({
    onScroll: handleListScroll,
    onScrollBeginDrag: handleScrollBeginDrag,
  });
  useEffect(() => {
    if (swipeEnabled) activateVisibleRows(items);
  }, [activateVisibleRows, swipeEnabled, items]);

  const openThread = useCallback(
    (params: ReactNavigation.RootParamList["Thread"]) => {
      // Begin loading the target thread immediately before the sheet dismissal animates.
      startOpeningDetail({ name: "Thread", params });
      navigation.goBack();
      navigation.dispatch(StackActions.push("Thread", params));
    },
    [navigation],
  );
  const openChild = useCallback(
    (thread: EnvironmentThreadShell) =>
      openThread({ environmentId: String(thread.environmentId), threadId: String(thread.id) }),
    [openThread],
  );
  const newThreadOnBranch = useCallback(
    (thread: EnvironmentThreadShell) =>
      openThread({
        draft: {
          requestId: uuidv4(),
          environmentId: String(thread.environmentId),
          projectId: String(thread.projectId),
          branch: thread.branch,
          worktreePath: thread.worktreePath,
        },
      }),
    [openThread],
  );
  const handleSwipeableWillOpen = useCallback((methods: SwipeableMethods) => {
    if (openSwipeableRef.current !== methods) openSwipeableRef.current?.close();
    openSwipeableRef.current = methods;
  }, []);
  const handleSwipeableClose = useCallback((methods: SwipeableMethods) => {
    if (openSwipeableRef.current === methods) openSwipeableRef.current = null;
  }, []);
  const toggleGroup = useCallback((groupKey: HostChildGroupKey) => {
    setFolded((previous) => {
      const next = new Set(previous);
      if (!next.delete(groupKey)) next.add(groupKey);
      return next;
    });
  }, []);

  const menu = filterMenu({
    status,
    projectId: activeProjectId,
    projects: childProjects,
    sort,
    setStatus,
    setProjectId,
    setSort,
  });

  const closeSearch = () => {
    setQuery("");
    setSearching(false);
  };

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
            accessibilityLabel="Search threads"
            value={query}
            onChangeText={setQuery}
            placeholder="Search threads"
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
      ) : (
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{
            flex: 1,
            paddingLeft: 4,
            ...NO3Y_FONT.medium,
            fontSize: 20,
            color: palette.foreground,
          }}
        >
          Threads
        </Text>
      )}
      {searching ? (
        <No3yCircleButton
          palette={palette}
          accessibilityLabel="Close thread search"
          icon={XIcon}
          onPress={closeSearch}
        />
      ) : (
        <No3yCircleButton
          palette={palette}
          accessibilityLabel="Search threads"
          icon={Search01Icon}
          onPress={() => {
            claimNo3yKeyboard("other");
            setSearching(true);
          }}
        />
      )}
      <No3yGlassMenuButton
        palette={palette}
        accessibilityLabel="Filter and sort threads"
        icon={ListFilterIcon}
        filled={false}
        actions={menu.actions}
        onPressAction={(id) => menu.handlers.get(id)?.()}
      />
    </View>
  );

  const renderItem = ({ item }: { readonly item: HostSheetListItem }) => {
    if (item.type === "section") {
      return (
        <No3ySectionLabel
          label={HOST_CHILD_GROUP_LABELS[item.groupKey]}
          count={item.count}
          unit="thread"
          isFirst={item.isFirst}
          collapsed={item.collapsed}
          onToggle={() => toggleGroup(item.groupKey)}
        />
      );
    }
    const { thread, statusKind } = item;
    const snoozed =
      snoozeEnvironmentIds.has(thread.environmentId) && effectiveSnoozed(thread, { now });
    return (
      <No3yThreadRow
        thread={thread}
        variant="child"
        statusKind={statusKind}
        statusSection={undefined}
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
        timeLabel={relativeTime(thread.latestUserMessageAt ?? thread.updatedAt, nowMs)}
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

  const listExtraData = useMemo(
    () => ({
      now,
      providersByEnvironmentId,
      settlementEnvironmentIds,
      snoozeEnvironmentIds,
      snoozePresetsByEnvironmentId,
      pinningEnvironmentIds,
      autoSettleOptOutEnvironmentIds,
      titleRegenerationEnvironmentIds,
      themeAppearance,
    }),
    [
      now,
      providersByEnvironmentId,
      settlementEnvironmentIds,
      snoozeEnvironmentIds,
      snoozePresetsByEnvironmentId,
      pinningEnvironmentIds,
      autoSettleOptOutEnvironmentIds,
      titleRegenerationEnvironmentIds,
      themeAppearance,
    ],
  );

  const emptyMessage =
    activeSegment !== "threads"
      ? "Not on the phone yet. Open this project on your Mac."
      : all.length > 0
        ? "No threads match."
        : familyRead === "pending"
          ? "Loading threads…"
          : familyRead === "failed"
            ? "Could not load these threads."
            : kind === "coordinator"
              ? "This coordinator has not delegated any work."
              : "This project has not started any threads.";

  return (
    // Opaque, unlike the other no3y sheets: each row's swipe actions wait under it on the page
    // colour, and the light sheet glass is paler than that, so rows read as bands.
    <View collapsable={false} style={{ flex: 1, backgroundColor: palette.stageBackground }}>
      {/* Clear of the grabber, which sits in the sheet's top 12pt. */}
      <View style={{ paddingTop: 11 }}>{header}</View>
      {kind === "sprint" ? (
        <View style={{ height: 40, paddingHorizontal: 16 }}>
          <SegmentedControl
            options={SEGMENTS}
            selected={activeSegment}
            onSelect={setSegment}
            role="tab"
          />
        </View>
      ) : null}
      {activeSegment !== "threads" || items.length === 0 ? (
        <View style={{ flex: 1, paddingBottom: Math.max(insets.bottom, 18) + 18 }}>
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
              estimatedItemSize={ESTIMATED_HOST_SHEET_ROW_HEIGHT}
              drawDistance={HOST_SHEET_DRAW_DISTANCE}
              recycleItems
              onLoad={() => activateVisibleRows(items)}
              onTouchStart={(event) => trackListTouches(event, true)}
              onTouchEnd={(event) => trackListTouches(event, false)}
              onTouchCancel={(event) => trackListTouches(event, false)}
              keyboardDismissMode="on-drag"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              {...scrollGateHandlers}
              scrollEventThrottle={16}
              contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
            />
          </GestureDetector>
        </SwipeableScrollGateProvider>
      )}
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
