/**
 * New agent on no3y iPhone: project glass rows collapse into a top dropdown with "What should we
 * do?" below once picked, plus worktree/branch/machine pills above the composer — see
 * `.fork/customizations.yaml#no3y-mobile-redesign`.
 */
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import FolderTreeIcon from "@hugeicons/core-free-icons/FolderTreeIcon";
import GitBranchIcon from "@hugeicons/core-free-icons/GitBranchIcon";
import LaptopIcon from "@hugeicons/core-free-icons/LaptopIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { useNavigation } from "@react-navigation/native";
import { pickableProjectGroups } from "@t3tools/client-runtime/state/project-grouping";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { GlassContainer } from "expo-glass-effect";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Pressable,
  View,
  type AccessibilityState,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import { KeyboardController, useKeyboardState } from "react-native-keyboard-controller";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  ReduceMotion,
  type AnimatedStyle,
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { ProjectFavicon } from "../src/components/ProjectFavicon";
import { AppText as Text } from "../src/components/ui/AppText";
import * as Dialog from "../src/components/ui/Dialog";
import type { HomeProjectScope } from "../src/features/home/homeThreadList";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import {
  resolveNewTaskBranchLabel,
  resolveNewTaskWorkspaceLabel,
} from "../src/features/threads/new-task-context-presentation";
import {
  useAtomValueWhileVisible,
  useHomeRouteVisible,
} from "../src/features/home/home-route-visibility";
import { useNewTaskFlow } from "../src/features/threads/new-task-flow-provider";
import {
  getProjectScopeSelectionTarget,
  resolveNewTaskScratchOption,
} from "../src/features/threads/new-task-project-selection";
import { resolveProjectThreadCreationBranch } from "../src/features/threads/projectThreadCreationValidation";
import { NATIVE_LIQUID_GLASS_SUPPORTED } from "../src/native/native-glass";
import { useServerConfigs } from "../src/state/entities";
import { projectEnvironment } from "../src/state/projects";
import { steadyNavigationThreadShellsAtom } from "../src/state/threads";
import { useAtomCommand } from "../src/state/use-atom-command";
import { useRemoteConnectionStatus } from "../src/state/use-remote-environment-registry";
import { useNo3ySentChats } from "./no3yChatTagging";
import { setNo3yCoordinatorDraft, useNo3yCoordinatorDraft } from "./no3yCoordinatorDraft";
import {
  flatGlassPalette,
  NO3Y_FONT,
  no3yDraftHeroBottomInset,
  type FlatGlassPalette,
} from "./flatGlassTheme";
import { HugeIcon, type HugeIconData } from "./HugeIcon";
import { No3yCheckboxMark } from "./No3yCheckboxMark";
import type { No3yDraftSurface } from "./No3yDraftSurface";
import { No3yBottomFade } from "./No3yBottomFade";
import { No3yGlassLayer } from "./No3yGlass";
import { NO3Y_HOST_ICONS } from "./no3yHostSheet";
import { NO3Y_GLASS_IN, NO3Y_LAYOUT, useNo3yToggleProgress } from "./no3yMotion";
import { No3yNewAgentHeader } from "./No3yScreenHeader";
import {
  no3yCollapsedRowTranslateY,
  no3yExpandScrollOffset,
  no3yRowVisibleForCollapse,
  rankNo3yProjectTiles,
} from "./no3yProjectTiles";

const PILL_HEIGHT = 34;
const ROW_HEIGHT = 48;
const ROW_GAP = 8;
const ROW_PITCH = ROW_HEIGHT + ROW_GAP;
const TOP_FADE = 20;
const SECTION_LABEL_HEIGHT = 18;
const LIST_HEADER_OFFSET = SECTION_LABEL_HEIGHT + ROW_GAP;
/** Below ROW_GAP so rows stay distinct pills at rest and liquid-merge as they collapse together. */
const GLASS_MERGE_SPACING = 6;
const MORPH_TIMING = {
  duration: 260,
  easing: Easing.bezier(0.23, 1, 0.32, 1),
  reduceMotion: ReduceMotion.System,
} as const;
const TRAILING_SLOT_STYLE: ViewStyle = {
  width: 20,
  height: 20,
  marginLeft: 10,
  alignItems: "center",
  justifyContent: "center",
};

type PickerPhase = "expanded" | "collapsing" | "collapsed" | "expanding";

interface ProjectRowModel {
  readonly key: string;
  readonly label: string;
  readonly leading: ReactNode;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly scope: HomeProjectScope | null;
}

// The header and the tiles are published separately into the thread screen, so they share search
// through this store rather than props.
let search = { searching: false, searchQuery: "" };
const searchListeners = new Set<() => void>();
function setSearch(patch: Partial<typeof search>) {
  search = { ...search, ...patch };
  for (const listener of searchListeners) listener();
}
function clearHiddenSearchQuery() {
  if (!search.searching && search.searchQuery.length > 0) setSearch({ searchQuery: "" });
}
function subscribeSearch(listener: () => void) {
  searchListeners.add(listener);
  return () => {
    searchListeners.delete(listener);
  };
}
function useNewAgentSearch() {
  return useSyncExternalStore(subscribeSearch, () => search);
}

function NewAgentHeader() {
  // The search stays with New agent's Home tab, as it was left, across dock switches.
  const { searching, searchQuery } = useNewAgentSearch();
  return (
    <No3yNewAgentHeader
      searching={searching}
      searchQuery={searchQuery}
      onSearchingChange={(next) => setSearch({ searching: next })}
      onSearchQueryChange={(next) => setSearch({ searchQuery: next })}
    />
  );
}

/** Shared pill face for both expanded project rows and the collapsed top dropdown. */
function ProjectRowFace(props: {
  readonly label: string;
  readonly leading: ReactNode;
  readonly trailing?: ReactNode;
  readonly disabled: boolean;
  readonly palette: FlatGlassPalette;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly accessibilityState: {
    readonly selected?: boolean;
    readonly expanded?: boolean;
    readonly disabled: boolean;
  };
  readonly glassMorph?: { readonly active: boolean };
  readonly overlay?: ReactNode;
  readonly contentStyle?: AnimatedStyle<ViewStyle>;
  readonly onPress: () => void;
}) {
  const { palette } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityHint={props.accessibilityHint}
      accessibilityState={props.accessibilityState}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => ({
        height: ROW_HEIGHT,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 16,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <No3yGlassLayer radius={ROW_HEIGHT / 2} morph={props.glassMorph} />
      {props.overlay}
      <Animated.View
        style={[
          { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
          props.contentStyle,
        ]}
      >
        {props.leading}
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            ...NO3Y_FONT.medium,
            fontSize: 16,
            lineHeight: 20,
            color: palette.titleInk,
          }}
        >
          {props.label}
        </Text>
      </Animated.View>
      {props.trailing}
    </Pressable>
  );
}

function ProjectRow(props: {
  readonly rowIndex: number;
  readonly row: ProjectRowModel;
  readonly palette: FlatGlassPalette;
  readonly phase: PickerPhase;
  readonly collapse: SharedValue<number>;
  readonly scrollY: SharedValue<number>;
  readonly viewportHeight: SharedValue<number>;
  readonly onPress: () => void;
}) {
  const { palette, rowIndex, row, collapse, scrollY, viewportHeight } = props;
  const { selected } = row;
  // The picked row brightens and shows its hairline while expanded, easing out into the dropdown.
  const lift = useNo3yToggleProgress(selected);
  const liftStyle = useAnimatedStyle(() => {
    const strength = lift.get() * (1 - collapse.get());
    return {
      backgroundColor: interpolateColor(
        strength,
        [0, 1],
        ["rgba(255,255,255,0)", palette.activePillSurface],
      ),
      borderColor: interpolateColor(strength, [0, 1], ["rgba(255,255,255,0)", palette.hairline]),
    };
  });
  const rowStyle = useAnimatedStyle(() => {
    const progress = collapse.get();
    if (progress === 0) {
      return NATIVE_LIQUID_GLASS_SUPPORTED
        ? { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] }
        : { opacity: 1, transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] };
    }
    const visible =
      selected ||
      no3yRowVisibleForCollapse({
        rowIndex,
        scrollY: scrollY.get(),
        headerOffset: LIST_HEADER_OFFSET,
        rowPitch: ROW_PITCH,
        viewportHeight: viewportHeight.get(),
      });
    if (!visible) {
      return NATIVE_LIQUID_GLASS_SUPPORTED
        ? { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] }
        : { opacity: 1, transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] };
    }
    const deltaY = no3yCollapsedRowTranslateY({
      rowIndex,
      scrollY: scrollY.get(),
      headerOffset: LIST_HEADER_OFFSET,
      rowPitch: ROW_PITCH,
    });
    if (selected) {
      return NATIVE_LIQUID_GLASS_SUPPORTED
        ? { transform: [{ translateY: progress * deltaY }, { scaleX: 1 }, { scaleY: 1 }] }
        : {
            opacity: 1,
            transform: [{ translateY: progress * deltaY }, { scaleX: 1 }, { scaleY: 1 }],
          };
    }
    const transform = [
      { translateY: progress * deltaY },
      { scaleX: interpolate(progress, [0, 1], [1, 0.94], Extrapolation.CLAMP) },
      { scaleY: interpolate(progress, [0, 1], [1, 0.86], Extrapolation.CLAMP) },
    ];
    // Never fade an ancestor of UIGlassEffect; on non-glass fallback, fade out smoothly with collapse.
    return NATIVE_LIQUID_GLASS_SUPPORTED
      ? { transform }
      : { opacity: interpolate(progress, [0, 0.7], [1, 0], Extrapolation.CLAMP), transform };
  });
  const contentStyle = useAnimatedStyle(() => ({
    opacity: selected ? 1 : interpolate(collapse.get(), [0, 0.45], [1, 0], Extrapolation.CLAMP),
  }));
  const tickStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapse.get(), [0, 0.4], [1, 0], Extrapolation.CLAMP),
  }));
  const chevronStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapse.get(), [0.45, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      { rotate: `${interpolate(collapse.get(), [0.45, 1], [-90, 0], Extrapolation.CLAMP)}deg` },
    ],
  }));

  return (
    <Animated.View
      layout={props.phase === "expanded" ? NO3Y_LAYOUT : undefined}
      style={{ zIndex: selected && props.phase !== "expanded" ? 20 : 1 }}
    >
      <Animated.View style={rowStyle}>
        <ProjectRowFace
          label={row.label}
          leading={row.leading}
          disabled={row.disabled}
          palette={palette}
          accessibilityState={{ selected, disabled: row.disabled }}
          glassMorph={{ active: selected || props.phase !== "collapsing" }}
          contentStyle={contentStyle}
          onPress={props.onPress}
          overlay={
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  top: 0,
                  right: 0,
                  bottom: 0,
                  left: 0,
                  borderRadius: ROW_HEIGHT / 2,
                  borderWidth: 1,
                },
                liftStyle,
              ]}
            />
          }
          trailing={
            selected ? (
              <View style={TRAILING_SLOT_STYLE}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    { position: "absolute", alignItems: "center", justifyContent: "center" },
                    tickStyle,
                  ]}
                >
                  <HugeIcon icon={Tick02Icon} size={16} color={palette.metaInk} strokeWidth={2} />
                </Animated.View>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    { position: "absolute", alignItems: "center", justifyContent: "center" },
                    chevronStyle,
                  ]}
                >
                  <HugeIcon
                    icon={ArrowDown01Icon}
                    size={18}
                    color={palette.metaInk}
                    strokeWidth={2}
                  />
                </Animated.View>
              </View>
            ) : null
          }
        />
      </Animated.View>
    </Animated.View>
  );
}

function useNo3yProjectPickerMorph(input: {
  readonly expanded: boolean;
  readonly selectedIndex: number;
  readonly openScrollY: number;
  readonly onCollapseSettled: () => void;
}) {
  const { expanded, selectedIndex, openScrollY, onCollapseSettled } = input;
  const reducedMotion = useReducedMotion();
  const skipAnimation = Boolean(reducedMotion) || (!expanded && selectedIndex < 0);
  const [prevExpanded, setPrevExpanded] = useState(expanded);
  const [settled, setSettled] = useState<boolean | null>(expanded);
  if (expanded !== prevExpanded) {
    setPrevExpanded(expanded);
    setSettled(skipAnimation ? expanded : null);
  } else if (settled === null && skipAnimation) {
    setSettled(expanded);
  }
  const targetRef = useRef(expanded);
  const generationRef = useRef(0);
  const onCollapseSettledRef = useRef(onCollapseSettled);
  const collapse = useSharedValue(expanded ? 0 : 1);
  const scrollY = useSharedValue(0);
  const viewportHeight = useSharedValue(0);

  const phase: PickerPhase =
    settled === expanded
      ? expanded
        ? "expanded"
        : "collapsed"
      : expanded
        ? "expanding"
        : "collapsing";

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(Math.max(0, event.contentOffset.y));
    },
  });

  useEffect(() => {
    onCollapseSettledRef.current = onCollapseSettled;
  }, [onCollapseSettled]);

  // Never leave an invisible search query active if the picker unmounts mid-collapse.
  useEffect(() => clearHiddenSearchQuery, []);

  useEffect(() => {
    if (expanded === targetRef.current) return;
    targetRef.current = expanded;
    const generation = ++generationRef.current;
    const finish = (completedGeneration: number, targetExpanded: boolean) => {
      if (completedGeneration !== generationRef.current) return;
      if (!targetExpanded) {
        scrollY.set(0);
        onCollapseSettledRef.current();
      }
      setSettled(targetExpanded);
      if (!targetExpanded) clearHiddenSearchQuery();
    };
    if (skipAnimation) {
      collapse.set(expanded ? 0 : 1);
      if (expanded) {
        scrollY.set(openScrollY);
      } else {
        scrollY.set(0);
        onCollapseSettledRef.current();
        clearHiddenSearchQuery();
      }
      return;
    }
    if (expanded && collapse.get() >= 0.99) {
      scrollY.set(openScrollY);
    }
    collapse.set(
      withTiming(expanded ? 0 : 1, MORPH_TIMING, (finished) => {
        if (finished) {
          scheduleOnRN(finish, generation, expanded);
        } else if (!expanded) {
          scheduleOnRN(clearHiddenSearchQuery);
        }
      }),
    );
  }, [collapse, expanded, openScrollY, scrollY, skipAnimation]);

  return { phase, collapse, scrollY, viewportHeight, onScroll };
}

function projectScopeLeading(scope: HomeProjectScope) {
  return (
    <ProjectFavicon
      environmentId={scope.representative.environmentId}
      faviconPath={scope.representative.faviconPath}
      projectIcon={scope.representative.projectIcon}
      projectTitle={scope.title}
      workspaceRoot={scope.representative.workspaceRoot}
      size={20}
    />
  );
}

function ProjectTiles(props: {
  readonly topInset: number;
  readonly bottomInset: number;
  /** Only a project the user picked reads as selected (New agent's tab starts with none). */
  readonly requirePick: boolean;
}) {
  const flow = useNewTaskFlow();
  const { searching: searchOpen, searchQuery } = useNewAgentSearch();
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const visible = useHomeRouteVisible();
  const threads = useAtomValueWhileVisible(steadyNavigationThreadShellsAtom, visible);
  const serverConfigs = useServerConfigs();
  const { connectedEnvironments } = useRemoteConnectionStatus();
  const openScratch = useAtomCommand(projectEnvironment.openScratch, { reportFailure: false });
  const sentChatKeys = useNo3ySentChats();
  const keyboardVisible = useKeyboardState((state) => state.isVisible);
  const insets = useSafeAreaInsets();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [openScrollY, setOpenScrollY] = useState(0);
  const pickingScratchRef = useRef(false);
  const pickVersionRef = useRef(0);

  const scopes = pickableProjectGroups(flow.projectScopes).filter(
    (scope) =>
      !scope.projects.every((project) =>
        isScratchProject(project, serverConfigs.get(project.environmentId)?.scratchWorkspaceRoot),
      ),
  );
  const picked =
    flow.selectedProject !== null && (!props.requirePick || flow.selectedProjectKey !== null);
  const selected = !picked || flow.isScratchDraft ? null : flow.selectedProject;
  const selectedScope =
    selected === null
      ? null
      : (scopes.find((scope) =>
          scope.projectRefs.some(
            (ref) => ref.environmentId === selected.environmentId && ref.projectId === selected.id,
          ),
        ) ?? null);
  const selectedScopeKey = selectedScope?.key ?? null;
  const tiles = rankNo3yProjectTiles({
    scopes,
    threads,
    sentChatKeys,
    searchQuery,
  });
  const connectedIds = new Set(
    connectedEnvironments
      .filter((environment) => environment.connectionState === "connected")
      .map((environment) => environment.environmentId),
  );
  const scratchOption = resolveNewTaskScratchOption({
    environments: connectedEnvironments,
    serverConfigs,
    selectedEnvironmentId: flow.selectedEnvironmentId,
  });
  const locked = flow.submitting;
  const searching = searchQuery.trim().length > 0;
  const noProjectRow =
    scratchOption === null ||
    (searching && !"no project".includes(searchQuery.trim().toLowerCase()))
      ? null
      : scratchOption;

  const closePickerAfterPick = () => {
    setPickerOpen(false);
    // Read the live search store so an async No-project pick still closes search opened mid-flight;
    // the morph (or skip-animation path when filtered out) clears searchQuery once settled.
    if (search.searching) setSearch({ searching: false });
  };

  const pickScope = (scope: HomeProjectScope) => {
    if (locked) return;
    pickVersionRef.current += 1;
    const target = getProjectScopeSelectionTarget(scope, flow.selectedEnvironmentId, connectedIds);
    if (
      !picked ||
      flow.selectedProject?.environmentId !== target.environmentId ||
      flow.selectedProject?.id !== target.id
    ) {
      flow.setProject(target);
    }
    closePickerAfterPick();
  };

  const pickNoProject = async () => {
    if (!scratchOption?.ready || locked || pickingScratchRef.current) return;
    const version = ++pickVersionRef.current;
    if (
      picked &&
      flow.isScratchDraft &&
      flow.selectedProject?.environmentId === scratchOption.environmentId
    ) {
      closePickerAfterPick();
      return;
    }
    pickingScratchRef.current = true;
    const result = await openScratch({ environmentId: scratchOption.environmentId, input: {} });
    pickingScratchRef.current = false;
    // Ignore a slow No-project response if the user picked another project in the meantime.
    if (version !== pickVersionRef.current) return;
    if (result._tag === "Success") {
      flow.setProject(result.value);
      closePickerAfterPick();
    } else if (!isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      Dialog.alert(
        "Could not start without a project",
        error instanceof Error ? error.message : "The No-project workspace could not be opened.",
      );
    }
  };

  const rows: ReadonlyArray<ProjectRowModel> = [
    ...(noProjectRow === null
      ? []
      : [
          {
            key: "__no_project__",
            label: "No project",
            leading: <HugeIcon icon={Folder01Icon} size={20} color={palette.quietInk} />,
            selected: picked && flow.isScratchDraft,
            disabled: locked || !noProjectRow.ready,
            scope: null,
          },
        ]),
    ...tiles.map((tile) => ({
      key: tile.scope.key,
      label: tile.scope.title,
      leading: projectScopeLeading(tile.scope),
      selected: tile.scope.key === selectedScopeKey,
      disabled: locked,
      scope: tile.scope,
    })),
  ];

  // Derived from the unfiltered selection so a hidden search filter can never trap the picker open.
  const collapsedPill = !picked
    ? null
    : flow.isScratchDraft
      ? {
          label: "No project",
          leading: <HugeIcon icon={Folder01Icon} size={20} color={palette.quietInk} />,
        }
      : selectedScope !== null
        ? {
            label: selectedScope.title,
            leading: projectScopeLeading(selectedScope),
          }
        : null;

  const selectedIndex = rows.findIndex((row) => row.selected);
  const expanded = collapsedPill === null || pickerOpen || searchOpen;

  const reopenPicker = () => {
    if (locked) return;
    clearHiddenSearchQuery();
    // Capture the opening offset once so picking a row later never overwrites the live scroll.
    const unfilteredTiles =
      searchQuery.length > 0
        ? rankNo3yProjectTiles({ scopes, threads, sentChatKeys, searchQuery: "" })
        : tiles;
    const unfilteredOffset = scratchOption === null ? 0 : 1;
    const tileIndex =
      selectedScopeKey === null
        ? -1
        : unfilteredTiles.findIndex((tile) => tile.scope.key === selectedScopeKey);
    const targetIndex = flow.isScratchDraft
      ? scratchOption === null
        ? -1
        : 0
      : tileIndex < 0
        ? -1
        : tileIndex + unfilteredOffset;
    setOpenScrollY(
      targetIndex >= 0
        ? no3yExpandScrollOffset({
            selectedIndex: targetIndex,
            rowCount: unfilteredOffset + unfilteredTiles.length,
            rowPitch: ROW_PITCH,
            rowGap: ROW_GAP,
            topPadding: TOP_FADE,
            headerOffset: LIST_HEADER_OFFSET,
            bottomInset: props.bottomInset,
            viewportHeight,
          })
        : 0,
    );
    void KeyboardController.dismiss({ animated: true });
    setPickerOpen(true);
  };

  const morph = useNo3yProjectPickerMorph({
    expanded,
    selectedIndex,
    openScrollY,
    onCollapseSettled: () => setOpenScrollY(0),
  });
  const { phase, collapse } = morph;

  const handleViewportLayout = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    morph.viewportHeight.set(height);
    setViewportHeight(height);
  };

  const sectionLabelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapse.get(), [0, 0.35], [1, 0], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(collapse.get(), [0, 0.35], [0, -8], Extrapolation.CLAMP) },
    ],
  }));
  const heroStyle = useAnimatedStyle(() => ({
    opacity: interpolate(collapse.get(), [0.45, 1], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(collapse.get(), [0.45, 1], [10, 0], Extrapolation.CLAMP) },
    ],
  }));

  const heroBottomInset = no3yDraftHeroBottomInset({
    bottomInset: props.bottomInset,
    safeBottom: insets.bottom,
    keyboardVisible,
  });
  const showHero =
    collapsedPill !== null &&
    viewportHeight > 0 &&
    viewportHeight - (TOP_FADE + ROW_HEIGHT) - heroBottomInset >= 40;
  const heroAccessible = phase === "collapsed";

  const listRows = rows.map((row, rowIndex) => (
    <ProjectRow
      key={row.key}
      rowIndex={rowIndex}
      row={row}
      palette={palette}
      phase={phase}
      collapse={collapse}
      scrollY={morph.scrollY}
      viewportHeight={morph.viewportHeight}
      onPress={() => (row.scope === null ? void pickNoProject() : pickScope(row.scope))}
    />
  ));

  return (
    // The list runs to the screen bottom, under the composer (whose scrim fades it) and the
    // keyboard, and pads its end clear of them: its frame never depends on the keyboard or the
    // composer's measured height, which once left it three rows tall after a search.
    <>
      {showHero ? (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden={!heroAccessible}
          importantForAccessibility={heroAccessible ? "auto" : "no-hide-descendants"}
          style={[
            {
              position: "absolute",
              top: props.topInset + TOP_FADE + ROW_HEIGHT,
              bottom: heroBottomInset,
              left: 0,
              right: 0,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 24,
            },
            heroStyle,
          ]}
        >
          <Text
            style={{
              ...NO3Y_FONT.medium,
              fontSize: 22,
              lineHeight: 28,
              letterSpacing: -0.3,
              color: palette.foreground,
              textAlign: "center",
            }}
          >
            What should we do?
          </Text>
        </Animated.View>
      ) : null}

      {phase === "collapsed" && collapsedPill !== null ? (
        <View
          pointerEvents="box-none"
          onLayout={handleViewportLayout}
          style={{
            position: "absolute",
            top: props.topInset,
            bottom: 0,
            left: 0,
            right: 0,
            paddingHorizontal: 16,
            paddingTop: TOP_FADE,
          }}
        >
          <ProjectRowFace
            label={collapsedPill.label}
            leading={collapsedPill.leading}
            trailing={
              <View style={TRAILING_SLOT_STYLE}>
                <HugeIcon
                  icon={ArrowDown01Icon}
                  size={18}
                  color={palette.metaInk}
                  strokeWidth={2}
                />
              </View>
            }
            disabled={locked}
            palette={palette}
            accessibilityLabel={`Project: ${collapsedPill.label}`}
            accessibilityHint="Opens the project list"
            accessibilityState={{ expanded: false, disabled: locked }}
            onPress={reopenPicker}
          />
        </View>
      ) : (
        <Animated.ScrollView
          style={{ position: "absolute", top: props.topInset, bottom: 0, left: 0, right: 0 }}
          {...(openScrollY > 0 ? { contentOffset: { x: 0, y: openScrollY } } : {})}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "flex-start",
            paddingHorizontal: 16,
            paddingTop: TOP_FADE,
            paddingBottom: props.bottomInset,
          }}
          onLayout={handleViewportLayout}
          onScroll={morph.onScroll}
          scrollEventThrottle={16}
          scrollEnabled={phase === "expanded"}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View
            style={[
              {
                height: SECTION_LABEL_HEIGHT,
                marginBottom: ROW_GAP,
                justifyContent: "center",
                paddingHorizontal: 4,
              },
              sectionLabelStyle,
            ]}
          >
            <Text
              style={{
                ...NO3Y_FONT.medium,
                fontSize: 13,
                color: palette.sectionInk,
              }}
            >
              {picked ? "Projects" : "Pick a project"}
            </Text>
          </Animated.View>
          {NATIVE_LIQUID_GLASS_SUPPORTED ? (
            <GlassContainer spacing={GLASS_MERGE_SPACING} style={{ gap: ROW_GAP }}>
              {listRows}
            </GlassContainer>
          ) : (
            <View style={{ gap: ROW_GAP }}>{listRows}</View>
          )}
          {rows.length === 0 ? (
            <Text
              style={{
                ...NO3Y_FONT.regular,
                fontSize: 14,
                lineHeight: 20,
                color: palette.quietInk,
                paddingHorizontal: 4,
              }}
            >
              {searching ? "No matching projects" : "No projects yet"}
            </Text>
          ) : null}
        </Animated.ScrollView>
      )}
      {/* Rows scroll out under the header through a fade, not a cut. */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: props.topInset,
          left: 0,
          right: 0,
          height: TOP_FADE,
          transform: [{ scaleY: -1 }],
        }}
      >
        <No3yBottomFade color={palette.stageBackground} height={TOP_FADE} />
      </View>
    </>
  );
}

function DraftPill(props: {
  readonly icon: HugeIconData;
  readonly label: string;
  readonly accessibilityLabel: string;
  readonly disabled: boolean;
  readonly palette: FlatGlassPalette;
  readonly onPress: () => void;
  /** Drawn before the icon, such as a switch's checkbox; the pill's left inset narrows for it. */
  readonly leading?: ReactNode;
  readonly accessibilityRole?: "button" | "checkbox";
  readonly accessibilityState?: AccessibilityState;
  readonly iconFilled?: boolean;
}) {
  const { palette } = props;
  return (
    <Animated.View
      layout={NO3Y_LAYOUT}
      entering={NO3Y_GLASS_IN}
      style={{ maxWidth: "100%", flexShrink: 1 }}
    >
      <Pressable
        accessibilityRole={props.accessibilityRole ?? "button"}
        accessibilityLabel={props.accessibilityLabel}
        accessibilityState={props.accessibilityState}
        disabled={props.disabled}
        onPress={props.onPress}
        style={({ pressed }) => ({
          height: PILL_HEIGHT,
          maxWidth: "100%",
          flexShrink: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingLeft: props.leading === undefined ? 12 : 10,
          paddingRight: 12,
          opacity: props.disabled ? 0.45 : pressed ? 0.6 : 1,
        })}
      >
        <No3yGlassLayer radius={PILL_HEIGHT / 2} />
        {props.leading}
        <HugeIcon
          icon={props.icon}
          size={16}
          color={palette.foreground}
          filled={props.iconFilled ?? true}
        />
        <Text
          numberOfLines={1}
          style={{ flexShrink: 1, ...NO3Y_FONT.medium, fontSize: 14, color: palette.foreground }}
        >
          {props.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/** The worktree, base branch and (with 2+ machines) machine pills, then the Coordinator switch
    (fork-coordinator-threads); gone once the thread starts. */
function DraftPills(props: { readonly requirePick: boolean }) {
  const flow = useNewTaskFlow();
  const navigation = useNavigation();
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const coordinator = useNo3yCoordinatorDraft(flow.draftKey);
  // Nothing to set up for until a project is picked.
  if (flow.selectedProject === null || (props.requirePick && flow.selectedProjectKey === null)) {
    return null;
  }
  const showWorkspace = flow.canChooseWorkspace && flow.isGitRepo;
  const showMachine = flow.environments.length > 1;
  const draftKey = flow.draftKey;
  if (!showWorkspace && !showMachine && draftKey === null) return null;

  const availableCurrentBranchName =
    flow.availableBranches.find((branch) => branch.current)?.name ??
    flow.availableBranches.find((branch) => branch.isDefault)?.name ??
    null;
  const branchName = resolveProjectThreadCreationBranch({
    workspaceMode: flow.workspaceMode,
    selectedBranch:
      flow.selectedBranchName ??
      (flow.workspaceMode === "worktree" ? availableCurrentBranchName : null),
    currentCheckoutBranch: flow.currentCheckoutBranchName,
  });
  const branchLabel = resolveNewTaskBranchLabel({
    branchName,
    startFromOrigin: flow.startFromOrigin,
    workspaceMode: flow.workspaceMode,
    pullRequestReference: flow.pullRequestReference,
  });
  const workspaceLabel = resolveNewTaskWorkspaceLabel({
    workspaceMode: flow.workspaceMode,
    worktreePath: flow.selectedWorktreePath,
  });
  const machineLabel =
    flow.environments.find(
      (environment) => environment.environmentId === flow.selectedEnvironmentId,
    )?.environmentLabel ?? "Machine";
  const locked = flow.submitting;
  const open = (route: "NewTaskBranch" | "NewTaskEnvironment") => {
    if (locked) return;
    void KeyboardController.dismiss({ animated: true });
    navigation.navigate(route);
  };

  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
        paddingBottom: 8,
      }}
    >
      {showWorkspace ? (
        <>
          <DraftPill
            icon={flow.workspaceMode === "worktree" ? FolderTreeIcon : Folder01Icon}
            label={workspaceLabel}
            accessibilityLabel={`${workspaceLabel}. Switches to ${flow.workspaceMode === "local" ? "a new worktree" : "the current checkout"}`}
            disabled={locked}
            palette={palette}
            onPress={() =>
              flow.setWorkspaceMode(flow.workspaceMode === "local" ? "worktree" : "local")
            }
          />
          <DraftPill
            icon={GitBranchIcon}
            label={flow.pullRequestReference ? branchLabel : (branchName ?? branchLabel)}
            accessibilityLabel={`${flow.workspaceMode === "worktree" ? "Base branch" : "Branch"}: ${branchLabel}`}
            disabled={locked}
            palette={palette}
            onPress={() => open("NewTaskBranch")}
          />
        </>
      ) : null}
      {showMachine ? (
        <DraftPill
          icon={LaptopIcon}
          label={machineLabel}
          accessibilityLabel={`Machine: ${machineLabel}. Choose machine`}
          disabled={locked}
          palette={palette}
          onPress={() => open("NewTaskEnvironment")}
        />
      ) : null}
      {draftKey === null ? null : (
        <DraftPill
          icon={NO3Y_HOST_ICONS.coordinator}
          label="Coordinator"
          accessibilityLabel="Coordinator"
          leading={<No3yCheckboxMark checked={coordinator} palette={palette} />}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: coordinator, disabled: locked }}
          iconFilled={false}
          disabled={locked}
          palette={palette}
          onPress={() => setNo3yCoordinatorDraft(draftKey, !coordinator)}
        />
      )}
    </View>
  );
}

export const NO3Y_NEW_AGENT_SURFACE: No3yDraftSurface = {
  header: <NewAgentHeader />,
  content: (headerInset, bottomInset) => (
    <ProjectTiles topInset={headerInset} bottomInset={bottomInset} requirePick={false} />
  ),
  controls: <DraftPills requirePick={false} />,
};

/** New agent's Home tab: it starts with no project and waits for one to be picked on its rows. */
export const NO3Y_NEW_AGENT_TAB_SURFACE: No3yDraftSurface = {
  header: <NewAgentHeader />,
  content: (headerInset, bottomInset) => (
    <ProjectTiles topInset={headerInset} bottomInset={bottomInset} requirePick />
  ),
  controls: <DraftPills requirePick />,
  picksProjectInPlace: true,
};
