/**
 * Projects, a no3y Home tab: every project as a row with its thread previews, or as a grid of
 * tiles — see `.fork/customizations.yaml#no3y-mobile-redesign`, `#no3y-home-sprint-tree` and
 * `#no3y-projects-grid`. Threads leaves projects and all their work out.
 */
import { useAtomValue } from "@effect/atom-react";
import { AnimatedLegendList } from "@legendapp/list/reanimated";
import { StackActions, useFocusEffect, useNavigation } from "@react-navigation/native";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EmptyState } from "../src/components/ui/EmptyState";
import {
  useAtomValueWhileVisible,
  useHomeRouteVisible,
} from "../src/features/home/home-route-visibility";
import { useThreadListActions } from "../src/features/home/useThreadListActions";
import { startOpeningDetail } from "../src/features/layout/workspace/useSelectWorkspaceDetail";
import {
  currentWorkspaceSelections,
  hydrateWorkspaceSelections,
} from "../src/features/layout/workspace/workspace-selection-store";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useThreadRowProviderInstanceResolver } from "../src/features/threads/thread-provider-instance";
import { useSidebarRowThreadKey } from "../src/features/threads/useSidebarRowThreadKey";
import { useThreadListNow } from "../src/features/threads/use-thread-list-now";
import { scopedThreadKey } from "../src/lib/scopedEntities";
import { threadListEnvironmentsAtom } from "../src/state/presentation";
import { steadyNavigationThreadShellsAtom } from "../src/state/threads";
import { flatGlassPalette } from "./flatGlassTheme";
import {
  listNo3yProjects,
  no3yProjectsItemsAreEqual,
  no3yProjectsListItems,
  type No3yProjectsListItem,
} from "./mobileStatusGrouping";
import { useNo3yDock } from "./no3yBottomNavEnabled";
import { no3yDockClearance } from "./no3yDockMove";
import { No3yHostRow } from "./No3yHostSections";
import { NO3Y_LAYOUT } from "./no3yMotion";
import { No3yProjectsGridRow } from "./No3yProjectsGrid";
import { No3yProjectsHeader } from "./No3yScreenHeader";
import { useNo3yCollapsedHostTrees } from "./useNo3yCollapsedHostTrees";
import { useNo3yProjectsGrid } from "./useNo3yProjectsGrid";

/** The thread last open, whose row reads as selected on the way back. */
function useLastThreadKey(): string | null {
  const [rememberedKey, setRememberedKey] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      void hydrateWorkspaceSelections().then(() => {
        const { threads, threadsDraft } = currentWorkspaceSelections();
        setRememberedKey(
          threads && !threadsDraft ? `${threads.environmentId}:${threads.threadId}` : null,
        );
      });
    }, []),
  );
  return rememberedKey;
}

export function No3yProjectsTab() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const dock = useNo3yDock();
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const visible = useHomeRouteVisible();
  const threads = useAtomValueWhileVisible(steadyNavigationThreadShellsAtom, visible);
  const { providersByEnvironmentId } = useAtomValue(threadListEnvironmentsAtom);
  const resolveProviderInstance = useThreadRowProviderInstanceResolver(providersByEnvironmentId);
  const actions = useThreadListActions();
  const hostTrees = useNo3yCollapsedHostTrees();
  const grid = useNo3yProjectsGrid();
  const lastThreadKey = useLastThreadKey();
  const listedKey = useSidebarRowThreadKey(lastThreadKey);
  const nowIso = useThreadListNow(threads, visible);
  const items = useMemo(
    () => no3yProjectsListItems(listNo3yProjects({ threads, now: nowIso }), grid.on),
    [threads, nowIso, grid.on],
  );

  // Pushed over Home, as Chat pushes its threads, so back returns to this tab.
  const openThread = (thread: EnvironmentThreadShell) => {
    const detail = {
      name: "Thread",
      params: { environmentId: String(thread.environmentId), threadId: String(thread.id) },
    } as const;
    startOpeningDetail(detail);
    navigation.dispatch(StackActions.push("Thread", detail.params));
  };

  const renderItem = ({ item }: { readonly item: No3yProjectsListItem }) => {
    if (item.type === "no3y-projects-grid-row") {
      return (
        <No3yProjectsGridRow
          hosts={item.hosts}
          selectedThreadKey={null}
          onOpen={openThread}
          onRename={actions.renameThread}
          onArchive={actions.archiveThread}
        />
      );
    }
    return (
      <No3yHostRow
        item={item}
        lastThreadKey={
          lastThreadKey !== null &&
          item.tree.branches.some(
            ({ thread }) => scopedThreadKey(thread.environmentId, thread.id) === lastThreadKey,
          )
            ? lastThreadKey
            : listedKey
        }
        resolveProviderInstance={resolveProviderInstance}
        providersByEnvironmentId={providersByEnvironmentId}
        treeCollapsed={
          hostTrees.loaded
            ? hostTrees.collapsed.includes(
                scopedThreadKey(item.thread.environmentId, item.thread.id),
              )
            : null
        }
        onOpen={openThread}
        onOpenThreads={(host) => {
          navigation.dispatch(
            StackActions.push("No3yProjectThreads", {
              environmentId: String(host.environmentId),
              threadId: String(host.id),
            }),
          );
        }}
        onToggleTree={(host) => hostTrees.toggle(scopedThreadKey(host.environmentId, host.id))}
        onRename={actions.renameThread}
        onArchive={actions.archiveThread}
      />
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.stageBackground }}>
      <No3yProjectsHeader grid={grid.on} onToggleGrid={grid.toggle} />
      <AnimatedLegendList
        data={items}
        renderItem={renderItem}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        itemsAreEqual={no3yProjectsItemsAreEqual}
        // A folded or archived project moves the others along rather than jumping.
        itemLayoutAnimation={NO3Y_LAYOUT}
        estimatedItemSize={grid.on ? 80 : 160}
        extraData={{
          themeAppearance,
          lastThreadKey,
          listedKey,
          providersByEnvironmentId,
          collapsedHostTrees: hostTrees.loaded ? hostTrees.collapsed : null,
        }}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: 4,
          paddingBottom: no3yDockClearance(dock, Math.max(insets.bottom, 18) + 18, 18),
        }}
        ListEmptyComponent={
          <EmptyState
            title="No projects yet"
            detail="Start one with New project on your computer and it shows here."
            variant="plain"
          />
        }
      />
    </View>
  );
}
