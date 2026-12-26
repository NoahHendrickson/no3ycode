import { closeThreadPopout, isThreadPoppedOut, threadPopoutsSupported } from "../threadPopoutStore";
import { popOutThread } from "../threadPopoutActions";
import { readEnvironmentSupportsAutoSettleOptOut } from "../state/entities";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { type M, msg, T, useGT, useMessages, plural, part } from "gt-react";
import { useSupportsMultiplePullRequests } from "~/hooks/useSupportsMultiplePullRequests";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type {
  EnvironmentMachineKind,
  ScopedProjectRef,
  ScopedThreadRef,
} from "@t3tools/contracts/environment";
import type { ContextMenuSource } from "@t3tools/contracts/ipc";
import { ThreadHoverCard } from "./ThreadHoverCard";
import { ThreadTerminalStatusButton } from "./ThreadStatusIndicators";
import { requestCustomSnooze } from "./customSnoozeDialogStore";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";
import * as Schema from "effect/Schema";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { formatModelSlugName } from "@t3tools/shared/model";
/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
   Upstream moved its sensors, collision and sorting into Sidebar.pointer; the
   fork's two DndContexts still import them here. */
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
/* fork:end sidebar-v2-project-grouping */
/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
import { SIDEBAR_V2_PROJECT_HEADER_SORTING_STRATEGY } from "~/custom/SidebarV2ProjectGroupHeader";
import { sidebarV2ProjectSectionCollision } from "~/custom/sidebarV2ProjectGrouping";
/* fork:end sidebar-v2-project-grouping */
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import {
  canSnooze,
  effectiveSnoozed,
  threadWokeAt,
} from "@t3tools/client-runtime/state/thread-settled";
import {
  asLaunchingThread,
  createInboxReturnTracker,
} from "@t3tools/client-runtime/state/thread-inbox";
import {
  sortInboxThreadsByReturn,
  sortWorkingThreadsBySend,
} from "@t3tools/client-runtime/state/thread-inbox";
import {
  createMemoizedSettledThreadSorter,
  resolveOlderSettledScopes,
  resolveThreadListSection,
  THREAD_LIST_SETTLED_INITIAL_COUNT,
  THREAD_LIST_SETTLED_PAGE_COUNT,
} from "@t3tools/client-runtime/state/thread-list";
import {
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
     The pinned block's own drop planner. Upstream moved it out of
     Sidebar.logic into the shared thread-sort module (#14558); the fork's
     handlePinnedDragEnd is now its only caller in this file. */
  planPinnedReorder,
  /* fork:end sidebar-v2-project-grouping */
  resolveSettledThreadTimestamp,
  sortActiveThreadsByOrderKey,
} from "@t3tools/client-runtime/state/thread-sort";
import {
  threadRuntimeCanArchive,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  parseScopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import { resolveListedAncestorThreadRef } from "@t3tools/client-runtime/state/threads";
import type { TimestampFormat } from "@t3tools/contracts/settings";

import {
  AlarmClockIcon,
  AlarmClockOffIcon,
  ArrowRightLeftIcon,
  CheckIcon,
  CircleAlertIcon,
  GitBranchIcon,
  PlusIcon,
  SquarePenIcon,
  TerminalIcon,
  Undo2Icon,
} from "lucide-react";
/* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
// Own statement: a fence comment inside the lucide brace list is scraped as a
// binding by lucideIconShim.test.ts (same reason Globe2Icon sits out here).
import { XIcon } from "lucide-react";
/* fork:end sidebar-v2-draft-rows */
/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
// Upstream's shelf headers moved into ui/collapsible-section-header and took
// this glyph out of its list; the fork's three shelf headers still draw it,
// on a statement of their own for the phosphor-guard reason XIcon is.
import { ChevronDownIcon } from "lucide-react";
/* fork:end sidebar-v2-card-rows */
/* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */
// A statement of its own rather than a name in upstream's list: the phosphor
// guard parses that list's braces, and a fence comment inside them reads as a
// binding. Out here the fence survives and the parser stays honest.
import { Globe2Icon } from "lucide-react";
/* fork:end sidebar-v2-dev-server-pulse */
/* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */
// Upstream imports PinOffIcon in its list for its pin marker's hover swap; the
// fork's marker unpins on its own filled pin, so the name is dropped from it.
/* fork:end sidebar-v2-row-action-hit-area */
/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
// The card's PR badge leads with the glyph (Figma 364:14308). GitPullRequestIcon
// used to be imported here on its own statement for the phosphor-guard reason
// XIcon and Globe2Icon still are; upstream's ThreadPullRequestBadgeControl
// (#13211) now draws the state glyph itself, so the card reads it from there.
/* fork:end sidebar-v2-card-rows */
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  /* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation */
  useLayoutEffect,
  /* fork:end sidebar-v2-list-animation */
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { type HistoryState, useMatches, useRouter } from "@tanstack/react-router";
/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
import { rightPanelHostRef, useRightPanelStore } from "../rightPanelStore";
/* fork:end fork-thread-machine */

import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { isElectron } from "../env";
import {
  resolveShortcutCommand,
  shortcutLabelForCommand,
  threadJumpCommandForIndex,
  threadJumpIndexFromCommand,
  threadTraversalDirectionFromCommand,
} from "../keybindings";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { isMacPlatform } from "~/lib/utils";
import { useOpenPrLink } from "../lib/openPullRequestLink";
/* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows
   Upstream's draft rows discard through lib/discardComposerDraft (an undo
   notice over clearDraftThread, which returns early for a draft with no
   composer entry); the fork's draft cards keep the direct release + clear. */
import { releaseComposerDraftUploads } from "../lib/composerDraftUploads";
/* fork:end sidebar-v2-draft-rows */
import { readLocalApi } from "../localApi";
import { contextMenuSourceOf } from "../contextMenuSource";
import { configuredHostedAppUrl } from "../hostedPairing";
import { useSidebarPendingFileDropStore } from "../sidebarPendingFileDropStore";
import { SidebarFolderDrop } from "./sidebar/SidebarFolderDrop";
/* fork:begin fork-sidebar-row-hover-card — see .fork/customizations.yaml#fork-sidebar-row-hover-card */
import { useSidebarRowHoverCard } from "../custom/SidebarRowHoverCard";
/* fork:end fork-sidebar-row-hover-card */
import {
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  /* fork:end sidebar-v2-project-grouping */
  isSubfolderOfRepositoryGroup,
  pickableProjectGroups,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import {
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  buildSidebarProjectPickerEntries,
  /* fork:end sidebar-v2-project-grouping */
  getSidebarProjectSettingsKey,
  type SidebarProjectSnapshot,
} from "../sidebarProjectGrouping";
import {
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  /* fork:end sidebar-v2-project-grouping */
  useUiStateStore,
} from "../uiStateStore";
import {
  getThreadKeysToDeselectAfterDelete,
  useThreadSelectionStore,
} from "../threadSelectionStore";
import {
  canTurnThreadIntoProject,
  useMarkThreadVisited,
  useThreadActions,
} from "../hooks/useThreadActions";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useSidebarProjectGroups } from "../hooks/useSidebarProjectGroups";
/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
import { snapshotVisibleProjectOrderAsManual } from "~/custom/sidebarV2ProjectSort";
import { useScrollGutterWidth } from "~/custom/useScrollGutterWidth";
/* fork:end fork-sidebar-chrome */
/* fork:begin fork-new-agent-draft — see .fork/customizations.yaml#fork-new-agent-draft */
import { isUnassignedDraft } from "~/custom/newAgentDraft";
import { useStartNewAgentDraft } from "~/custom/useNewAgentDraft";
/* fork:end fork-new-agent-draft */
import { isCommandPaletteOpen, openCommandPalette } from "../commandPaletteBus";
import { registerAdvanceToNextThread } from "../advanceToNextThread";
import { registerSettleAndAdvance, registerSnoozeAndAdvance } from "../settleAndAdvance";
/* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs */
import {
  registerSidebarStartThreadInProject,
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
  registerSidebarThreadActions,
  /* fork:end fork-sprints */
  registerSidebarThreadMenu,
} from "../custom/sidebarActionsBridge";
import { collapsedTabProjectForScope } from "../custom/collapsedThreadTabsModel";
import { handSidebarProjectScopeToTabs } from "../custom/collapsedThreadTabsProjectFilter";
/* fork:end fork-collapsed-thread-tabs */
/* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */
import { useThreadDiscoveredPorts } from "../portDiscoveryState";
/* fork:end sidebar-v2-dev-server-pulse */
import {
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  resolveThreadActionProjectRef,
  /* fork:end sidebar-v2-project-grouping */
  /* fork:begin fork-new-agent-draft — see .fork/customizations.yaml#fork-new-agent-draft
     startNewThreadFromContext and Sidebar.logic's
     shouldCreateNewThreadInCurrentProject left with the chrome's "New thread":
     the button is "New agent" now and starts an unassigned draft instead, so
     a sync must not restore either import to make a conflict go away. */
  /* fork:end fork-new-agent-draft */
} from "../lib/chatThreadActions";
import { readNewThreadProjectRef } from "../lib/newThreadProject";
/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
import { updateClientSettings, useClientSettings } from "../hooks/useSettings";
/* fork:end fork-sidebar-chrome */
import { useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { useLocalStorage } from "../hooks/useLocalStorage";
import {
  useEnvironmentIdentities,
  useConnectedEnvironmentIds,
  useEnvironmentMachines,
  usePrimaryEnvironmentId,
} from "../state/environments";
import {
  readThreadShell,
  useAllEnvironmentProjectSnapshotsReady,
  useDelegatedUnderParent,
  useProjects,
  useQuietThreadShells,
  useServerConfigEnvironmentIds,
} from "../state/entities";
import { environmentPresentations } from "../state/presentation";
import { primaryServerKeybindingsAtom } from "../state/server";
import { environmentProjects, projectIconFallbacksByKeyAtom } from "../state/projects";
import { threadEnvironment } from "../state/threads";
import { useEnvironmentQuery } from "../state/query";
import { threadTriagePermitted, useOrchestrationCommand } from "../state/use-orchestration-command";
import { readEnvironmentScope, useEnvironmentScope } from "../state/session";
import { vcsEnvironment } from "../state/vcs";
import { useOlderSettledShelf, useOlderSettledShelfGrowth } from "../state/olderSettledShelf";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { canShareWithGuestAtom } from "./chat/guestShareAvailability";
import { openGuestShareDialog } from "./chat/guestShareDialogState";
import { threadCanStartHandoff } from "@t3tools/client-runtime/state/peerLinks";
import { canMoveThreadWorkspace, openThreadWorkspaceDialog } from "../state/threadWorkspace";
import { openThreadHandoffDialog, readCanMoveThreads } from "../state/threadHandoff";
import {
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  buildDraftThreadRouteParams,
  /* fork:end sidebar-v2-draft-rows */
  buildThreadRouteParams,
  resolveActiveThreadRouteRef,
} from "../threadRoutes";
import type { SidebarThreadSummary } from "../types";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { cn } from "~/lib/utils";
import { EnvironmentMachineIcon } from "./EnvironmentMachineIcon";
import {
  buildDraftActionMenuItems,
  buildThreadActionMenuItems,
  canMarkLatestRunUnread,
  isThreadTriageAction,
  threadActionRequiresOperate,
} from "./threadActionMenu.logic";
import {
  animateSidebarLayoutChanges,
  buildBulkTitleRegenerationContextMenuItem,
  buildBulkUnpinContextMenuItem,
  deleteSelectedThreadEntries,
  isSidebarNestedLinkClick,
  isTrailingDoubleClick,
  orderItemsByPreferredIds,
  reduceSidebarProjectScopeMenuState,
  resolveAdjacentThreadId,
  resolveSidebarSweepKeys,
  resolveSidebarRowAccessibility,
  resolveThreadLastVisitedAt,
  shouldNavigateAfterThreadPark,
  sidebarThreadKeyAtY,
  sortPinnedThreadsForSidebar,
  useRetainedValue,
  useSidebarRowSubscriptionLease,
  setFileDragActive,
  useSnoozeWakeClock,
  threadShortcutContext,
  useThreadJumpHintsVisible,
  type SidebarSection,
} from "./Sidebar.logic";
/* fork:begin fork-sidebar-visible-threads — see .fork/customizations.yaml#fork-sidebar-visible-threads */
import { filterSidebarV2VisibleThreads } from "~/custom/forkSidebarVisibleThreads";
/* fork:end fork-sidebar-visible-threads */
import { SidebarPointerSensor } from "./Sidebar.pointer";
import { createSidebarShiftGuard } from "./Sidebar.shiftGuard";
import { resolveLocalCheckoutBranchMismatch } from "./BranchToolbar.logic";
import { useSharedThreadPullRequestBadge } from "../state/pullRequests";
import {
  ThreadPullRequestBadgeControl,
  ThreadPullRequestsMiniList,
  prStatusIndicator,
  terminalStatusFromRunningIds,
  type TerminalStatusIndicator,
  useLinkedThreadPullRequest,
} from "./ThreadStatusIndicators";
import { pickSnoozePreset, resolveSnoozePresets, type SnoozePreset } from "./Sidebar.snooze";
import { ProjectFavicon, type ProjectFaviconProject } from "./ProjectFavicon";
import { makeWorkspaceFileDropHandlers } from "./chat/workspaceFileDrop";
import { ProviderInstanceIcon } from "./chat/ProviderInstanceIcon";
import { isSidebarUtilityPage } from "./sidebar/mainAppLocation";
import { RelativeTimeLabel, SnoozeWakeLabel } from "./sidebar/SidebarThreadRow";
import {
  resolveSidebarRouteReveal,
  type SidebarRouteReveal,
  useActiveRowReveal,
} from "./sidebar/routeReveal";
/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
import { SidebarV2StatusMark } from "~/custom/SidebarV2StatusIndicator";
/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
import {
  SidebarV2ThreadCardMachineMark,
  ThreadMachineLabel,
  useThreadMachine,
} from "~/custom/ThreadMachine";
/* fork:end fork-thread-machine */
import { SidebarV2ThreadCardMeta } from "~/custom/SidebarV2ThreadCardMeta";
/* fork:begin sidebar-v2-thread-cards — see .fork/customizations.yaml#sidebar-v2-thread-cards */
import { SidebarV2ThreadCardSubtitle } from "~/custom/SidebarV2ThreadCardSubtitle";
/* fork:end sidebar-v2-thread-cards */
import { SIDEBAR_V2_CARD_ALIGNMENT, sidebarV2SectionLead } from "~/custom/sidebarV2CardAlignment";
import { triggerModelName } from "~/custom/modelPickerDisplayName";
import {
  PROJECT_ROW_OFFSET,
  THREAD_TITLE_TYPE,
  threadCardTitleClassName,
  threadCardRecedeStatus,
  threadCardTitleRecedes,
  threadRowShape,
  threadRowSurfaceClassName,
} from "~/custom/sidebarV2RowPolicy";
/* fork:end sidebar-v2-card-rows */
import {
  SidebarV2CardSettingsMenu,
  SidebarV2ChromeActionRows,
  SidebarV2ProjectScopeRow,
  SidebarV2ThreadControls,
} from "~/custom/SidebarV2ChromeRows";
/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
import { isChatModeMoveMenuId } from "~/custom/chatMode";
import { SidebarModeTabs } from "~/custom/SidebarModeTabs";
import { SidebarV2ChatActionRows } from "~/custom/SidebarV2ChromeRows";
import {
  chatThreadMenuItem,
  useChatSettledShelfPaging,
  useSidebarModePolicy,
} from "~/custom/useChatMode";
/* fork:end fork-chat-mode */
/* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles */
import { folderProjects } from "@t3tools/client-runtime/fork-folder-tile";
import { folderHeaderTile } from "~/custom/sidebarProfile/folderHeaderTile";
/* fork:end fork-sidebar-profiles */
/* fork:begin sidebar-v2-threads-fold — see .fork/customizations.yaml#sidebar-v2-threads-fold */
import { useSidebarV2CollapsedListSections } from "~/custom/SidebarV2ListSection";
/* fork:end sidebar-v2-threads-fold */
/* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles */
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import { ProjectTileSizeMenuRow } from "~/custom/sprints/ProjectTileSizeMenuRow";
/* fork:end fork-sprint-tiles */
/* fork:begin fork-sprints-grid — see .fork/customizations.yaml#fork-sprints-grid */
import {
  SidebarV2SprintsGrid,
  SidebarV2SprintsGridMenuItem,
  useSidebarV2SprintsGrid,
} from "~/custom/sprints/SidebarV2SprintsGrid";
/* fork:end fork-sprints-grid */
/* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
/* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
/* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
import { sprintChildRouteState, type SprintChildView } from "~/custom/sprints/sprintPanelState";
/* fork:end fork-sprint-thread-split */
import {
  SidebarV2SprintList,
  type SprintListDetails,
  type ProjectChildMenu,
} from "~/custom/sprints/SidebarV2SprintList";
import { OptionCheckboxItem } from "~/custom/SidebarV2ChromeRows";
/* fork:end fork-sprint-thread-list */
import {
  SidebarSprintTile,
  SidebarV2SprintsSection,
  useSidebarSprints,
} from "~/custom/sprints/SidebarV2SprintsSection";
import { visibleSectionThreads } from "~/custom/sidebarV2SectionThreads";
import {
  listSidebarSprints,
  sprintDefaultProject,
} from "@t3tools/client-runtime/fork-sprint-threads";
/* fork:end fork-sprints */
/* fork:begin fork-sprint-rules-refresh — see .fork/customizations.yaml#fork-sprint-rules-refresh */
import { useRefreshSprintRules } from "~/custom/sprints/useRefreshSprintRules";
/* fork:end fork-sprint-rules-refresh */
/* fork:begin fork-linked-work — see .fork/customizations.yaml#fork-linked-work */
import { useProjectMembership } from "~/custom/bots/useProjectMembership";
/* fork:end fork-linked-work */
/* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
import { type BotWork, botWorkByBot, withBotWorkAttention } from "~/custom/bots/botWork";
import { botWorkRowRef } from "~/custom/bots/botWorkRoster";
import { openBotThreadsPanel } from "~/custom/bots/botThreadsPanelStore";
/* fork:end fork-bot-work-threads */
/* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */
import { keepsStatusColumn, SIDEBAR_V2_TRAILING_OFFSET } from "~/custom/sidebarV2TrailingColumn";
import { SidebarV2IconButton, SidebarV2SlimRowAction } from "~/custom/SidebarV2IconButton";
/* fork:end sidebar-v2-row-action-hit-area */
/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
import { SidebarV2ProjectGroupHeader } from "~/custom/SidebarV2ProjectGroupHeader";
import {
  buildActiveThreadSections,
  createProjectRefIndex,
  UNGROUPED_PROJECT_KEY,
} from "@t3tools/client-runtime/fork-thread-sections";
import {
  threadsVisibleInProjectSection,
  useSidebarV2CollapsedProjects,
  useSidebarV2Grouping,
} from "~/custom/sidebarV2ProjectGrouping";
/* fork:end sidebar-v2-project-grouping */
/* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
import { SidebarV2StatusSectionHeader } from "~/custom/SidebarV2StatusSectionHeader";
/* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
import {
  SidebarV2HostsMarkRead,
  SidebarV2MarkReadMenuItem,
  SidebarV2SectionMarkRead,
} from "~/custom/SidebarV2SectionMarkRead";
/* fork:end sidebar-section-mark-read */
import { resolveSidebarV2CardStatus } from "~/custom/sidebarV2CardStatus";
import {
  buildSidebarV2StatusSections,
  nestStatusSectionsInProjects,
  projectStatusSectionKey,
  splitSidebarV2DraftsSection,
  createSidebarV2CompletedHoldTracker,
  useSidebarV2CollapsedProjectStatusSections,
  useSidebarV2CollapsedStatusSections,
  useSidebarV2HoldMinute,
  visibleProjectStatusSections,
  type SidebarV2ListSection,
  type SidebarV2StatusBucket,
} from "~/custom/sidebarV2StatusGrouping";
/* fork:end sidebar-v2-status-grouping */
/* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
import {
  SidebarV2CompactCardLead,
  SidebarV2ThreadCardCompactMarks,
} from "~/custom/SidebarV2ThreadCardCompactMarks";
import {
  useSidebarV2CompactCards,
  useSidebarV2ListSectionCompactCards,
} from "~/custom/sidebarV2CompactCards";
import { WorktreeIcon } from "~/custom/icons/WorktreeIcon";
/* fork:end sidebar-v2-compact-cards */
/* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation */
import { createSidebarV2ListMotion } from "~/custom/sidebarV2ListAnimation";
/* fork:end sidebar-v2-list-animation */
/* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
import {
  draftIdByThreadKey as indexDraftIdsByThreadKey,
  listSidebarDraftRows,
  pickDiscardNeighborKey,
  sidebarDraftModelSelection,
  sidebarDraftRowCapabilities,
  sidebarServerActionThreadKeys,
} from "~/custom/sidebarV2DraftRows";
import { useQuietThreadShellKeys } from "~/custom/quietThreadShellKeys";
/* fork:end sidebar-v2-draft-rows */
import { getTriggerDisplayModelName } from "./chat/providerIconUtils";
import {
  deriveProviderEntriesByEnvironment,
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  NO_PROVIDER_MODEL_SELECTION,
  /* fork:end sidebar-v2-draft-rows */
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../providerInstances";
import { useThreadRunningTerminalIds } from "../state/terminalSessions";
import { stackedThreadToast, toastManager } from "./ui/toast";
import { titleRegenerationToast } from "./threadTitleRegenerationToast";
import { copyThreadReference } from "../lib/copyThreadReference";
import { threadChipCopyTarget } from "@t3tools/client-runtime/thread-reference";
import { InlineButton } from "./ui/button";
import { blockConfirmationShortcut, isInsideKeybindingCapture } from "../shortcuts/dispatcher";
import { SidebarContent, SidebarGroup, useSidebarMobile } from "./ui/sidebar";
import { SidebarChromeFooter, SidebarChromeHeader } from "./sidebar/SidebarChrome";
/* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
   Moved out of this file so a sprint's thread cards share them: upstream's SnoozeMenuButton (now
   custom/SidebarSnoozeMenuButton, drawn by ThreadRowActionCell; its lucide ClockIcon import went
   with it), the row's snooze gate clock (custom/useSnoozeGateNow) and its action rules
   (custom/threadRowActions). An upstream change to any of them lands there by hand. */
import { ThreadRowActionCell, ThreadRowPinnedMark } from "~/custom/ThreadRowActionCell";
import {
  hasThreadRowHoverActions,
  resolveThreadRowActions,
  threadRowVariantAction,
} from "~/custom/threadRowActions";
import { useSnoozeGateNow } from "~/custom/useSnoozeGateNow";
/* fork:end fork-sprints */
import { onNavigationBlocked } from "../lib/navigationBlockers";
import { restoreFocusOnThreadReenter } from "../lib/terminalFocus";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "./ui/tooltip";
import { MiddleTruncate } from "./ui/middle-truncate";
import {
  useComposerDraftStore,
  usePromotingDraftThreadKeys,
  useThreadHasUnsentDraft,
} from "../composerDraftStore";
import { useComposerHandleContext } from "../composerHandleContext";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { textDirection } from "../textDirection";
import { useShownThreadRouteTarget } from "../hooks/useShownThreadRouteTarget";
/* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
import { SidebarSplitPairRow } from "~/custom/splitThreads/SidebarSplitPairRow";
import {
  splitThreadDragSourceProps,
  useSplitDropList,
} from "~/custom/splitThreads/splitThreadDrag";
import { buildSidebarSplitModel } from "~/custom/splitThreads/sidebarSplitRows";
import { SidebarDockedMark, useThreadDocked } from "~/custom/splitThreads/SidebarDockedMark";
import { useSplitThreadStore } from "~/custom/splitThreads/splitThreadStore";
import { useStableCallback } from "~/hooks/useStableCallback";
/* fork:end fork-split-threads */

// The fields thread rows show. Provider status pushes refresh `checkedAt`,
// status and auth on every provider; leaving those out keeps each
// environment's map, and every memoized row, stable across them.
type SidebarProviderEntry = Pick<
  ProviderInstanceEntry,
  | "instanceId"
  | "driverKind"
  | "enabled"
  | "displayName"
  | "accentColor"
  | "acpRegistryAgentId"
  | "acpRegistryIconUrl"
  | "models"
>;

declare module "@tanstack/react-router" {
  interface HistoryState {
    sidebarFileDropId?: string;
  }
}

let nextFileDropNavigationId = 0;

function sameSidebarProviderEntries(
  left: ReadonlyMap<string, SidebarProviderEntry>,
  right: ReadonlyMap<string, SidebarProviderEntry>,
): boolean {
  if (left.size !== right.size) return false;
  for (const [instanceId, entry] of right) {
    const other = left.get(instanceId);
    if (
      other === undefined ||
      other.driverKind !== entry.driverKind ||
      other.enabled !== entry.enabled ||
      other.displayName !== entry.displayName ||
      other.accentColor !== entry.accentColor ||
      other.acpRegistryAgentId !== entry.acpRegistryAgentId ||
      other.acpRegistryIconUrl !== entry.acpRegistryIconUrl ||
      other.models !== entry.models
    ) {
      return false;
    }
  }
  return true;
}

// Resolve providers per environment because default instance ids collide across environments.
export const sidebarProviderEntriesAtom = Atom.make((get) => {
  const providersByEnvironment = get(environmentPresentations.providersByEnvironmentAtom);
  const derived = deriveProviderEntriesByEnvironment(
    [...get(environmentPresentations.serverConfigsAtom)].map(
      ([environmentId, config]) =>
        [environmentId, providersByEnvironment.get(environmentId) ?? [], config.settings] as const,
    ),
  );
  const previous = Option.getOrNull(
    get.self<ReadonlyMap<string, ReadonlyMap<string, SidebarProviderEntry>>>(),
  );
  const next = new Map<string, ReadonlyMap<string, SidebarProviderEntry>>();
  let changed = previous === null || previous.size !== derived.size;
  for (const [environmentId, entries] of derived) {
    const prior = previous?.get(environmentId);
    if (prior !== undefined && sameSidebarProviderEntries(prior, entries)) {
      next.set(environmentId, prior);
    } else {
      next.set(environmentId, entries);
      changed = true;
    }
  }
  return !changed && previous !== null ? previous : next;
}).pipe(Atom.withLabel("sidebar-provider-entries"));

// Most sidebar renders, such as each environment's reconnect, leave a row's props unchanged.
const MemoSortableThreadRow = memo(SortableThreadRow);

const EMPTY_PROVIDER_ENTRIES: ReadonlyMap<string, SidebarProviderEntry> = new Map();
const EMPTY_THREADS: readonly EnvironmentThreadShell[] = [];

const SETTLED_SHELF_EXPANDED_KEY = "t3code:sidebar:settled-expanded";
const SNOOZED_SHELF_EXPANDED_KEY = "t3code:sidebar:snoozed-expanded";
/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
// The unscoped project filter — one shared instance so resetting to it does
// not read as a scope change to the effects keyed on the set's identity.
const EMPTY_PROJECT_SCOPE: ReadonlySet<string> = new Set();
/* fork:end fork-sidebar-chrome */
const WORKING_SHELF_EXPANDED_KEY = "t3code:sidebar:working-expanded";

const inboxReturns = createInboxReturnTracker();
const sortSettled = createMemoizedSettledThreadSorter<EnvironmentThreadShell>();
/* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
// Status grouping: which threads just came to rest and linger in Completed.
// Module scope for the same reason as inboxReturns.
const completedHolds = createSidebarV2CompletedHoldTracker();
const EMPTY_LAST_VISITED_AT_BY_ID: Readonly<Record<string, string>> = {};
/* fork:end sidebar-v2-status-grouping */

/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
   Upstream's useSidebarThreads, partitionSidebarThreads and the optimistic-drop
   and dragged-order helpers live here upstream. They partition for the
   one-list drag (a dropped row held at its destination until the server
   confirms), which this fork does not render; its own partition stays in
   Sidebar() with the status-grouping and draft-row inputs that drag never
   had. Nothing references them, so they are not carried; useSidebarLookups
   below is shared. */
/* fork:end sidebar-v2-project-grouping */

// Build maps in a hook so the compiler can prove they are frozen and cache them.
function useSidebarLookups() {
  const projects = useProjects();
  const environments = useEnvironmentIdentities();
  const serverConfigs = useServerConfigEnvironmentIds();
  const providerEntriesByEnvironment = useAtomValue(sidebarProviderEntriesAtom);
  const projectGroups = useSidebarProjectGroups();
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const projectIconFallbacksByKey = useAtomValue(projectIconFallbacksByKeyAtom(groupingSettings));
  const environmentLabelById = new Map(
    environments.map((environment) => [environment.environmentId, environment.label] as const),
  );
  const projectByKey = new Map(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project] as const),
  );
  const projectDisplayNameByKey = new Map(
    projectGroups.flatMap((group) =>
      group.memberProjectRefs.map((ref) => {
        const key = `${ref.environmentId}:${ref.projectId}` as const;
        const project = projectByKey.get(key);
        return [
          key,
          project && isSubfolderOfRepositoryGroup(group.projectKey, project)
            ? project.title
            : group.displayName,
        ] as const;
      }),
    ),
  );
  return {
    environments,
    projects,
    serverConfigs,
    projectGroups,
    environmentLabelById,
    providerEntriesByEnvironment,
    projectByKey,
    projectDisplayNameByKey,
    projectIconFallbacksByKey,
  };
}

function canOperateThreads(
  threads: ReadonlyArray<Pick<SidebarThreadSummary, "environmentId">>,
  triage = false,
): boolean {
  return threads.every((thread) =>
    triage
      ? threadTriagePermitted(thread.environmentId)
      : readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope),
  );
}

function checkThreadOperations(
  threads: ReadonlyArray<Pick<SidebarThreadSummary, "environmentId">>,
  triage = false,
  m: M,
): boolean {
  if (canOperateThreads(threads, triage)) return true;
  toastManager.add({
    type: "error",
    title: m(msg("Thread action unavailable")),
    description: m(msg("This connection cannot change one or more selected threads.")),
  });
  return false;
}

function threadTimeTimestamp(thread: SidebarThreadSummary): string {
  return thread.latestUserMessageAt ?? thread.updatedAt;
}

/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
   content-visibility skips offscreen rows; each kind's drawn height keeps the scrollbar honest
   while they are skipped. The li carries no padding of its own, so it equals the drawn card. */
type CardShape = "card" | "compact" | "threadCard" | "sprintCard" | "sprintCompact";
const CARD_INTRINSIC_SIZE: Record<CardShape, string> = {
  // 8 + 18 + 4 + 16 + 8, sidebarV2CardHeight() in custom/sidebarV2CardAlignment.
  card: "[contain-intrinsic-size:auto_calc(var(--spacing-sidebar-18)_+_var(--spacing-sidebar-16)_+_20px)]",
  // The title line alone, 7 + 18 + 7, sidebarV2CompactCardHeight() (sidebar-v2-compact-cards).
  compact: "[contain-intrinsic-size:auto_calc(var(--spacing-sidebar-18)_+_14px)]",
  // 8 + 18 + 2 + 16 + 8, sidebarV2ThreadCardHeight() (sidebar-v2-thread-cards).
  threadCard:
    "[contain-intrinsic-size:auto_calc(var(--spacing-sidebar-18)_+_var(--spacing-sidebar-16)_+_18px)]",
  /* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles
     A sprint's title line is as tall as its tile needs, set by projectTileSize.ts. */
  sprintCard:
    "[contain-intrinsic-size:auto_calc(var(--fork-sprint-line-height)_+_var(--spacing-sidebar-16)_+_20px)]",
  sprintCompact: "[contain-intrinsic-size:auto_calc(var(--fork-sprint-line-height)_+_14px)]",
  /* fork:end fork-sprint-tiles */
};
/* fork:end sidebar-v2-card-rows */

/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
   In flow, never floated over the row: a card's marks and second line would run under it.
   Plain text in the second line's type, as menus draw a chord. */
function JumpHintBadge(props: { label: string }) {
  return (
    <kbd
      aria-hidden
      data-jump-hint
      className="pointer-events-none shrink-0 whitespace-nowrap font-sans text-sidebar-label tabular-nums text-muted-foreground"
    >
      {props.label}
    </kbd>
  );
}
/* fork:end sidebar-v2-card-rows */

function terminalProcessLabel(count: number): string {
  return `${count} terminal ${count === 1 ? "process" : "processes"} running`;
}

function SidebarThreadTooltip({
  thread,
  project,
  projectIconFallbacks,
  projectDisplayName,
  environmentLabel,
  environmentMachine,
  providerEntry,
  providerEntryByInstanceId,
  showInstanceBadge,
  modelInstanceId,
  modelLabel,
  branchMismatch,
  /* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */
  devServerLabel,
  /* fork:end sidebar-v2-dev-server-pulse */
  terminalStatus,
  terminalProcessCount,
}: {
  thread: SidebarThreadSummary;
  project: ProjectFaviconProject | null;
  projectIconFallbacks: ReadonlyArray<ProjectFaviconProject>;
  projectDisplayName: string | null;
  environmentLabel: string | null;
  environmentMachine: EnvironmentMachineKind;
  providerEntry: SidebarProviderEntry | null;
  providerEntryByInstanceId: ReadonlyMap<string, SidebarProviderEntry>;
  showInstanceBadge: boolean;
  modelInstanceId: string;
  modelLabel: string;
  branchMismatch: {
    threadBranch: string;
    currentBranch: string;
  } | null;
  /* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */
  /** `localhost:<port>` (+n) while the scanner attributes a listener to this
      thread's terminals, or null. Names what the card's pulsing mark can only
      signal — the next reader should not assume the boolean was all we had. */
  devServerLabel: string | null;
  /* fork:end sidebar-v2-dev-server-pulse */
  terminalStatus: TerminalStatusIndicator | null;
  terminalProcessCount: number;
}) {
  const driverKind = providerEntry?.driverKind ?? null;
  const previousProviderNames = thread.providerInstanceHistory
    .filter((instanceId) => instanceId !== modelInstanceId)
    .map((instanceId) => providerEntryByInstanceId.get(instanceId)?.displayName ?? instanceId);
  const supportsMultiplePullRequests = useSupportsMultiplePullRequests(thread.environmentId);
  return (
    <ThreadHoverCard
      title={thread.title}
      footer={
        supportsMultiplePullRequests &&
        thread.pullRequests.some((link) => link.source !== "stack-dismissed") ? (
          <div className="border-t border-border/60 pt-2 pl-0.5 text-xs text-muted-foreground">
            <ThreadPullRequestsMiniList
              environmentId={thread.environmentId}
              projectId={thread.projectId}
              pullRequests={thread.pullRequests}
            />
          </div>
        ) : null
      }
    >
      {projectDisplayName ? (
        <div className="flex min-w-0 items-center gap-2">
          {project ? (
            <ProjectFavicon
              project={project}
              fallbackProjects={projectIconFallbacks}
              className="size-3 shrink-0"
            />
          ) : null}
          <div
            className="min-w-0 truncate text-foreground/75"
            dir={textDirection(projectDisplayName)}
          >
            {projectDisplayName}
          </div>
        </div>
      ) : null}
      {environmentLabel ? (
        <div className="flex min-w-0 items-center gap-2">
          <EnvironmentMachineIcon
            kind={environmentMachine}
            className="size-3 shrink-0 stroke-muted-foreground"
          />
          <div
            className="min-w-0 truncate text-foreground/75"
            dir={textDirection(environmentLabel)}
          >
            {environmentLabel}
          </div>
        </div>
      ) : null}
      {/* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards
            A compact card draws only the checkout mark, so the hover card has
            to say which checkout it is: the worktree mark and label when the
            thread has one, and the row even when there is no branch to name. */}
      {thread.branch || thread.worktreePath !== null ? (
        <div className="flex min-w-0 items-center gap-2">
          {thread.worktreePath !== null ? (
            <WorktreeIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
          ) : (
            <GitBranchIcon className="size-3 shrink-0 stroke-muted-foreground" />
          )}
          {thread.branch ? <MiddleTruncate value={thread.branch} className="flex" /> : null}
          {thread.worktreePath !== null ? (
            <span className="shrink-0 text-muted-foreground">Worktree</span>
          ) : null}
        </div>
      ) : null}
      {/* fork:end sidebar-v2-compact-cards */}
      {/* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */}
      {devServerLabel ? (
        <div className="flex min-w-0 items-center gap-2">
          <Globe2Icon className="size-4 shrink-0 stroke-muted-foreground" />
          <div className="min-w-0 wrap-break-word text-foreground/90">{devServerLabel}</div>
        </div>
      ) : null}
      {/* fork:end sidebar-v2-dev-server-pulse */}
      {branchMismatch ? (
        <div className="flex min-w-0 items-start gap-2 text-warning">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-3 shrink-0 stroke-current" />
          <div className="min-w-0 flex-1 wrap-break-word">
            You're currently checked out on another branch.
          </div>
        </div>
      ) : null}
      {driverKind ? (
        <div className="flex min-w-0 items-center gap-2">
          <ProviderInstanceIcon
            driverKind={driverKind}
            displayName={
              providerEntry?.displayName ?? thread.runtime?.providerName ?? modelInstanceId
            }
            accentColor={providerEntry?.accentColor}
            acpRegistryAgentId={providerEntry?.acpRegistryAgentId}
            acpRegistryIconUrl={providerEntry?.acpRegistryIconUrl}
            showBadge={showInstanceBadge && providerEntry?.accentColor !== undefined}
            badgeContent="none"
            badgeClassName="h-2 min-w-2 px-0"
            iconClassName="size-3 shrink-0 grayscale opacity-60"
          />
          <div className="min-w-0 truncate text-foreground/75">
            {showInstanceBadge && providerEntry
              ? `${modelLabel} · ${providerEntry.displayName}`
              : modelLabel}
          </div>
        </div>
      ) : null}
      {previousProviderNames.length > 0 ? (
        <div className="flex min-w-0 items-center gap-2">
          <ArrowRightLeftIcon className="size-3 shrink-0 stroke-muted-foreground" />
          <div className="min-w-0 truncate text-foreground/75">
            Handed off from {previousProviderNames.join(", ")}
          </div>
        </div>
      ) : null}
      {terminalStatus ? (
        <div className="flex min-w-0 items-center gap-2">
          <TerminalIcon aria-hidden className={cn("size-3 shrink-0", terminalStatus.colorClass)} />
          <div className="min-w-0 truncate text-foreground/75">
            {terminalProcessLabel(terminalProcessCount)}
          </div>
        </div>
      ) : null}
      {thread.runtime?.lastError ? (
        <div
          className={cn(
            "flex min-w-0 items-start gap-2",
            thread.runtime.lastErrorClass === "usage_limit" ? "text-warning" : "text-error",
          )}
        >
          <CircleAlertIcon className="mt-0.5 size-3 shrink-0 stroke-current" />
          {/* fork:begin sidebar-v2-error-tooltip — see .fork/customizations.yaml#sidebar-v2-error-tooltip
                Upstream's restyle flattened this to the literal "Error
                occurred" (or "Usage limit reached"), which removed the only
                place the sidebar surfaced what actually failed — diagnosing a
                dead session meant opening it. The message returns, wrapping
                rather than truncating: an error's tail (exit codes, file
                paths) is routinely the useful half, and this tooltip is
                already the row's overflow surface. Upstream's class-keyed
                colour is kept: a usage limit reads as a warning, not an error. */}
          <div className="min-w-0 flex-1 wrap-break-word leading-5">{thread.runtime.lastError}</div>
          {/* fork:end sidebar-v2-error-tooltip */}
        </div>
      ) : null}
    </ThreadHoverCard>
  );
}

type SortableThreadRowBag = Pick<
  ReturnType<typeof useSortable>,
  "listeners" | "setNodeRef" | "transform" | "transition" | "isDragging"
>;

// useSortable memoizes on its `disabled` object, so a fresh one per render
// re-renders every row and marker on each sidebar update.
const SIDEBAR_SORTABLE_DRAG_DISABLED = { draggable: true } as const;
const SIDEBAR_SORTABLE_DRAG_ENABLED = { draggable: false } as const;

/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
   Pinned rows need permission to write their order. Projects reorder locally
   and inherit the Projects section's disabled state. */
function SortableThreadRow(props: {
  id: string;
  disabled?: boolean;
  environmentId: EnvironmentId;
  children: (bag: SortableThreadRowBag) => ReactNode;
}) {
  const { id: sortableId, disabled: sortableDisabled } = props;
  const canOperateThread = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: sortableId,
    ...(sortableDisabled !== undefined && {
      disabled:
        sortableDisabled || !canOperateThread
          ? SIDEBAR_SORTABLE_DRAG_DISABLED
          : SIDEBAR_SORTABLE_DRAG_ENABLED,
    }),
    animateLayoutChanges: animateSidebarLayoutChanges,
  });
  /* fork:end sidebar-v2-project-grouping */
  // dnd-kit memoizes each field but not the bag, so the memoized row would
  // rerender on every shell update without this.
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  const bag = { listeners, setNodeRef, transform, transition, isDragging };
  return props.children(bag);
  /* fork:end sidebar-v2-project-grouping */
}

/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
// Upstream also tints the whole row for an unsent draft. The fork's row
// surface encodes interaction and nothing else, so only the pen is kept.
const draftPenClassName = "size-3 shrink-0 text-warning-foreground";
/* fork:end sidebar-v2-card-rows */

/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
   Upstream's sortable section markers, empty-section placeholders, drag
   boundary labels and shelf-section header live between here and
   SidebarThreadRow upstream. They are the scaffolding of the one-list drag
   (a thread dragged onto a marker pins/settles/wakes it), which this fork
   does not render: its list is project-grouped and drags project headers
   and pinned cards in two contexts of its own. Nothing references them, so
   they are not carried; the drag they belong to is the thing to port. */
/* fork:end sidebar-v2-project-grouping */

// Pointer travel before a press on a row action starts a sweep. Shorter
// presses stay clicks.
const SIDEBAR_DRAG_DISTANCE = 6;

type SidebarSweepAction = "settle" | "unsettle" | "unsnooze";

// Verb and icon on a row while a sweep will apply its action on release.
// Upstream's dropVerbBadge reduced to the three sweep verbs — the fork's list
// has no drop verbs — drawn with the row actions' own glyphs so the badge
// reads as the action it performs.
const sweepVerbBadge: Record<SidebarSweepAction, ReactNode> = {
  settle: (
    <>
      <CheckIcon aria-hidden className="size-3" />
      Settle
    </>
  ),
  unsettle: (
    <>
      <Undo2Icon aria-hidden className="size-3" />
      Un-settle
    </>
  ),
  unsnooze: (
    <>
      <AlarmClockOffIcon aria-hidden className="size-3" />
      Wake
    </>
  ),
};

type SidebarThreadRowProps = {
  thread: SidebarThreadSummary;
  variant: "card" | "slim";
  variantAction: SidebarSweepAction;
  settlementSupported: boolean;
  snoozeSupported: boolean;
  isPinned: boolean;
  /* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */
  // Same capability contract as settle/snooze, for the card's hover pin
  // action (leading the cell, before snooze). Pin/unpin also stay in the
  // context menu, which is the only surface slim rows offer them on.
  pinningSupported: boolean;
  onPin: (threadRef: ScopedThreadRef) => void;
  onUnpin: (threadRef: ScopedThreadRef) => void;
  /* fork:end sidebar-v2-row-action-hit-area */
  sortable?: SortableThreadRowBag | undefined;
  // The action this row will take when the sweep is released.
  sweepAction: SidebarSweepAction | null;
  snoozedUntil: string | null;
  wokeAt: string | null;
  /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
  /** What a bot card's work says on it (custom/bots/botWork). */
  botWork?: BotWork | null;
  /* fork:end fork-bot-work-threads */
  /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
  sprintList?: SprintListDetails | undefined;
  /* fork:end fork-sprint-thread-list */
  isActive: boolean;
  // Unlike isActive, never true for the ancestor standing in for an open
  // subagent: drafts and PR clicks care about which composer is on screen.
  isRouteThread: boolean;
  openPullRequestsInRightPanel: boolean;
  jumpLabel: string | null;
  currentEnvironmentId: string | null;
  environmentLabel: string | null;
  environmentMachine: EnvironmentMachineKind;
  /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
     Upstream #17022 names a projectless thread's machine in place of its
     branch through scratchMachineLabel. The fork card's repo line is its own
     (it already leads with the laptop/cloud runtime mark), so the prop is not
     carried; porting it is a card design decision, not a sync. */
  /* fork:end sidebar-v2-card-rows */
  project: EnvironmentProject | null;
  /** Projects whose icons the row tries, in order, when its own checkout has none. */
  projectIconFallbacks?: ReadonlyArray<EnvironmentProject> | undefined;
  projectTitle: string | null;
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  projectTitleHidden?: boolean;
  /* fork:end sidebar-v2-project-grouping */
  /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
  /** Chat's rows are titles alone: no project favicon or project name. */
  hideProjectMark?: boolean;
  /* fork:end fork-chat-mode */
  /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
  // Cards draw the title line alone, with the repo line reduced to marks on
  // it; the hover card carries the names. Slim rows only take the pill.
  compact?: boolean;
  /* fork:end sidebar-v2-compact-cards */
  /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
  // Sits on an open split pair, whose row paints the open fill.
  onOpenSplitPair?: boolean;
  /* fork:end fork-split-threads */
  /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
  // The status section the card paints under, when status grouping is on.
  statusSection?: SidebarV2StatusBucket | undefined;
  // A row in a status-grouped section, Settled included, so the section's
  // header lights its caret while the row is hovered.
  inStatusSection?: boolean;
  /* fork:end sidebar-v2-status-grouping */
  /* fork:begin sidebar-v2-thread-cards — see .fork/customizations.yaml#sidebar-v2-thread-cards */
  // A Projects row, which keeps the full card; the thread list's
  // cards are the title over the project and model.
  inListSection?: boolean;
  /* fork:end sidebar-v2-thread-cards */
  providerEntryByInstanceId: ReadonlyMap<string, SidebarProviderEntry>;
  timestampFormat: TimestampFormat;
  onThreadClick: (event: ReactMouseEvent, threadRef: ScopedThreadRef) => void;
  onThreadActivate: (threadRef: ScopedThreadRef) => void;
  onStartRename: (threadRef: ScopedThreadRef, title: string) => void;
  onRenameTitleChange: (title: string) => void;
  onCommitRename: (threadRef: ScopedThreadRef, title: string) => void;
  onCancelRename: () => void;
  isRenaming: boolean;
  renamingTitle: string;
  onContextMenu: (
    threadRef: ScopedThreadRef,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
  onSettle: (threadRef: ScopedThreadRef) => void;
  onActionSweepStart: (
    threadRef: ScopedThreadRef,
    action: SidebarSweepAction,
    event: PointerEvent,
  ) => void;
  onUnsettle: (threadRef: ScopedThreadRef) => void;
  onSnooze: (threadRef: ScopedThreadRef, preset: Pick<SnoozePreset, "snoozedUntil">) => void;
  onUnsnooze: (threadRef: ScopedThreadRef) => void;
  onAcknowledgeWoke: (threadRef: ScopedThreadRef, visitedAt: string) => void;
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  // Drafts sit in the settle slot with an X instead of Check — same hover
  // cell, no server lifecycle. null on real threads.
  onDiscardDraft: ((threadRef: ScopedThreadRef) => void) | null;
  /* fork:end sidebar-v2-draft-rows */
  /**
   * External files dropped onto this row. The row highlights while the drag
   * is over it; the callback opens the thread and hands the files to its
   * composer. Absent when the sidebar cannot open server threads.
   */
  onFileDropThreads?: ((threadRef: ScopedThreadRef, files: File[]) => void) | undefined;
  revealRef?: ((row: HTMLElement, threadKey: string) => void) | undefined;
};

/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
function SidebarThreadPullRequestBadge(props: {
  thread: SidebarThreadSummary;
  variant: "slim" | "card";
  inPanel: boolean;
  routed: boolean;
  onOpen: (ref: ScopedThreadRef) => void;
  pr: Pick<
    React.ComponentProps<typeof ThreadPullRequestBadgeControl>,
    "badge" | "number" | "url" | "status"
  >;
}) {
  const { thread, variant, onOpen, pr } = props;
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const openPr = useOpenPrLink();
  const revealPanel = () => {
    if (!props.routed && scopedThreadKey(rightPanelHostRef(ref)) === scopedThreadKey(ref))
      onOpen(ref);
  };
  return (
    <ThreadPullRequestBadgeControl
      render={
        <InlineButton
          className={cn(
            "relative shrink-0",
            variant === "card" &&
              // oxlint-disable-next-line shadcn/no-restyle -- the card's 12px meta
              "flex items-center gap-1 [&>span]:text-sidebar-meta",
          )}
          data-fork-sidebar-pr-badge
        />
      }
      badge={pr.badge}
      environmentId={thread.environmentId}
      projectId={thread.projectId}
      pullRequests={thread.pullRequests}
      number={pr.number}
      url={pr.url}
      status={pr.status}
      onOpenList={() => {
        useRightPanelStore.getState().open(ref, "pull-requests");
        revealPanel();
      }}
      onOpenPullRequest={(event, target) => {
        const url = target ?? pr.url;
        const inPanel = target !== undefined || props.inPanel;
        if (url && openPr(event, url, inPanel ? ref : undefined) && inPanel) revealPanel();
      }}
    />
  );
}
/* fork:end fork-thread-machine */

const SidebarThreadRow = memo(function SidebarThreadRow(props: SidebarThreadRowProps) {
  const {
    isRenaming,
    onCancelRename,
    onCommitRename,
    onContextMenu,
    onAcknowledgeWoke,
    /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
    onDiscardDraft,
    /* fork:end sidebar-v2-draft-rows */
    onFileDropThreads,
    /* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */
    onPin,
    /* fork:end sidebar-v2-row-action-hit-area */
    onRenameTitleChange,
    onSettle,
    onActionSweepStart,
    onSnooze,
    onStartRename,
    onThreadActivate,
    onThreadClick,
    /* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */
    onUnpin,
    /* fork:end sidebar-v2-row-action-hit-area */
    onUnsettle,
    onUnsnooze,
    openPullRequestsInRightPanel,
    renamingTitle,
    thread,
    variant,
    variantAction,
  } = props;
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const threadKey = scopedThreadKey(threadRef);
  /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
  const docked = useThreadDocked(threadRef);
  /* fork:end fork-split-threads */
  const canOperateThread = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- losing operate access cancels the rename the parent owns
  useEffect(() => {
    if (!canOperateThread && isRenaming) onCancelRename();
  }, [canOperateThread, isRenaming, onCancelRename]);
  const { leaseLiveStatus, rowRef: leaseRowRef } = useSidebarRowSubscriptionLease(props.isActive);
  /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
  const isCurrent = props.isActive && !props.sprintList?.childActive;
  /* fork:end fork-sprint-thread-list */
  const { revealRef } = props;
  const rowRef = (row: HTMLElement | null) => {
    if (row !== null) revealRef?.(row, threadKey);
    return leaseRowRef(row);
  };
  const isRegeneratingTitle = thread.titleRegeneration != null;
  const localLastVisitedAt = useUiStateStore((state) => state.threadLastVisitedAtById[threadKey]);
  const lastVisitedAt = resolveThreadLastVisitedAt(thread.lastVisitedAt, localLastVisitedAt);
  const isSelected = useThreadSelectionStore((state) => state.selectedThreadKeys.has(threadKey));
  const runningTerminalIds = useThreadRunningTerminalIds({
    environmentId: thread.environmentId,
    threadId: thread.id,
  });
  const terminalStatus = terminalStatusFromRunningIds(runningTerminalIds);
  const terminalProcessCount = runningTerminalIds.length;
  const hasUnsentDraft = useThreadHasUnsentDraft(threadRef) && !props.isRouteThread;
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows
     Upstream pairs the marker with a "Discard draft" hover action in the row's
     trailing cell. That cell is fork-owned on both variants (it already holds
     pin / snooze / settle, and on a fork draft row the X that discards the
     whole draft thread), so the action is not carried here — the draft's own
     composer is where an existing thread's unsent text gets cleared. */
  /* fork:end sidebar-v2-draft-rows */

  const gitCwd = thread.worktreePath ?? props.project?.workspaceRoot ?? null;
  const projectIconFallbacks = props.projectIconFallbacks ?? [];
  const linkedPullRequestStatus = useLinkedThreadPullRequest(
    thread.environmentId,
    thread.linkedPullRequest,
    leaseLiveStatus,
    thread.pullRequests,
    thread.branchPullRequest,
    thread.projectId,
    /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
    thread.branch,
    /* fork:end fork-thread-machine */
  );
  const gitStatus = useEnvironmentQuery(
    leaseLiveStatus && (thread.branch != null || thread.worktreePath !== null) && gitCwd !== null
      ? vcsEnvironment.status({
          environmentId: thread.environmentId,
          input: { cwd: gitCwd, includeRemote: false },
        })
      : null,
  );
  const visibleGitStatus = useRetainedValue(
    JSON.stringify([thread.environmentId, gitCwd]),
    gitStatus.data,
  );
  const pr = linkedPullRequestStatus?.pr ?? null;
  const supportsMultiplePullRequests = useSupportsMultiplePullRequests(thread.environmentId);
  const currentLinkedPr = supportsMultiplePullRequests
    ? resolveThreadCurrentPullRequestLink(thread.pullRequests)
    : null;

  /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
     Read state and the status ladder come from custom/sidebarV2CardStatus,
     which status grouping buckets from too, so a card's mark and its section
     are one derivation. Upstream computes isUnread and isWoke inline here; the
     semantics (never-visited reads as read, timer wakes survive a visit, a
     settled thread never wakes) are documented with the shared function. */
  const { status, isUnread, isWoke, topStatus } =
    /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads
       A sprint's card says so when its launched threads, off the sidebar, need you. */
    withBotWorkAttention(
      /* fork:end fork-bot-work-threads */
      resolveSidebarV2CardStatus(thread, {
        lastVisitedAt,
        wokeAt: props.wokeAt,
      }),
      /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
      props.botWork,
    );
  /* fork:end fork-bot-work-threads */
  /* fork:end sidebar-v2-status-grouping */
  // Upstream's slim-shelf recede rule: who owns the NEXT move, folded with
  // read/woke state. CARDS DO NOT READ THIS — the component set draws Working
  // titles forward and Done/Idle receded, which is the opposite split, so a
  // card's title AND surface both come from `cardRecedes` below. This
  // predicate survives for the snoozed/settled slim rows, whose brightness
  // still encodes unread-ness (the card delegates that to the status dot).
  // See the "two recede rules" note in custom/sidebarV2RowPolicy.ts.
  /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
     Upstream extracted this to Sidebar.logic's shouldRecedeSidebarThread and
     changed it (#9759): background work recedes whether or not it is unread,
     and read approval/input rows recede too. Neither half is adopted. The
     second is the opposite of this rule's point — on these shelves an approval
     or input row is exactly the one that still wants you — and the first only
     ever applies to a working row on a snoozed/settled shelf, which the
     fork's card path (cardRecedes) owns everywhere it actually occurs. */
  /* fork:end sidebar-v2-card-rows */
  const shouldRecede =
    (status === "ready" || status === "working" || status === "waiting") &&
    !isUnread &&
    !isWoke &&
    !props.isActive &&
    !isSelected;
  // Approval and input share one amber half-circle — both mean "waiting on
  // you". Working takes the emerald from the phanttom Ghostty sidebar this
  // design is ported from, so a working thread reads green on web and still
  // sky on mobile (`apps/mobile/src/features/threads/thread-list-v2-items.tsx`).
  // Migrating mobile is a separate call; the divergence is deliberate, not an
  // oversight. Done — a finished turn you have not read — is blue, so an
  // unread result reads apart from a live agent by hue as well as by form
  // (a static dot vs falling pixels).
  // Only two of these were drawn (working, approval); the rest are extended
  // from the same vocabulary. `rain` = the agent is moving, `dot` = it
  // stopped and the row is waiting on something, `woke` keeps its own glyph.
  // Labels are no longer painted — every status is a leading mark (rain, dot,
  // woke clock, idle ring, or the slow monitoring pulse). The label strings
  // survive only as accessible names for aria-hidden marks. Upstream renamed
  // its calm background status from monitoring to waiting (the post-settle
  // roster) and added limited (a usage limit); waiting keeps the breathing
  // mark, and limited takes the amber dot — it is waiting on you the way
  // approval and input are.
  //
  // `topStatus` comes from resolveSidebarV2CardStatus above; the ladder and
  // its labels live in custom/sidebarV2CardStatus.

  /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
  // The card's recede rule (Done/Idle — see rowPolicy). Computed once because
  // the surface consumes it too: title and surface dim together, or a Working
  // card would recede its surface while forcing its title forward. Monitoring
  // keeps its title forward (not idle, not done).
  const cardRecedes = threadCardTitleRecedes({
    ...threadCardRecedeStatus(topStatus),
    /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
    isActive: isCurrent,
    /* fork:end fork-sprint-thread-list */
    isSelected,
    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
       Under a status header the section decides instead. */
    statusSection: props.statusSection,
    /* fork:end sidebar-v2-status-grouping */
  });
  /* fork:end sidebar-v2-card-rows */

  const branchMismatch = resolveLocalCheckoutBranchMismatch({
    effectiveEnvMode: thread.worktreePath === null ? "local" : "worktree",
    activeWorktreePath: thread.worktreePath,
    activeThreadBranch: thread.branch,
    currentGitBranch: visibleGitStatus?.refName ?? null,
  });
  const prStatus = prStatusIndicator(pr, linkedPullRequestStatus?.sourceControlProvider);

  const modelInstanceId = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
  const providerEntry = props.providerEntryByInstanceId.get(modelInstanceId) ?? null;
  const showInstanceBadge =
    providerEntry !== null &&
    shouldShowInstanceBadge(providerEntry, props.providerEntryByInstanceId.values());
  const selectedModel = providerEntry?.models.find(
    (model) => model.slug === thread.modelSelection.model,
  );
  const modelLabel = selectedModel
    ? getTriggerDisplayModelName(selectedModel, providerEntry?.driverKind)
    : formatModelSlugName(thread.modelSelection.model);

  const isRemote = thread.environmentId !== props.currentEnvironmentId;
  /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
  // A project names a machine only for its running threads, and leaves it to their rows once open.
  const machineEnvironmentId = !isSprintThread(thread.source)
    ? thread.environmentId
    : props.sprintList?.childrenVisible
      ? null
      : (props.botWork?.machine ?? null);
  const machine = useThreadMachine(machineEnvironmentId);
  const machineIsRemote =
    machineEnvironmentId !== null && machineEnvironmentId !== props.currentEnvironmentId;
  const machineSlot =
    machineEnvironmentId === null ? null : machine ? (
      <ThreadMachineLabel machine={machine} mode="fit" />
    ) : undefined;
  /* fork:end fork-thread-machine */

  /* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */
  // Attribution is the port scanner's existing terminal→thread mapping — the
  // same per-row subscription upstream's v1 row already makes (Sidebar.tsx).
  // A listener counts for this row only when it was spawned inside one of the
  // thread's own T3 terminals; a server started in an external shell has
  // `terminal: null` (the scanner knows its pid but not its cwd) and lights
  // nothing rather than a guessed row.
  //
  // Slim rows never draw the card meta, so they pass null and skip the
  // subscription instead of retaining the scanner for a row that cannot
  // pulse. Card rows subscribe per thread.environmentId — a list spanning M
  // environments holds M discovered-servers streams, the multiplier v1's row
  // already carries.
  const devServerPorts = useThreadDiscoveredPorts({
    environmentId: variant === "card" ? thread.environmentId : null,
    threadId: variant === "card" ? thread.id : null,
  });
  const devServerPort = devServerPorts[0]?.port ?? null;
  // The tooltip names what the mark can only signal, and only what is true
  // from where the user sits. The port is the whole claim — the scanner keeps
  // every listening TCP socket, so "dev server" would overclaim — and for a
  // remote thread the listener is on the remote host, so "localhost" would
  // name the wrong machine. v1 says localhost loosely because its Globe is a
  // button routed through openDiscoveredPort to the right environment; this
  // label is inert text and carries no such correction.
  const devServerLabel =
    devServerPort === null
      ? null
      : `${isRemote ? `port ${devServerPort}` : `localhost:${devServerPort}`}${
          devServerPorts.length > 1 ? ` (+${devServerPorts.length - 1})` : ""
        }`;
  /* fork:end sidebar-v2-dev-server-pulse */

  const handleClick = (event: ReactMouseEvent) => {
    onThreadClick(event, threadRef);
  };
  const handleAcknowledgeWokeClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (props.wokeAt === null) return;
    onAcknowledgeWoke(threadRef, props.wokeAt);
  };
  const handleContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    onContextMenu(threadRef, { x: event.clientX, y: event.clientY }, contextMenuSourceOf(event));
  };
  const handleKeyDown = (event: ReactKeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onThreadActivate(threadRef);
  };
  const handleDoubleClick = (event: ReactMouseEvent) => {
    if (
      !readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope) ||
      isRenaming ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    if ((event.target as HTMLElement).closest("button, a, input")) return;
    event.preventDefault();
    onStartRename(threadRef, thread.title);
  };
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const fileDropHandlers = onFileDropThreads
    ? makeWorkspaceFileDropHandlers({
        setDragActive: (active) => setFileDragActive(setIsFileDragOver, active),
        addFiles: (files) => {
          onFileDropThreads(threadRef, files);
        },
        addFolders: () => {},
      })
    : null;
  const renameCommittedRef = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- re-arms the blur commit each time a rename opens
  useEffect(() => {
    if (isRenaming) renameCommittedRef.current = false;
  }, [isRenaming]);
  const handleRenameKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    /* fork:begin fork-rename-row-focus — see .fork/customizations.yaml#fork-rename-row-focus
       Focus lost with the unmounting field goes to the nearest control, the row's Pin or PR
       badge, so the row takes it first. */
    const focusRow = () =>
      event.currentTarget
        .closest<HTMLElement>("[data-sidebar-row]")
        ?.focus({ preventScroll: true });
    if (event.key === "Enter") {
      event.preventDefault();
      renameCommittedRef.current = true;
      focusRow();
      onCommitRename(threadRef, renamingTitle);
    } else if (event.key === "Escape") {
      event.preventDefault();
      renameCommittedRef.current = true;
      focusRow();
      onCancelRename();
    }
    /* fork:end fork-rename-row-focus */
  };
  const handleRenameBlur = () => {
    if (!renameCommittedRef.current) {
      onCommitRename(threadRef, renamingTitle);
    }
  };
  const handleSettleClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onSettle(threadRef);
  };
  /* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */
  const handlePinClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onPin(threadRef);
  };
  const handleUnpinClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onUnpin(threadRef);
  };
  /* fork:end sidebar-v2-row-action-hit-area */
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  const handleDiscardDraftClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onDiscardDraft?.(threadRef);
  };
  const showDiscardDraft = onDiscardDraft !== null;
  /* fork:end sidebar-v2-draft-rows */
  const handleActionPointerDown = (event: ReactPointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.stopPropagation();
    onActionSweepStart(threadRef, variantAction, event.nativeEvent);
  };
  const handleUnsettleClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onUnsettle(threadRef);
  };
  const handleUnsnoozeClick = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onUnsnooze(threadRef);
  };
  const handleSnoozePreset = (preset: Pick<SnoozePreset, "snoozedUntil">) => {
    onSnooze(threadRef, preset);
  };
  const [snoozeMenuOpenRaw, setSnoozeMenuOpen] = useState(false);
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
     The snooze gate's clock (useSnoozeGateNow) and which actions the row offers
     (resolveThreadRowActions) moved to custom/, shared with a sprint's thread cards. */
  const snoozeGateNow = useSnoozeGateNow(thread);
  const rowActions = resolveThreadRowActions({
    variantAction,
    canOperate: canOperateThread,
    settlementSupported: props.settlementSupported,
    snoozeSupported: props.snoozeSupported,
    pinningSupported: props.pinningSupported,
    isPinned: props.isPinned,
    canSnoozeNow: canSnooze(thread, { now: snoozeGateNow }),
  });
  const showSnoozeButton = rowActions.snooze;
  /* fork:end fork-sprints */
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  // Discarding a client-only draft never reaches the server, so it needs no rights.
  const hasHoverActions = hasThreadRowHoverActions(rowActions) || showDiscardDraft;
  /* fork:end sidebar-v2-draft-rows */
  // Closing here, not just masking, keeps the menu from reopening when the button returns.
  if (snoozeMenuOpenRaw && !showSnoozeButton) setSnoozeMenuOpen(false);
  const snoozeMenuOpen = snoozeMenuOpenRaw && showSnoozeButton;
  /* fork:begin fork-sidebar-row-hover-card — see .fork/customizations.yaml#fork-sidebar-row-hover-card */
  const hoverCardProps = useSidebarRowHoverCard(
    {
      render: () => (
        <SidebarThreadTooltip
          thread={thread}
          project={props.project}
          projectIconFallbacks={projectIconFallbacks}
          projectDisplayName={props.projectTitle}
          environmentLabel={props.environmentLabel}
          environmentMachine={props.environmentMachine}
          providerEntry={providerEntry}
          providerEntryByInstanceId={props.providerEntryByInstanceId}
          showInstanceBadge={showInstanceBadge}
          modelInstanceId={modelInstanceId}
          modelLabel={modelLabel}
          branchMismatch={branchMismatch}
          /* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */
          devServerLabel={devServerLabel}
          /* fork:end sidebar-v2-dev-server-pulse */
          terminalStatus={terminalStatus}
          terminalProcessCount={terminalProcessCount}
        />
      ),
      /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
      onOpenSplitPair: props.onOpenSplitPair === true,
      /* fork:end fork-split-threads */
    },
    (variant !== "slim" && snoozeMenuOpen) || props.sortable?.isDragging === true,
  );
  /* fork:end fork-sidebar-row-hover-card */
  // Hoisted above the slim return: the drag bag reaches both variants (the
  // slim shelves only read isDragging, to suppress their tooltip).
  const sortable = props.sortable;
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
  const dragListeners = isRenaming
    ? undefined
    : (sortable?.listeners ?? props.sprintList?.dragListeners);
  /* fork:end fork-sprints */
  // Rows a sweep will apply to take the selected fill, like upstream's.
  const isSwept = props.sweepAction !== null;
  /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
  const rowShape = threadRowShape({ variant, compact: props.compact === true });
  /* fork:end sidebar-v2-compact-cards */
  const rowSurfaceClassName = cn(
    /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
    machine && "@container/thread",
    /* fork:end fork-thread-machine */

    threadRowSurfaceClassName({
      /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
      isActive: isCurrent,
      isSelected: isSelected || isSwept,
      /* fork:end fork-sprint-thread-list */
      /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
      // One definition of "receded" per row: the card's surface reads the same
      // Done/Idle predicate as its title, or a Working card dims its inherited
      // text while forcing its title forward — two opposite policies in one
      // rectangle. Slim shelves keep upstream's rule.
      recedes: variant === "card" ? cardRecedes : shouldRecede,
      /* fork:end sidebar-v2-card-rows */
      /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
      shape: rowShape,
      /* fork:end sidebar-v2-compact-cards */
      /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
      onOpenPair: props.onOpenSplitPair === true,
      /* fork:end fork-split-threads */
    }),
    // Upstream #13344: keyboard focus draws the same inset ring on every row.
    // Additive for the same reason as the file-drag ring below — focus is
    // interaction, which is the only thing the fork's policy lets mark a row.
    "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
    // Upstream #7892: a file drag over the row highlights it before the drop
    // opens the thread and hands the files to its composer. Additive to the
    // fork's surface policy rather than folded into it — the highlight is
    // interaction, which is the only thing that policy lets fill a row.
    isFileDragOver && "ring-1 ring-inset ring-primary/70",
    isFileDragOver && !props.isActive && !isSelected && "bg-sidebar-row-hover",
  );

  const accessibility = resolveSidebarRowAccessibility({
    title: thread.title,
    statusLabel: topStatus?.label ?? null,
    projectDisplayName: props.projectTitle,
    /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
    isActive: isCurrent,
    /* fork:end fork-sprint-thread-list */
  });
  const title =
    isRenaming && canOperateThread ? (
      <input
        autoFocus
        value={renamingTitle}
        aria-label="Thread title"
        dir="auto"
        onChange={(event) => onRenameTitleChange(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={handleRenameKeyDown}
        onBlur={handleRenameBlur}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        className={cn(
          "min-w-0 flex-1 rounded-sm border border-input bg-card px-1 font-medium text-card-foreground outline-none focus:border-foreground",
          THREAD_TITLE_TYPE,
        )}
      />
    ) : (
      <span
        aria-hidden
        dir={textDirection(thread.title)}
        className={cn(
          "min-w-0 flex-1 transition-opacity motion-reduce:transition-none",
          // Card titles own size+leading in threadCardTitleClassName
          // (text-sidebar-title). text-xs here used to win the cascade and inject
          // --text-xs--line-height: 1rem (16px), which grew the title row past
          // its h-[14px] via flex min-height:auto — the rain then read as 16px.
          variant === "card"
            ? threadCardTitleClassName({ recedes: cardRecedes })
            : cn(
                THREAD_TITLE_TYPE,
                /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
                shouldRecede || variantAction === "unsettle" ? "font-normal" : "font-medium",
                /* fork:end sidebar-v2-card-rows */
                "truncate group-focus-within/v2-row:text-foreground group-any-hover/v2-row:text-foreground",
                // Upstream #9759 puts recede ahead of unread/woke here. Under the
                // fork's predicate above the two orders agree (receding already
                // requires read-and-unwoken); upstream's is kept so the branch
                // does not have to be re-derived if that predicate ever moves.
                shouldRecede
                  ? "text-secondary-label/70"
                  : props.isActive || isWoke || status === "input" || status === "action"
                    ? "text-foreground"
                    : isUnread
                      ? "text-muted-foreground"
                      : "text-secondary-label/70",
              ),
          isRegeneratingTitle && "opacity-55",
        )}
      >
        {thread.title}
      </span>
    );
  const accessibleTitle = isRenaming ? null : <span className="sr-only">{thread.title}</span>;

  const prBadgeShape = useSharedThreadPullRequestBadge(
    thread.environmentId,
    thread.projectId,
    supportsMultiplePullRequests ? thread.pullRequests : undefined,
  );
  /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
  const prBadge =
    prBadgeShape?.kind === "stack" || pr || currentLinkedPr ? (
      <SidebarThreadPullRequestBadge
        thread={thread}
        variant={variant}
        pr={{
          badge: prBadgeShape,
          number: pr?.number ?? currentLinkedPr?.number,
          url: pr?.url ?? currentLinkedPr?.url,
          status: prStatus,
        }}
        inPanel={openPullRequestsInRightPanel}
        routed={props.isRouteThread}
        onOpen={onThreadActivate}
      />
    ) : null;
  /* fork:end fork-thread-machine */
  const terminalStatusIcon = (
    <ThreadTerminalStatusButton
      threadRef={threadRef}
      terminalIds={runningTerminalIds}
      onThreadActivate={onThreadActivate}
    />
  );
  /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
     The flat card's repo line leads its project name with the same favicon
     the slim row and the project menu draw, sized to the 16px repo line.
     Pre-built here beside the terminal glyph and handed to the fork card as a
     slot for the same reason. A favicon-less project draws upstream's title
     monogram in the project's own hue, so a flat or status-grouped list still
     tells projects apart at a glance; under a project header the line hides
     the project and the header's folder names it. Upstream's ProjectFavicon
     now takes the project record instead of an environment/cwd/faviconPath
     triple (#10714); a thread whose project record has not landed yet hands
     the meta a null slot, which draws SidebarV2ProjectFolderMark. */
  const projectIcon =
    props.project === null ? null : (
      <ProjectFavicon
        project={props.project}
        fallbackProjects={projectIconFallbacks}
        className="size-4"
      />
    );
  /* fork:end sidebar-v2-card-rows */
  /* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles
     A sprint leads its title with its own tile; its repo line keeps the folder favicon. */
  /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
  const sprintTile =
    props.sprintList?.tile ??
    (isSprintThread(thread.source) ? <SidebarSprintTile sprint={thread} /> : null);
  const canDragToSplit = !isRenaming && !props.isPinned && !dragListeners;
  const showCardStatus =
    sprintTile === null || (!props.sprintList?.childrenVisible && topStatus !== null);
  /* fork:end fork-sprint-thread-list */
  /* fork:end fork-sprint-tiles */
  /* fork:begin sidebar-v2-thread-cards — see .fork/customizations.yaml#sidebar-v2-thread-cards
     The card's shape, resolved once. Projects rows (inListSection) keep the full card; sprints are listed only there (listSidebarSprints), so a thread card has no tile. */
  const threadCard = props.inListSection !== true;
  const cardShape: CardShape = threadCard
    ? props.compact === true
      ? "compact"
      : "threadCard"
    : sprintTile !== null
      ? props.compact === true
        ? "sprintCompact"
        : "sprintCard"
      : props.compact === true
        ? "compact"
        : "card";
  // A thread card's lines sit closer and keep the room its centred status mark needs.
  const cardLinesClassName = threadCard
    ? cn(SIDEBAR_V2_CARD_ALIGNMENT.threadCardRowGap, SIDEBAR_V2_TRAILING_OFFSET.threadCardEnd)
    : SIDEBAR_V2_CARD_ALIGNMENT.rowGap;
  const cardStatusClassName = threadCard
    ? SIDEBAR_V2_TRAILING_OFFSET.threadCardStatus
    : SIDEBAR_V2_TRAILING_OFFSET.cardStatus;
  /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
  const showCardMachine =
    (props.compact === true || threadCard) && (machine !== null || machineIsRemote);
  const keepStatusBox = keepsStatusColumn({
    hasStatus: showCardStatus,
    hasMachine: showCardMachine,
  });
  /* fork:end fork-thread-machine */
  const cardProjectTitleHidden =
    props.projectTitleHidden === true ||
    /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
    props.hideProjectMark === true;
  /* fork:end fork-chat-mode */
  // The card shows no provider icon, so the model is named the way the iconless picker
  // trigger names it: "Opus 5.5" for Claude, "Cursor Opus 5.5" for Cursor.
  const cardModelName = triggerModelName(modelLabel, providerEntry, { iconShown: false });
  /* fork:end sidebar-v2-thread-cards */
  /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards
     What leads a Projects card's title: a sprint's tile, else on a compact card
     the project favicon (a compact card has no repo line; under a project header the header
     names it). Thread cards lead with the title alone (sidebar-v2-thread-cards). Chat mode
     (fork-chat-mode) leads with the title alone, as on the slim rows. */
  const titleLead =
    /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
    props.hideProjectMark === true ||
    /* fork:end fork-chat-mode */
    threadCard
      ? null
      : (sprintTile ??
        (props.compact === true && props.projectTitleHidden !== true ? (
          <SidebarV2CompactCardLead
            project={props.project}
            fallbackProjects={projectIconFallbacks}
          />
        ) : null));
  /* fork:end sidebar-v2-compact-cards */
  const draftIndicator = hasUnsentDraft ? (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label="Unsent draft"
            data-testid={`sidebar-draft-indicator-${thread.id}`}
            className="inline-flex shrink-0 items-center"
          />
        }
      >
        <SquarePenIcon aria-hidden className={draftPenClassName} />
      </TooltipTrigger>
      <TooltipPopup side="top">Unsent draft</TooltipPopup>
    </Tooltip>
  ) : null;
  /* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area
     A pinned thread's marker is its unpin button, on the card's title line and
     the slim shelves alike (custom/ThreadRowActionCell); the hover cell only
     offers Pin. Touch unpins from the row menu. */
  const pinIndicator = props.isPinned ? (
    <ThreadRowPinnedMark onUnpin={rowActions.unpin ? handleUnpinClick : null} />
  ) : null;
  /* fork:end sidebar-v2-row-action-hit-area */
  // A sweep shows the action it will apply on release where the status and
  // hover actions otherwise sit; those cells hide rather than unmount so the
  // pressed action button stays connected and a cancelled sweep's release
  // click still fires and is consumed.
  const sweepBadge =
    props.sweepAction !== null ? (
      <span
        role="status"
        /* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area
           The sweep's verb badge wears the card's own chip recipe (theme.custom.css
           keys on this stamp) rather than upstream's primary tint. */
        data-fork-sweep-badge=""
        /* fork:end sidebar-v2-row-action-hit-area */
        className="pointer-events-none ml-auto inline-flex h-5 shrink-0 items-center gap-1 rounded-sm border border-primary/40 bg-primary/10 px-1.5 text-2xs font-medium text-primary"
      >
        {sweepVerbBadge[props.sweepAction]}
      </span>
    ) : null;

  if (variant === "slim") {
    return (
      <li
        data-thread-item={threadKey}
        /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
        data-fork-status-section={props.inStatusSection === true ? "" : undefined}
        /* fork:end sidebar-v2-status-grouping */
        /* fork:begin fork-cool-darker-theme — see .fork/customizations.yaml#fork-cool-darker-theme
           A shelf row keeps the row corner; compact, it is a pill like the cards. */
        data-fork-thread-shape={rowShape}
        /* fork:end fork-cool-darker-theme */
        {...(fileDropHandlers ?? {})}
        className="list-none [content-visibility:auto] [contain-intrinsic-size:auto_36px]"
      >
        {/* fork:begin fork-sidebar-row-hover-card — see .fork/customizations.yaml#fork-sidebar-row-hover-card */}
        <div
          ref={rowRef}
          role="button"
          tabIndex={0}
          aria-label={accessibility.label}
          /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
          aria-description={machine?.label}
          /* fork:end fork-thread-machine */

          aria-current={accessibility.current}
          data-sidebar-row={threadKey}
          data-testid="sidebar-row-slim"
          /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme
             The theme's hook for both row shapes, so no rule keys on test ids. */
          data-fork-thread-row=""
          /* fork:end fork-inlet-theme */
          /* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles
             The row's shape, for SprintTile.css's spacing around the taller tile. */
          data-fork-sprint-row={sprintTile === null ? undefined : "slim"}
          /* fork:end fork-sprint-tiles */
          aria-busy={isRegeneratingTitle || undefined}
          className={cn(rowSurfaceClassName, "flex min-h-9 items-center gap-2.5 px-2.5")}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onKeyDown={handleKeyDown}
          onContextMenu={handleContextMenu}
          {...hoverCardProps}
        >
          {/* fork:end fork-sidebar-row-hover-card */}
          {accessibleTitle}
          {/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */}
          {props.hideProjectMark === true ? null : (
            /* fork:end fork-chat-mode */
            <span
              className={cn(
                "flex shrink-0 items-center transition-opacity",
                (!props.isActive || variantAction === "unsettle") &&
                  "opacity-40 grayscale group-focus-within/v2-row:opacity-100 group-focus-within/v2-row:grayscale-0 group-any-hover/v2-row:opacity-100 group-any-hover/v2-row:grayscale-0",
              )}
            >
              {
                /* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles */
                sprintTile ??
                  /* fork:end fork-sprint-tiles */
                  (props.project ? (
                    <ProjectFavicon
                      project={props.project}
                      fallbackProjects={projectIconFallbacks}
                      className="size-4"
                    />
                  ) : null)
              }
            </span>
          )}
          {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                The 14px slot renders only when a mark draws, so mark-less rows
                sit tight; a mark that comes or goes shifts the title 24px. */}
          {topStatus === null && !showDiscardDraft ? null : (
            <span className="pointer-events-none flex size-[14px] shrink-0 items-center justify-center overflow-hidden">
              <SidebarV2StatusMark status={topStatus} seed={threadKey} idle="draft" />
            </span>
          )}
          {/* fork:end sidebar-v2-card-rows */}
          {draftIndicator}
          {title}
          {pinIndicator}
          {terminalStatusIcon}
          {isRegeneratingTitle ? (
            <span role="status" className="sr-only">
              Regenerating title
            </span>
          ) : null}
          {prBadge}
          {/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */}
          <ThreadMachineLabel machine={machine} mode="icon" />
          {/* fork:end fork-thread-machine */}
          <span
            className={cn(
              "relative ml-auto flex h-6 min-w-8 shrink-0 items-center justify-end",
              /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                 The hint stacks over the slot's contents, faded rather than `invisible`, which
                 would drop focus from a focused action. */
              props.jumpLabel &&
                "grid justify-items-end [&>*]:col-start-1 [&>*]:row-start-1 [&>:not([data-jump-hint])]:pointer-events-none [&>:not([data-jump-hint])]:opacity-0 [&>:not([data-jump-hint])]:transition-none",
              /* fork:end sidebar-v2-card-rows */
              isSwept && "hidden",
            )}
          >
            <span
              className={cn(
                "inline-flex justify-end tabular-nums text-secondary-label transition-opacity",
                !isWoke &&
                  (rowActions.wake || rowActions.unsettle || rowActions.settle) &&
                  "group-any-hover/v2-row:opacity-0",
              )}
            >
              {variantAction === "unsnooze" && props.snoozedUntil !== null ? (
                // Snoozed rows show when they come BACK, not when they were
                // last touched — the return ticket is the row's whole story.
                <span className="text-xs text-info-foreground tabular-nums">
                  <SnoozeWakeLabel snoozedUntil={props.snoozedUntil} />
                </span>
              ) : isWoke ? (
                // A wake can land straight in the settled tail (e.g. PR
                // merged while snoozed); the signal must survive the trip.
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-label="Dismiss Woke notification"
                        onClick={handleAcknowledgeWokeClick}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs font-medium text-warning-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <AlarmClockIcon aria-hidden className="size-3" />
                        <span role="status">Woke</span>
                      </button>
                    }
                  />
                  <TooltipPopup side="top">Dismiss Woke notification</TooltipPopup>
                </Tooltip>
              ) : (
                <span className="text-xs">
                  <RelativeTimeLabel
                    timestamp={
                      variantAction === "unsettle"
                        ? resolveSettledThreadTimestamp(thread)
                        : threadTimeTimestamp(thread)
                    }
                  />
                </span>
              )}
            </span>
            {/* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */}
            {/* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */}
            {rowActions.wake ? (
              /* fork:end fork-sprints */
              <SidebarV2SlimRowAction
                label="Wake thread now"
                icon={<AlarmClockOffIcon className="mb-px size-3" />}
                onClick={handleUnsnoozeClick}
                onPointerDown={handleActionPointerDown}
              />
            ) : /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
            rowActions.unsettle ? (
              /* fork:end fork-sprints */
              <SidebarV2SlimRowAction
                label="Un-settle thread"
                icon={<Undo2Icon className="mb-px size-3.5" />}
                onClick={handleUnsettleClick}
                onPointerDown={handleActionPointerDown}
                tooltip
              />
            ) : /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
            rowActions.settle ? (
              /* fork:end fork-sprints */
              <SidebarV2SlimRowAction
                label="Settle thread"
                icon={<CheckIcon className="size-3" />}
                onClick={handleSettleClick}
                onPointerDown={handleActionPointerDown}
              />
            ) : null}
            {/* fork:end sidebar-v2-row-action-hit-area */}
            {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */}
            {props.jumpLabel ? <JumpHintBadge label={props.jumpLabel} /> : null}
            {/* fork:end sidebar-v2-card-rows */}
          </span>
          {isSwept ? sweepBadge : null}
          {/* fork:begin fork-sidebar-row-hover-card — see .fork/customizations.yaml#fork-sidebar-row-hover-card */}
        </div>
        {/* fork:end fork-sidebar-row-hover-card */}
      </li>
    );
  }

  return (
    <li
      data-thread-item={threadKey}
      /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
         The section marker the header's hover-reveal rule reads
         (theme.custom.css): present exactly when the card sits under a
         project header, which is what projectTitleHidden already says. */
      data-fork-project-section={props.projectTitleHidden === true ? "" : undefined}
      /* fork:end sidebar-v2-project-grouping */
      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
      data-fork-status-section={props.inStatusSection === true ? "" : undefined}
      /* fork:end sidebar-v2-status-grouping */
      ref={sortable?.setNodeRef}
      style={
        sortable
          ? {
              transform: CSS.Translate.toString(sortable.transform),
              transition: sortable.transition,
            }
          : undefined
      }
      /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
      {...dragListeners}
      /* fork:end fork-sprints */
      {...(fileDropHandlers ?? {})}
      /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads
         Dragged onto another card, this one opens beside it. */
      {...splitThreadDragSourceProps(threadKey, canDragToSplit)}
      /* fork:end fork-split-threads */
      className={cn(
        "list-none [content-visibility:auto]",
        sortable?.isDragging && "z-20 opacity-80",
        /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
        CARD_INTRINSIC_SIZE[cardShape],
        /* fork:end sidebar-v2-card-rows */
      )}
    >
      {/* fork:begin fork-sidebar-row-hover-card — see .fork/customizations.yaml#fork-sidebar-row-hover-card */}
      <div
        ref={rowRef}
        role="button"
        tabIndex={0}
        aria-label={accessibility.label}
        /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
        aria-description={machine?.label}
        /* fork:end fork-thread-machine */
        aria-current={accessibility.current}
        data-sidebar-row={threadKey}
        data-testid="sidebar-row-card"
        /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme
           The theme's hook for both row shapes, so no rule keys on test ids. */
        data-fork-thread-row=""
        /* fork:end fork-inlet-theme */
        /* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles */
        data-fork-sprint-row={
          sprintTile === null ? undefined : props.compact === true ? "compact" : "card"
        }
        /* fork:end fork-sprint-tiles */
        aria-busy={isRegeneratingTitle || undefined}
        /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
        className={cn(rowSurfaceClassName, props.jumpLabel && "flex items-center")}
        /* fork:end sidebar-v2-card-rows */
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onKeyDown={handleKeyDown}
        onContextMenu={handleContextMenu}
        {...hoverCardProps}
      >
        {/* fork:end fork-sidebar-row-hover-card */}
        {accessibleTitle}
        {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
              Two rows: title and repo. The title line carries the prompt and,
              trailing, the hover actions and the status mark; the repo line
              starts on the prompt's own edge. Drawn height 54 (a thread
              card's 52); the li adds nothing, so contain-intrinsic-size is
              that exact value. */}
        {/* fork:end sidebar-v2-card-rows */}
        {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
              Figma 364:17299: px-12 py-8, 4px between the rows — every value
              from custom/sidebarV2CardAlignment. List pad 8 + px-12 puts the
              prompt on the 20px edge the project header's folder mark shares. */}
        <div
          className={cn(
            "relative z-10 flex flex-col",
            /* fork:begin sidebar-v2-thread-cards — see .fork/customizations.yaml#sidebar-v2-thread-cards */
            cardLinesClassName,
            /* fork:end sidebar-v2-thread-cards */
            SIDEBAR_V2_CARD_ALIGNMENT.cardPad,
            /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
            props.compact === true
              ? SIDEBAR_V2_CARD_ALIGNMENT.compactCardPadY
              : SIDEBAR_V2_CARD_ALIGNMENT.cardPadY,
            /* fork:end sidebar-v2-compact-cards */
            /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */
            props.jumpLabel && "min-w-0 flex-1 pe-0",
            /* fork:end sidebar-v2-card-rows */
          )}
        >
          {/* fork:end sidebar-v2-card-rows */}
          {/* Title line is 18px tall — the 14px prompt's own line box, and
                one of the terms the card's 54 is measured from (see
                custom/sidebarV2CardAlignment). */}
          {/* No overflow-hidden on the row: the trailing settle/X cell is
                h-6 and must overhang into py-2. Clipping here cut the 24px
                hover fill into a short rectangle. Rain clips itself in the
                status slot below. */}
          <div
            className={cn(
              "flex min-h-sidebar-18 min-w-0 items-center",
              /* fork:begin fork-sprint-tiles — see .fork/customizations.yaml#fork-sprint-tiles
                 A sprint's line is as tall as its tile needs, so its card grows and keeps its padding. */
              sprintTile === null ? "h-sidebar-18" : "h-(--fork-sprint-line-height)",
              /* fork:end fork-sprint-tiles */
              SIDEBAR_V2_CARD_ALIGNMENT.titleGap,
            )}
          >
            {
              /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
              titleLead === null ? (
                title
              ) : (
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  {titleLead}
                  {/* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */}
                  {props.sprintList && !isRenaming ? (
                    <span className="-me-1 flex min-w-0 items-center gap-1">
                      {title}
                      {props.sprintList.fold}
                    </span>
                  ) : (
                    title
                  )}
                  {/* fork:end fork-sprint-thread-list */}
                </span>
              )
              /* fork:end sidebar-v2-compact-cards */
            }
            {isRegeneratingTitle ? (
              <span role="status" className="sr-only">
                Regenerating title
              </span>
            ) : null}
            {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                Trailing group (Figma 364:18276): the hover actions cell, the pinned glyph, then the status mark flush
                with the card's content edge. Status is a cell of its own,
                after the actions, on purpose: it used to share their
                crossfade cell, went to opacity-0 on hover, became a stacking
                context and hit-tested above settle. The PR badge moved down
                to the repo line (364:14308), so nothing here is a link. */}
            <span
              className={cn(
                "flex shrink-0 items-center",
                SIDEBAR_V2_CARD_ALIGNMENT.trailingGap,
                !keepStatusBox && cardStatusClassName,
              )}
            >
              {/* fork:end sidebar-v2-card-rows */}
              {/* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards
                  The repo line's facts as marks, leading the trailing group
                  so the title truncates against them. A thread card has no
                  repo line either (sidebar-v2-thread-cards), so it draws them too. */}
              {props.compact === true || threadCard ? (
                <SidebarV2ThreadCardCompactMarks
                  terminalSlot={terminalStatusIcon}
                  prSlot={prBadge}
                />
              ) : null}
              {/* fork:end sidebar-v2-compact-cards */}
              {/* Hover actions when offered, right-aligned so the title
                  truncates against them. */}
              {/* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */}
              {/* h-6, not the line's 18px: the hover actions need a 24px
                  target and it cannot fit in an 18px cell. The cell
                  is centred in the title line, so it overhangs 3px into the
                  py-2 above and through the 4px row gap below — flush with,
                  never over, the repo line (a thread card's 2px gap lets the
                  fill take the subtitle's top 1px, inside its 16px line box
                  and above any glyph). 0px of clearance is what the
                  design's 54px leaves once the hit target holds its 24px
                  WCAG floor (see custom/sidebarV2TrailingColumn — that
                  floor is design-wide, not this cell's private call).
                  Shrinking the cell to buy clearance would trade a visual
                  seam for a sub-minimum target. */}
              {/* fork:end sidebar-v2-row-action-hit-area */}
              {/* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */}
              {hasHoverActions ? (
                /* fork:end sidebar-v2-draft-rows */
                /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
                     The cell is custom/ThreadRowActionCell, shared with a sprint's thread cards. */
                <ThreadRowActionCell
                  /* fork:begin fork-cool-darker-theme — see .fork/customizations.yaml#fork-cool-darker-theme */
                  data-fork-thread-card-actions=""
                  /* fork:end fork-cool-darker-theme */
                  reveal="v2-row"
                  collapsesGap={showCardMachine}
                  open={snoozeMenuOpen}
                  // The offset is derived in custom/sidebarV2TrailingColumn with the rest of the column's.
                  className={cn(
                    SIDEBAR_V2_TRAILING_OFFSET.cardActions,
                    !keepStatusBox && PROJECT_ROW_OFFSET.collapsedActions,
                    /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                       Hover holds the actions back while the hint shows: a narrow row has no room for both. */
                    props.jumpLabel &&
                      !snoozeMenuOpen &&
                      "group-any-hover/v2-row:w-0 group-any-hover/v2-row:opacity-0",
                    /* fork:end sidebar-v2-card-rows */
                    isSwept && "hidden",
                  )}
                  onPin={rowActions.pin ? handlePinClick : null}
                  snooze={
                    showSnoozeButton
                      ? {
                          open: snoozeMenuOpen,
                          onOpenChange: setSnoozeMenuOpen,
                          onSnooze: handleSnoozePreset,
                          timestampFormat: props.timestampFormat,
                          environmentId: thread.environmentId,
                        }
                      : null
                  }
                  onSettle={rowActions.settle ? handleSettleClick : null}
                  onSettlePointerDown={handleActionPointerDown}
                >
                  {/* fork:end fork-sprints */}
                  {/* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */}
                  {showDiscardDraft ? (
                    <SidebarV2IconButton
                      aria-label="Discard draft"
                      onClick={handleDiscardDraftClick}
                    >
                      <XIcon className="size-3" />
                    </SidebarV2IconButton>
                  ) : null}
                  {/* fork:end sidebar-v2-draft-rows */}
                </ThreadRowActionCell>
              ) : null}
              {/* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area
                  Pinned state rides the title line as a 12px glyph ahead of
                  the docked glyph and status mark: the pinned block above the divider
                  carries the grouping, the glyph names the state per card. */}
              {pinIndicator}
              {/* fork:end sidebar-v2-row-action-hit-area */}
              {/* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */}
              {docked ? <SidebarDockedMark /> : null}
              {/* fork:end fork-split-threads */}
              {/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */}
              {showCardMachine ? (
                <SidebarV2ThreadCardMachineMark machine={machine} isRemote={machineIsRemote} />
              ) : null}
              {/* fork:end fork-thread-machine */}
              {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                  The status box (Figma 364:17299 `Vector`, 9.75px): the
                  design's 10px wide by the rain's 14 tall, pulled 2px past
                  the content edge so it centres on the trailing axis. The
                  marks inside keep their own sizes and centre in it.
                  pointer-events-none: a mark is never a target, and it must
                  never hit-test above the actions. */}
              {keepStatusBox ? (
                <span
                  className={cn(
                    "pointer-events-none flex shrink-0 items-center justify-center overflow-hidden",
                    SIDEBAR_V2_CARD_ALIGNMENT.statusBox,
                    /* fork:begin sidebar-v2-thread-cards — see .fork/customizations.yaml#sidebar-v2-thread-cards */
                    cardStatusClassName,
                    /* fork:end sidebar-v2-thread-cards */
                    (isSwept || props.jumpLabel) && "hidden",
                  )}
                >
                  {showCardStatus ? (
                    <SidebarV2StatusMark
                      status={topStatus}
                      seed={threadKey}
                      idle={showDiscardDraft ? "draft" : "dot"}
                    />
                  ) : null}
                </span>
              ) : null}
              {/* fork:end sidebar-v2-card-rows */}
              {isSwept ? sweepBadge : null}
            </span>
          </div>
          {/* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards
              The second line, by shape: none on a compact card, the project and model on a
              thread card (sidebar-v2-thread-cards), else the full repo line. */}
          {props.compact === true ? null : cardShape === "threadCard" ? (
            <SidebarV2ThreadCardSubtitle
              projectTitle={props.projectTitle}
              projectTitleHidden={cardProjectTitleHidden}
              modelLabel={cardModelName}
            />
          ) : (
            /* fork:end sidebar-v2-compact-cards */
            <SidebarV2ThreadCardMeta
              projectTitle={props.projectTitle}
              /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
              projectTitleHidden={cardProjectTitleHidden}
              /* fork:end sidebar-v2-project-grouping */
              /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                 The project favicon, pre-built above beside the terminal glyph. */
              projectIconSlot={projectIcon}
              /* fork:end sidebar-v2-card-rows */
              branch={thread.branch}
              // fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
              // The same predicate the row already uses to pick its git cwd and
              // env mode above, so the mark cannot claim a worktree the rest of
              // the row is not treating as one.
              // fork:end sidebar-v2-card-rows
              hasWorktree={thread.worktreePath !== null}
              /* fork:begin sidebar-v2-dev-server-pulse — see .fork/customizations.yaml#sidebar-v2-dev-server-pulse */
              devServerPort={devServerPort}
              /* fork:end sidebar-v2-dev-server-pulse */
              /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                 Upstream's terminal-status glyph (#4712), pre-built above and
                 handed in as a slot so the fork card keeps upstream's
                 after-the-branch reading order without upstream state crossing
                 the component boundary. */
              terminalSlot={terminalStatusIcon}
              /* fork:end sidebar-v2-card-rows */
              /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                 The PR badge, pre-built above: a link with upstream's tone and
                 click routing, so it stays on the row's side of the seam.
                 The tooltip keeps modelLabel beside its icon. */
              prSlot={prBadge}
              modelLabel={cardModelName}
              /* fork:end sidebar-v2-card-rows */
              /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
              isRemote={machineIsRemote}
              machineSlot={machineSlot}
              /* fork:end fork-thread-machine */
            />
            /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
          )}
          {/* fork:end sidebar-v2-compact-cards */}
        </div>
        {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
            The hint takes the status mark's place in a column of its own: 28px, the room the
            title line already keeps for that mark, so a short label moves nothing. */}
        {props.jumpLabel ? (
          <span className="relative z-10 flex min-w-7 shrink-0 justify-center pe-1">
            <JumpHintBadge label={props.jumpLabel} />
          </span>
        ) : null}
        {/* fork:end sidebar-v2-card-rows */}
        {/* fork:begin fork-sidebar-row-hover-card — see .fork/customizations.yaml#fork-sidebar-row-hover-card */}
      </div>
      {/* fork:end fork-sidebar-row-hover-card */}
    </li>
  );
});

/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
   Upstream's `latestTurnDiff` stub stood here. It always returned null — shells
   carry no checkpoint summaries — and the fork card was its only caller, so it
   went out with the row that displayed diff counts (Figma 113:724 draws none).
   Port it back, with a call site, if the shell projection ever grows the field
   and the design finds somewhere to put it. */
/* fork:end sidebar-v2-card-rows */

export default function Sidebar({ routeReveal }: { routeReveal: SidebarRouteReveal }) {
  const gt = useGT();
  const messages = useMessages();
  const {
    projects,
    serverConfigs,
    projectGroups,
    environmentLabelById,
    providerEntriesByEnvironment,
    projectByKey,
    projectDisplayNameByKey,
    projectIconFallbacksByKey,
  } = useSidebarLookups();
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  /* fork:end sidebar-v2-project-grouping */
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  const reorderProjects = useUiStateStore((store) => store.reorderProjects);
  /* fork:end sidebar-v2-project-grouping */
  // Quiet: held through streaming ticks, and already without threads tagged to hide (#29053).
  const threads = useQuietThreadShells();
  const promotingDraftThreadKeys = usePromotingDraftThreadKeys();
  // A draft being sent reads as launching, so its row moves from draft to Working in one step.
  const listedThreads = useMemo(
    () =>
      promotingDraftThreadKeys.length === 0
        ? threads
        : threads.map((thread) =>
            promotingDraftThreadKeys.includes(
              scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
            )
              ? asLaunchingThread(thread)
              : thread,
          ),
    [promotingDraftThreadKeys, threads],
  );
  /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
  const modePolicy = useSidebarModePolicy();
  // Read off the policy: the memoized menu handler below depends on the callee itself.
  const moveThreadToMode = modePolicy.moveThread;
  /* fork:end fork-chat-mode */
  const delegatedUnderParent = useDelegatedUnderParent();
  /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
  const botWorkByKey = botWorkByBot(threads);
  // Picking a bot whose work needs you opens its Threads panel, so that work is in view.
  const openBotWorkOnPick = useStableCallback((threadRef: ScopedThreadRef) => {
    if (botWorkByKey.get(scopedThreadKey(threadRef))?.attention != null)
      openBotThreadsPanel(threadRef);
  });
  /* fork:end fork-bot-work-threads */
  /* fork:begin sidebar-v2-threads-fold — see .fork/customizations.yaml#sidebar-v2-threads-fold */
  const [isListSectionCollapsed, toggleListSectionCollapsed] = useSidebarV2CollapsedListSections();
  /* fork:end sidebar-v2-threads-fold */
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
     Sprints list in their own section above the threads, in Code only: Chat lists chats alone. */
  const sprintThreads = listSidebarSprints(threads);
  const sprintView = useSidebarSprints(sprintThreads, threads);
  const { shownSprints } = sprintView;
  const sprintsSectionCollapsed = isListSectionCollapsed("sprints");
  /* fork:end fork-sprints */
  /* fork:begin fork-sprint-rules-refresh — see .fork/customizations.yaml#fork-sprint-rules-refresh */
  useRefreshSprintRules(sprintThreads, projectByKey);
  /* fork:end fork-sprint-rules-refresh */
  /* fork:begin fork-linked-work — see .fork/customizations.yaml#fork-linked-work */
  const membership = useProjectMembership();
  /* fork:end fork-linked-work */
  const router = useRouter();
  /* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs */
  // Read from the stable mobile context, so a sidebar toggle does not re-render this list.
  const {
    isMobile,
    setOpenMobile,
    setOpen: setSidebarOpen,
    onCollapse: onSidebarCollapse,
  } = useSidebarMobile();
  /* fork:end fork-collapsed-thread-tabs */
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const threadPopoutWindowsEnabled = useClientSettings((s) => s.threadPopoutWindowsEnabled);
  const confirmThreadDelete = useClientSettings((s) => s.confirmThreadDelete);
  const confirmThreadArchive = useClientSettings((s) => s.confirmThreadArchive);
  const sidebarProjectSortOrder = useClientSettings((s) => s.sidebarProjectSortOrder);
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
  const workingShelfEnabled =
    useClientSettings((s) => s.sidebarWorkingShelfEnabled) && modePolicy.workingShelf;
  /* fork:end fork-chat-mode */
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  // One grouping value: flat, by project, by status (sidebar-v2-status-grouping), or by project
  // with status sections inside each (sidebar-v2-project-status-grouping), which is both below.
  const [storedGrouping, setGrouping] = useSidebarV2Grouping();
  /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
  const grouping = modePolicy.grouping(storedGrouping);
  /* fork:end fork-chat-mode */
  const groupByProject = grouping === "project" || grouping === "project-status";
  const [collapsedProjectKeys, toggleProjectGroupCollapsed] = useSidebarV2CollapsedProjects();
  /* fork:end sidebar-v2-project-grouping */
  /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
  const statusGrouped = grouping === "status" || grouping === "project-status";
  const [collapsedStatusSections, toggleStatusSectionCollapsed] =
    useSidebarV2CollapsedStatusSections();
  const [collapsedProjectStatusKeys, toggleProjectStatusCollapsed] =
    useSidebarV2CollapsedProjectStatusSections();
  // Old servers without visited tracking keep the watermark here; the section
  // has to read it the way each row does, or a row's dot and its section
  // disagree.
  // Only status grouping reads it; the other modes select a stable empty
  // record so a visit cannot re-render and re-section them.
  const threadLastVisitedAtById = useUiStateStore((store) =>
    statusGrouped ? store.threadLastVisitedAtById : EMPTY_LAST_VISITED_AT_BY_ID,
  );
  /* fork:end sidebar-v2-status-grouping */
  /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
  const [compactCards, setCompactCards] = useSidebarV2CompactCards();
  const [listSectionCompactCards, setListSectionCompactCards] =
    useSidebarV2ListSectionCompactCards();
  /* fork:end sidebar-v2-compact-cards */
  /* fork:begin fork-sprints-grid — see .fork/customizations.yaml#fork-sprints-grid */
  const [sprintsGrid, setSprintsGrid] = useSidebarV2SprintsGrid();
  /* fork:end fork-sprints-grid */
  /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
  const [showSprintThreads, setShowSprintThreads] = useLocalStorage(
    "t3code:fork:sidebar-v2-sprint-threads:v1",
    false,
    Schema.Boolean,
  );
  const [showSprintThreadProviders, setShowSprintThreadProviders] = useLocalStorage(
    "t3code:fork:sidebar-v2-sprint-thread-providers:v1",
    true,
    Schema.Boolean,
  );
  /* fork:end fork-sprint-thread-list */
  const {
    settleThread,
    unsettleThread,
    snoozeThread,
    unsnoozeThread,
    pinThread,
    confirmAndUnpinThread,
    requestThreadsUnpinConfirmation,
    setThreadAutoSettle,
    turnThreadIntoProject,
    reorderPinnedThread,
    markThreadUnread,
    archiveThread,
    deleteThread,
  } = useThreadActions();
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const regenerateThreadTitle = useOrchestrationCommand(threadEnvironment.regenerateTitle, {
    reportFailure: false,
  });
  const { copyToClipboard: copyPathToClipboard } = useCopyToClipboard<{ path: string }>({
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Failed to copy path`,
          description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
        }),
      );
    },
  });
  const { copyToClipboard: copyBranchToClipboard } = useCopyToClipboard<{ branch: string }>({
    target: {
      target: "branch name",
      unavailableMessage: msg("Clipboard API is unavailable while copying branch name."),
      failureMessage: msg("Failed to copy branch name to the clipboard."),
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Failed to copy branch`,
          description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
        }),
      );
    },
  });
  const { copyToClipboard: copyThreadIdToClipboard } = useCopyToClipboard<{ threadId: ThreadId }>({
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Failed to copy thread ID`,
          description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
        }),
      );
    },
  });
  const newThreadContext = useHandleNewThread();
  const composerRef = useComposerHandleContext();
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
  const listScrollGutterRef = useScrollGutterWidth();
  /* fork:end fork-sidebar-chrome */
  const openAddProjectCommandPalette = useCallback(() => {
    if (isMobile) setOpenMobile(false);
    openCommandPalette({ open: "add-project" });
  }, [isMobile, setOpenMobile]);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const clearSelection = useThreadSelectionStore((s) => s.clearSelection);
  const toggleThreadSelection = useThreadSelectionStore((s) => s.toggleThread);
  const rangeSelectTo = useThreadSelectionStore((s) => s.rangeSelectTo);
  const acknowledgeWoke = useMarkThreadVisited();
  // A Settings or Usage modal keeps the thread behind it current.
  const routeTarget = useShownThreadRouteTarget().shownTarget;
  // Read matches, not location, so this agrees with the params routeTarget reads.
  const routeUtilityPathname = useMatches({
    select: (matches) =>
      matches.find((match) => isSidebarUtilityPage(match.pathname))?.pathname ?? null,
  });
  const routeDraftThread = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getDraftSession(routeTarget.draftId) : null,
  );
  const routeDraftRedirect = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getPromotedDraftRedirect(routeTarget.draftId) : null,
  );
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  // Upstream only resolves a draft route after promotion. Unpromoted drafts
  // still own a reserved thread id — use it so the sidebar card highlights
  // and keyboard order treat the draft the same as any other open thread.
  const routeThreadRef = useMemo(() => {
    const promoted = resolveActiveThreadRouteRef(routeTarget, routeDraftThread, routeDraftRedirect);
    if (promoted) return promoted;
    if (routeTarget?.kind === "draft" && routeDraftThread) {
      return scopeThreadRef(routeDraftThread.environmentId, routeDraftThread.threadId);
    }
    return null;
  }, [routeDraftRedirect, routeDraftThread, routeTarget]);
  /* fork:end sidebar-v2-draft-rows */
  const routeThreadKey = routeThreadRef ? scopedThreadKey(routeThreadRef) : null;
  // An open subagent has no row of its own; the ancestor row stands in for it.
  const routeListedThreadRef =
    routeThreadRef === null ? null : resolveListedAncestorThreadRef(routeThreadRef, threads);
  const routeRowThreadKey =
    routeListedThreadRef === null
      ? null
      : scopedThreadKey(
          /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
          botWorkRowRef(routeListedThreadRef.threadId, routeListedThreadRef.environmentId, threads),
          /* fork:end fork-bot-work-threads */
        );
  // The open draft's first send names its thread in place; a finalized draft reached by
  // navigation resolves through its redirect instead, and still reveals.
  const routeKeyInPlace = routeDraftThread?.promotedTo != null;
  // An unsent draft or a utility page such as Pull Requests lists no row but is
  // still a route, so returning to the previous thread counts as a new route;
  // null is left for Settings' gap.
  const routeRevealKey =
    routeRowThreadKey ??
    (routeTarget?.kind === "draft"
      ? `draft:${routeTarget.draftId}`
      : routeUtilityPathname === null
        ? null
        : `page:${routeUtilityPathname}`);
  // Post-settle navigation validates against the CURRENT route, not the one
  // captured when the settle started: if the user navigated elsewhere while
  // the command was in flight, completing it must not yank them away.
  const routeThreadKeyRef = useRef(routeThreadKey);
  routeThreadKeyRef.current = routeThreadKey;
  const routeRowThreadKeyRef = useRef(routeRowThreadKey);
  routeRowThreadKeyRef.current = routeRowThreadKey;

  const environmentMachineById = useEnvironmentMachines();
  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  // Keyed on the project list alone. The active-thread list churns on inputs
  // grouping does not care about — the quantized clock, capability
  // descriptors, PR states arriving one per row — and rebuilding this index on
  // each of those is work per project for an answer that has not changed.
  const projectRefIndex = useMemo(() => createProjectRefIndex(projectGroups), [projectGroups]);
  /* fork:end sidebar-v2-project-grouping */
  const projectGroupsRef = useRef(projectGroups);
  projectGroupsRef.current = projectGroups;

  /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
  const holdMinute = useSidebarV2HoldMinute(statusGrouped);
  /* fork:end sidebar-v2-status-grouping */
  // Minute-quantized clocks would delay second-precise snooze wakes by up to a minute.
  const snoozeWakeClock = useSnoozeWakeClock(threads);
  // The Working shelf's exit grace expires on the tracker's own timer.
  const inboxReturnsVersion = useSyncExternalStore(
    inboxReturns.subscribe,
    inboxReturns.getSnapshot,
  );

  // Project scope: one menu above the list. Scoping filters the list without
  // making the header width depend on the number or length of project names.
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
     The scope is a set of project keys rather than one key: the filter menu's
     checkboxes toggle projects in and out, and an empty set means every
     project. scopedProjectKeys stays null-for-unscoped so the partition below
     reads exactly as before. */
  const [projectScopeKeys, setProjectScopeKeys] =
    useState<ReadonlySet<string>>(EMPTY_PROJECT_SCOPE);
  const [projectScopeMenuState, dispatchProjectScopeMenu] = useReducer(
    reduceSidebarProjectScopeMenuState,
    { open: false, query: "" },
  );
  const scopeGroups = pickableProjectGroups(projectGroups);
  const scopedProjectGroups = useMemo(
    () => scopeGroups.filter((project) => projectScopeKeys.has(project.projectKey)),
    [scopeGroups, projectScopeKeys],
  );
  const scopedProjectKeys = useMemo(
    () =>
      /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode
         Chat has no scope: Code's choice waits, unapplied, for Code. */
      !modePolicy.projectControls ||
      /* fork:end fork-chat-mode */
      scopedProjectGroups.length === 0
        ? null
        : new Set(
            scopedProjectGroups.flatMap((group) =>
              group.memberProjectRefs.map(
                (projectRef) => `${projectRef.environmentId}:${projectRef.projectId}`,
              ),
            ),
          ),
    [
      scopedProjectGroups,
      /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
      modePolicy.projectControls,
      /* fork:end fork-chat-mode */
    ],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- notifications outside React follow the visible sidebar's folder filter
  useEffect(() => {
    useUiStateStore
      .getState()
      .setSidebarProjectScopeKeys(
        modePolicy.projectControls ? scopedProjectGroups.map((group) => group.projectKey) : [],
      );
  }, [modePolicy.projectControls, scopedProjectGroups]);
  // How many projects the list can show: every project when unscoped, else
  // the scoped ones. Grouping and its unavailable-reason read this.
  const visibleProjectCount =
    scopedProjectGroups.length === 0 ? projectGroups.length : scopedProjectGroups.length;
  // One name, or a count — what the filter button's tooltip and the empty
  // state call the scope.
  const scopedProjectsLabel =
    /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
    scopedProjectKeys === null
      ? null
      : /* fork:end fork-chat-mode */
        scopedProjectGroups.length > 1
        ? `${scopedProjectGroups.length} projects`
        : (scopedProjectGroups[0]?.displayName ?? null);
  // A scoped project that goes away (deleted, environment gone) leaves the
  // scope, so a stale key cannot keep the filter lit over nothing — but only
  // once every catalog environment has a live project snapshot (upstream
  // #9416): a cached or disconnected environment cannot prove a project gone.
  // Configs identify scratch projects (upstream #17050), so they must have
  // arrived too.
  const allProjectSnapshotsReady = useAllEnvironmentProjectSnapshotsReady();
  const allProjectConfigsReady = useAtomValue(environmentProjects.projectConfigsReadyAtom);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- prunes scope keys whose project is gone once every environment's snapshot can prove it
  useEffect(() => {
    if (
      allProjectSnapshotsReady &&
      allProjectConfigsReady &&
      scopedProjectGroups.length !== projectScopeKeys.size
    ) {
      setProjectScopeKeys(
        scopedProjectGroups.length === 0
          ? EMPTY_PROJECT_SCOPE
          : new Set(scopedProjectGroups.map((group) => group.projectKey)),
      );
    }
  }, [allProjectConfigsReady, allProjectSnapshotsReady, projectScopeKeys, scopedProjectGroups]);
  // Scope flips drop the selection: rows selected under the old scope may be
  // hidden now, and bulk actions must never count or touch invisible rows.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- clears the shared thread-selection store whenever the project scope changes
  useEffect(() => {
    clearSelection();
  }, [clearSelection, projectScopeKeys]);
  /* fork:end fork-sidebar-chrome */
  // History, the palette and links can open a thread the scope hides. Render
  // decides the widening; the open row's ref scrolls to it once it mounts.
  const { widensScope: revealWidensScope } = resolveSidebarRouteReveal({
    reveal: routeReveal,
    routeKey: routeRevealKey,
    routeKeyInPlace,
    isSearching: false,
    scopedProjectKeys,
    delegatedUnderParent,
    findThread: (key) =>
      threads.find(
        (candidate) =>
          scopedThreadKey(scopeThreadRef(candidate.environmentId, candidate.id)) === key &&
          /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode
             Widening the scope cannot list a thread the open mode hides. */
          modePolicy.listsThread(candidate),
        /* fork:end fork-chat-mode */
      ),
    /* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles */
    pinnedProjectWorkLists: modePolicy.pinnedProjectWorkLists,
    /* fork:end fork-sidebar-profiles */
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a route reveal widens the session project scope so the open thread's row lists
  useEffect(() => {
    if (revealWidensScope) setProjectScopeKeys(EMPTY_PROJECT_SCOPE);
  }, [revealWidensScope]);
  const revealActiveRow = useActiveRowReveal(routeReveal, routeRevealKey, routeKeyInPlace);
  const [departingThreadKey, setDepartingThreadKey] = useState<string | null>(null);
  if (departingThreadKey !== null && departingThreadKey !== routeThreadKey) {
    setDepartingThreadKey(null);
  }
  const departRouteThread = useCallback(
    (threadKey: string) => setDepartingThreadKey(threadKey),
    [],
  );
  const stayOnRouteThread = useCallback(
    (threadKey: string) =>
      setDepartingThreadKey((current) => (current === threadKey ? null : current)),
    [],
  );
  const shelfRouteThreadKey = routeRowThreadKey === departingThreadKey ? null : routeRowThreadKey;

  const openProjectSettings = useCallback(
    (projectGroup: SidebarProjectSnapshot, projectRef?: ScopedProjectRef) => {
      if (isMobile) {
        setOpenMobile(false);
      }
      void router.navigate({
        to: "/projects/$projectKey",
        params: {
          projectKey: getSidebarProjectSettingsKey(
            projectGroup,
            projectGroupingSettings,
            projects,
            projectRef,
          ),
        },
      });
    },
    [isMobile, projectGroupingSettings, projects, router, setOpenMobile],
  );
  // Safari can send a click after Ctrl+click opens settings. Ignore that one
  // selection, then clear the guard when the picker opens again.
  const suppressNextScopeChangeRef = useRef(false);
  const handleProjectSettings = useCallback(
    (
      event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLInputElement>,
      projectGroup: SidebarProjectSnapshot,
    ) => {
      event.preventDefault();
      event.stopPropagation();
      suppressNextScopeChangeRef.current = true;
      dispatchProjectScopeMenu({ type: "project-settings-opened" });
      openProjectSettings(projectGroup);
    },
    [openProjectSettings],
  );
  // Settled threads stay in the live shell stream (settled ≠ archived), so
  // the partition works directly off live shells: no archived-snapshot
  // merging, no optimistic holds. Archived threads remain hidden here —
  // archive keeps its original "remove from sidebar" meaning.
  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  const draftThreadsByThreadKey = useComposerDraftStore((store) => store.draftThreadsByThreadKey);
  const projectDefaultModelByKey = useMemo(
    () =>
      new Map(
        projects.map((project) => [
          `${project.environmentId}:${project.id}`,
          project.defaultModelSelection,
        ]),
      ),
    [projects],
  );
  // Kept while no thread joins or leaves, so shell changes leave the draft rows as they were.
  const serverThreadKeys = useQuietThreadShellKeys();
  // Prompt titles are read from getState() on route/shell changes — not
  // subscribed per keystroke — so typing in the composer does not rebuild the
  // partition. Leaving the draft (routeThreadKey) is what refreshes the label.
  const hasDraftThreads = Object.keys(draftThreadsByThreadKey).length > 0;
  const draftSnapshotRouteKey = hasDraftThreads ? routeThreadKey : null;
  const draftRows = useMemo(
    () =>
      !hasDraftThreads
        ? []
        : listSidebarDraftRows({
            draftsById: draftThreadsByThreadKey,
            modelSelectionForDraft: (draftId, draft) =>
              sidebarDraftModelSelection({
                composerDraft: useComposerDraftStore.getState().getComposerDraft(draftId),
                fallback:
                  projectDefaultModelByKey.get(`${draft.environmentId}:${draft.projectId}`) ??
                  NO_PROVIDER_MODEL_SELECTION,
              }),
            // Attachment chips are stored as reference tokens in the prompt
            // (upstream #11265); the card title shows their labels instead.
            promptForDraft: (draftId) =>
              replaceComposerContextReferences(
                useComposerDraftStore.getState().getComposerDraft(draftId)?.prompt ?? "",
                (occurrence) => occurrence.label,
              ),
            hasServerShell: (threadRef) => serverThreadKeys.has(scopedThreadKey(threadRef)),
          })
            /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
            // Code's drafts, by the threads' own rule; an unsent chat is never a row.
            .filter((row) => modePolicy.listsThread(row.shell)),
    /* fork:end fork-chat-mode */
    // draftSnapshotRouteKey: snapshot composer prompts on route change only while drafts exist.
    [
      draftSnapshotRouteKey,
      draftThreadsByThreadKey,
      hasDraftThreads,
      projectDefaultModelByKey,
      serverThreadKeys,
      /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
      modePolicy.listsThread,
      /* fork:end fork-chat-mode */
    ],
  );
  const draftIdByThreadKey = useMemo(() => indexDraftIdsByThreadKey(draftRows), [draftRows]);
  const draftIdByThreadKeyRef = useRef(draftIdByThreadKey);
  draftIdByThreadKeyRef.current = draftIdByThreadKey;
  /* fork:end sidebar-v2-draft-rows */
  // Config is cached for offline rendering, so its presence does not make a row writable.
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const {
    pinnedThreads,
    reorderablePinnedKeys,
    activeThreads,
    workingThreads,
    snoozedThreads,
    settledThreads,
    snoozeNow,
    visibleThreads,
  } = useMemo(() => {
    // Snooze classification uses a REAL clock, not the quantized minute:
    // wake times are second-precise and a woken thread must not linger on
    // the shelf for the rest of the minute. snoozeWakeClock re-runs this
    // memo exactly at the next wake boundary, inboxReturnsVersion when a
    // Working thread's exit grace ends.
    void snoozeWakeClock;
    void inboxReturnsVersion;
    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
    void holdMinute;
    /* fork:end sidebar-v2-status-grouping */
    // oxlint-disable-next-line react/purity -- second-precise snooze clock; snoozeWakeClock re-runs this memo at each wake
    const preciseNow = new Date().toISOString();
    // Subagent child threads live in the parent's Agents surface, not the
    // sidebar roster (v2 models them as real threads with lineage).
    const visible = filterSidebarV2VisibleThreads(
      listedThreads,
      scopedProjectKeys,
      delegatedUnderParent,
      /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
      modePolicy.listsThread,
      /* fork:end fork-chat-mode */
      /* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles */
      modePolicy.pinnedProjectWorkLists,
      /* fork:end fork-sidebar-profiles */
    );
    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
       Status grouping orders its sections by return too, and draws its own
       Working section, so the beta shelf stands down while it is on. */
    const inboxObservation = inboxReturns.observe(
      workingShelfEnabled || statusGrouped ? listedThreads : null,
    );
    const workingShelfActive = workingShelfEnabled && !statusGrouped;
    /* fork:end sidebar-v2-status-grouping */
    const pinned: EnvironmentThreadShell[] = [];
    const active: EnvironmentThreadShell[] = [];
    const working: EnvironmentThreadShell[] = [];
    // Working beta: only inbox threads fold away. Pins stay where the user
    // put them, and snoozed or settled threads keep their shelves.
    const inbox = (thread: EnvironmentThreadShell) =>
      workingShelfActive && inboxObservation.isWorking(thread) ? working : active;
    const snoozed: EnvironmentThreadShell[] = [];
    const settled: EnvironmentThreadShell[] = [];
    for (const thread of visible) {
      // Snooze outranks settlement and pinning until the thread wakes.
      const section = resolveThreadListSection({
        snoozed: effectiveSnoozed(thread, { now: preciseNow }),
        settled: thread.settledOverride === "settled",
        pinned: thread.pinnedAt != null,
      });
      (section === "snoozed"
        ? snoozed
        : section === "settled"
          ? settled
          : section === "pinned"
            ? pinned
            : inbox(thread)
      ).push(thread);
    }
    /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
    // Client-only drafts (plus → /draft/$id) never enter the shell stream
    // until the first send. Fold them into the active list so the card shows
    // up under the project the moment the draft exists.
    for (const row of draftRows) {
      const shell = row.shell;
      if (
        scopedProjectKeys !== null &&
        !scopedProjectKeys.has(`${shell.environmentId}:${shell.projectId}`)
      ) {
        continue;
      }
      active.push(shell);
    }
    /* fork:end sidebar-v2-draft-rows */
    return {
      // One shared rule on every platform (see sortPinnedThreadsByOrderKey):
      // user-arranged keys first, keyless threads in creation order below.
      // Server capability only gates DRAGGING — it must not influence the
      // sort, or mixed-version fleets would render different pinned orders on
      // web and mobile from the same data.
      pinnedThreads: sortPinnedThreadsForSidebar(pinned),
      reorderablePinnedKeys: new Set(
        pinned
          .filter(
            (thread) =>
              connectedEnvironmentIds.includes(thread.environmentId) &&
              serverConfigs.has(thread.environmentId),
          )
          .map((thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
      ),
      // Working beta: the inbox is ordered by when each thread last came back
      // to the user, so a thread leaving the Working shelf lands on top.
      activeThreads: workingShelfEnabled
        ? sortInboxThreadsByReturn(active, inboxObservation.returnedAt)
        : sortActiveThreadsByOrderKey(active),
      // Newest send first; finishing and waking again do not move a row.
      workingThreads: sortWorkingThreadsBySend(working),
      // Soonest wake first: "what comes back next" is the shelf's question.
      snoozedThreads: snoozed.toSorted(
        (left, right) =>
          (Date.parse(left.snoozedUntil ?? "") || 0) - (Date.parse(right.snoozedUntil ?? "") || 0),
      ),
      settledThreads: sortSettled(settled),
      snoozeNow: preciseNow,
      /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode
         Every mode's: the server's older-settled counts hold chats and Code threads alike. */
      visibleThreads: modePolicy.chat
        ? visible
        : filterSidebarV2VisibleThreads(
            listedThreads,
            scopedProjectKeys,
            delegatedUnderParent,
            undefined,
          ),
      /* fork:end fork-chat-mode */
    };
  }, [
    delegatedUnderParent,
    /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
    draftRows,
    /* fork:end sidebar-v2-draft-rows */
    scopedProjectKeys,
    serverConfigs,
    connectedEnvironmentIds,
    inboxReturnsVersion,
    snoozeWakeClock,
    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
    statusGrouped,
    holdMinute,
    /* fork:end sidebar-v2-status-grouping */
    listedThreads,
    workingShelfEnabled,
    /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
    modePolicy.listsThread,
    modePolicy.pinnedProjectWorkLists,
    modePolicy.chat,
    /* fork:end fork-chat-mode */
  ]);

  // The settled tail renders in pages: history shouldn't dominate the
  // sidebar, and the common lookups are recent. Expansion resets when the
  // filter context changes so a scope/search flip never inherits a deep
  // page state.
  const [settledVisibleCount, setSettledVisibleCount] = useState(THREAD_LIST_SETTLED_INITIAL_COUNT);
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
  const settledResetKey =
    scopedProjectGroups.map((group) => group.projectKey).join("\u0000") || "all";
  /* fork:end fork-sidebar-chrome */
  const lastSettledResetKeyRef = useRef(settledResetKey);
  if (lastSettledResetKeyRef.current !== settledResetKey) {
    lastSettledResetKeyRef.current = settledResetKey;
    setSettledVisibleCount(THREAD_LIST_SETTLED_INITIAL_COUNT);
  }
  const [settledShelfExpanded, setSettledShelfExpanded] = useLocalStorage(
    SETTLED_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  // Older settled threads load in pages; the shelf lists them only as far as they are loaded.
  const olderSettledShelf = useOlderSettledShelf({
    scopes: resolveOlderSettledScopes({
      environmentIds: [...serverConfigs.keys()],
      scopedProjectKeys,
    }),
    expanded: settledShelfExpanded,
    visibleCount: settledVisibleCount,
  });
  const listedSettledRows = settledThreads.filter(olderSettledShelf.isListed);
  // The partition's own list while every row is listed, so the memos below keep their inputs.
  const listedSettledThreads =
    listedSettledRows.length === settledThreads.length ? settledThreads : listedSettledRows;
  const olderSettledFailed = useOlderSettledShelfGrowth(
    /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
    useChatSettledShelfPaging(olderSettledShelf, listedSettledThreads.length, modePolicy.chat),
    /* fork:end fork-chat-mode */
    listedSettledThreads,
  );
  const settledCount =
    settledThreads.length +
    /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode
       The server cannot count chats apart, so Chat counts the chats it holds. */
    (modePolicy.chat ? 0 : olderSettledShelf.unloadedCount(visibleThreads));
  /* fork:end fork-chat-mode */
  const visibleSettledThreads = useMemo(() => {
    const visible = listedSettledThreads.slice(0, settledVisibleCount);
    // The open thread must never hide under "Show more": navigating into a
    // deep settled thread (search, deep link) pulls its row into the visible
    // tail so the highlight and the un-settle affordance stay reachable.
    if (
      shelfRouteThreadKey !== null &&
      !visible.some(
        (thread) =>
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === shelfRouteThreadKey,
      )
    ) {
      const routeThread = settledThreads.find(
        (thread) =>
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === shelfRouteThreadKey,
      );
      if (routeThread !== undefined) visible.push(routeThread);
    }
    return visible.length === settledThreads.length ? settledThreads : visible;
  }, [listedSettledThreads, shelfRouteThreadKey, settledThreads, settledVisibleCount]);
  const hiddenSettledCount = Math.max(0, settledCount - visibleSettledThreads.length);
  const showMoreSettled = useCallback(
    () => setSettledVisibleCount((count) => count + THREAD_LIST_SETTLED_PAGE_COUNT),
    [],
  );
  const toggleSettledShelf = useCallback(
    () => setSettledShelfExpanded((value) => !value),
    [setSettledShelfExpanded],
  );
  const renderedSettledThreads = useMemo(() => {
    if (settledShelfExpanded) return visibleSettledThreads;
    if (shelfRouteThreadKey === null) return EMPTY_THREADS;
    const routeThread = visibleSettledThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === shelfRouteThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [shelfRouteThreadKey, settledShelfExpanded, visibleSettledThreads]);

  // The snoozed shelf is collapsed by default: out of the way, never gone.
  // Collapsed threads don't render (and so don't participate in jump
  // shortcuts or multi-select), matching the settled tail's paging model.
  const [snoozedShelfExpanded, setSnoozedShelfExpanded] = useLocalStorage(
    SNOOZED_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  const toggleSnoozedShelf = useCallback(
    () => setSnoozedShelfExpanded((value) => !value),
    [setSnoozedShelfExpanded],
  );
  const visibleSnoozedThreads = useMemo(() => {
    if (snoozedShelfExpanded) return snoozedThreads;
    // The open thread must never vanish behind the collapsed shelf: a
    // snoozed thread reached by route (deep link, open before snoozing
    // elsewhere) keeps its row — with highlight and wake affordance — same
    // exception the settled tail's "Show more" makes.
    if (shelfRouteThreadKey === null) return EMPTY_THREADS;
    const routeThread = snoozedThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === shelfRouteThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [shelfRouteThreadKey, snoozedShelfExpanded, snoozedThreads]);

  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  // One section when flat, one per project when grouped: the list below renders
  // this sequence and the keyboard order flattens it, so the two cannot
  // disagree about what order the rows are in.
  //
  // Grouping needs somewhere to lead the eye that the alternatives do not
  // already cover: a sidebar showing one project — scoped to one, or with only
  // one — would draw a header that only repeats a label already on screen. A
  // scope of several projects still groups; projects outside it have no
  // active threads to bucket and drop out of the sections on their own.
  /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
  // Only status grouping reads the open thread; the other modes must not
  // re-section on every navigation, the busiest frame the list has.
  const statusOpenThreadKey = statusGrouped ? routeRowThreadKey : null;
  /* fork:end sidebar-v2-status-grouping */
  const showsProjectHeaders = groupByProject && visibleProjectCount > 1;
  const activeSections = useMemo((): ReadonlyArray<
    SidebarV2ListSection<EnvironmentThreadShell, SidebarProjectSnapshot>
  > => {
    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
       Status grouping comes out of the same sequence, so the render and the
       keyboard order below need no second path. The pipeline lives in
       custom/sidebarV2StatusGrouping. */
    if (statusGrouped) {
      const sections = buildSidebarV2StatusSections({
        threads: activeThreads,
        localLastVisitedAtById: threadLastVisitedAtById,
        now: snoozeNow,
        openThreadKey: statusOpenThreadKey,
        holds: completedHolds,
        returnedAt: inboxReturns.returnedAt,
        isDraft: (threadKey) => draftIdByThreadKey.has(threadKey),
      });
      return showsProjectHeaders
        ? nestStatusSectionsInProjects({ sections, projectGroups, projectRefIndex })
        : sections;
    }
    completedHolds.reset();
    /* fork:end sidebar-v2-status-grouping */
    return buildActiveThreadSections({
      threads: activeThreads,
      projectGroups,
      projectRefIndex,
      grouped: showsProjectHeaders,
    });
  }, [
    activeThreads,
    projectGroups,
    projectRefIndex,
    showsProjectHeaders,
    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
    draftIdByThreadKey,
    snoozeNow,
    statusGrouped,
    statusOpenThreadKey,
    threadLastVisitedAtById,
    /* fork:end sidebar-v2-status-grouping */
  ]);
  // Collapse filters the paint sequence: a closed group hides its cards, with
  // the open route thread kept visible so a deep link (or a collapse while
  // viewing) cannot bury the row you are on — same exception the snoozed shelf
  // makes. Paint and keyboard order both read this, so they cannot disagree.
  //
  // The keep reads a deferred copy of the route key. Opening another thread
  // is the busiest frame the app has — the route changes and the new chat
  // view mounts — and a kept card that leaves in that same frame takes the
  // list animation with it: its fade starts late, and the rows below slide up
  // unevenly behind it. Deferring the key lets the urgent render highlight the
  // new row and mount the view; the kept card then leaves in the quiet
  // re-render that follows, where AutoAnimate can fade it and reflow the rows
  // below in one clean pass. The highlight itself stays on the live key.
  const keptRouteThreadKey = useDeferredValue(routeRowThreadKey);
  /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
     Status grouping gives the pinned block a header like the status sections,
     shown only while something is pinned, and it collapses the same way: the
     open thread stays visible. Flat and project modes keep the divider. */
  const pinnedSectionShown = statusGrouped && pinnedThreads.length > 0;
  // The Working, Snoozed and Settled groups take the same header in every
  // grouping, so they read the same however the cards above are sectioned.
  const workingSectionShown = workingThreads.length > 0;
  const snoozedSectionShown = snoozedThreads.length > 0;
  const settledSectionShown = settledCount > 0;
  const pinnedCollapsed = pinnedSectionShown && collapsedStatusSections.has("pinned");
  const keepOpenRow = useCallback(
    (thread: EnvironmentThreadShell) =>
      keptRouteThreadKey !== null &&
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === keptRouteThreadKey,
    [keptRouteThreadKey],
  );
  const visiblePinnedThreads = useMemo(
    () => (pinnedCollapsed ? pinnedThreads.filter(keepOpenRow) : pinnedThreads),
    [keepOpenRow, pinnedCollapsed, pinnedThreads],
  );
  /* fork:end sidebar-v2-status-grouping */
  const visibleActiveSections = useMemo(
    () =>
      activeSections.map((section) => {
        const collapsed =
          /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
          section.kind === "status"
            ? collapsedStatusSections.has(section.status)
            : /* fork:end sidebar-v2-status-grouping */
              section.header !== null && collapsedProjectKeys.has(section.header.projectKey);
        // A closed folder keeps the open thread's card alone, without its status header.
        const statusSections =
          section.kind === "project" && section.header && section.statusSections && !collapsed
            ? visibleProjectStatusSections({
                projectKey: section.header.projectKey,
                statusSections: section.statusSections,
                collapsedKeys: collapsedProjectStatusKeys,
                keepThread: keepOpenRow,
              })
            : undefined;
        return {
          ...section,
          statusSections,
          collapsed,
          /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
          allThreads: section.threads,
          /* fork:end sidebar-section-mark-read */
          threads: statusSections
            ? statusSections.flatMap((status) => status.threads)
            : threadsVisibleInProjectSection({
                threads: section.threads,
                collapsed,
                keepThread: keepOpenRow,
              }),
        };
      }),
    [
      activeSections,
      collapsedProjectKeys,
      keepOpenRow,
      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
      collapsedProjectStatusKeys,
      collapsedStatusSections,
      /* fork:end sidebar-v2-status-grouping */
    ],
  );
  /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
     Drafts is the top group, above the pinned block, so it is split off by
     name and painted on its own; the section loop and the flatten below read
     the rest. Outside status grouping the rest is every section. */
  const { draftsSection, listSections } = useMemo(
    () => splitSidebarV2DraftsSection(visibleActiveSections),
    [visibleActiveSections],
  );
  // Hide the standalone Threads row whenever grouping headers are on screen
  // (they carry the view menu's gear on hover);
  // keep Threads as the fallback for ungrouped or empty lists.
  const hasGroupingHeaders =
    !modePolicy.chat &&
    (statusGrouped
      ? draftsSection !== null ||
        pinnedSectionShown ||
        listSections.some((section) => section.kind === "status" || section.header !== null) ||
        snoozedSectionShown ||
        settledSectionShown
      : groupByProject && listSections.some((section) => section.header !== null));
  /* fork:end sidebar-v2-status-grouping */
  /* fork:begin sidebar-v2-threads-fold — see .fork/customizations.yaml#sidebar-v2-threads-fold */
  const threadsSectionCollapsed =
    !modePolicy.chat && !hasGroupingHeaders && isListSectionCollapsed("threads");
  /* fork:end sidebar-v2-threads-fold */
  // Positional consumers read this: resolveAdjacentThreadId (arrow nav),
  // rangeSelectTo (shift-select) and planForwardNavigation (where you land
  // after settling or snoozing the thread you are viewing). It has to be the
  // order the rows are painted in, or all three address the wrong row. The jump
  // labels are keyed by thread rather than by index, so they cannot
  // misaddress — but they are numbered from this list, so a stale order shows
  // them out of sequence down the screen.
  const orderedActiveThreads = useMemo(
    () => listSections.flatMap((section) => section.threads),
    [listSections],
  );
  const headerProjectsIn = folderProjects(threads);
  /* fork:end sidebar-v2-project-grouping */
  // The Working shelf (beta) collapses the same way, with the same route
  // exception: sending a message folds the open thread into the shelf, and
  // its row must stay visible there.
  const [workingShelfExpanded, setWorkingShelfExpanded] = useLocalStorage(
    WORKING_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  const toggleWorkingShelf = useCallback(
    () => setWorkingShelfExpanded((value) => !value),
    [setWorkingShelfExpanded],
  );
  const visibleWorkingThreads = useMemo(() => {
    if (workingShelfExpanded) return workingThreads;
    if (routeRowThreadKey === null) return EMPTY_THREADS;
    const routeThread = workingThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeRowThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [routeRowThreadKey, workingShelfExpanded, workingThreads]);

  const orderedThreads = useMemo(
    /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
       Pinned rows paint first and flat, above the grouped sections; the rest is
       the grouped paint order, so keyboard order and paint order stay one list.
       The Working shelf (beta) paints after the sections, before snoozed. */
    () => [
      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
      ...(draftsSection?.threads ?? EMPTY_THREADS),
      /* fork:end sidebar-v2-status-grouping */
      ...visiblePinnedThreads,
      ...orderedActiveThreads,
      ...visibleWorkingThreads,
      ...visibleSnoozedThreads,
      ...renderedSettledThreads,
    ],
    [
      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
      draftsSection,
      /* fork:end sidebar-v2-status-grouping */
      visiblePinnedThreads,
      orderedActiveThreads,
      visibleWorkingThreads,
      visibleSnoozedThreads,
      renderedSettledThreads,
    ],
    /* fork:end sidebar-v2-project-grouping */
  );
  /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads
     One model for the pairs: what paints, the keyboard and shift-select
     order, and which cards take a drop. Pinned rows sort through dnd-kit and
     shelf rows carry their own actions, so only active cards pair. */
  const splitPairs = useSplitThreadStore((state) => state.pairs);
  const dockActive = useSplitThreadStore((state) => state.docked !== null);
  const splitModel = useMemo(() => {
    const shelvedThreadKeys = new Set(
      [...visibleSnoozedThreads, ...renderedSettledThreads].map((thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      ),
    );
    return buildSidebarSplitModel({
      threads: orderedThreads,
      refOf: (thread) => scopeThreadRef(thread.environmentId, thread.id),
      pairs: splitPairs,
      canPair: (thread) =>
        thread.pinnedAt == null &&
        !shelvedThreadKeys.has(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
    });
  }, [orderedThreads, renderedSettledThreads, splitPairs, visibleSnoozedThreads]);
  /* fork:end fork-split-threads */
  const orderedThreadKeys = useMemo(
    () =>
      /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
      splitModel.order
        /* fork:end fork-split-threads */
        .map((thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
    [
      /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
      splitModel,
      /* fork:end fork-split-threads */
    ],
  );
  // Rows call back into the click handler without carrying the ordered list as
  // a prop — a fresh array identity per shell update would defeat every row's
  // memoization. The ref keeps shift-range-select working against the list as
  // rendered at click time.
  const orderedThreadKeysRef = useRef(orderedThreadKeys);
  orderedThreadKeysRef.current = orderedThreadKeys;
  const threadByKey = useMemo(
    () =>
      new Map(
        orderedThreads.map(
          (thread) =>
            [scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)), thread] as const,
        ),
      ),
    [orderedThreads],
  );
  // Handlers read these through refs: depending on per-update Map/Set
  // identities would give every row a fresh callback prop on each shell
  // event and defeat row memoization during streaming.
  const threadByKeyRef = useRef(threadByKey);
  threadByKeyRef.current = threadByKey;
  // handleNewThread is inherently unstable (depends on the projects list);
  // a ref keeps it out of attemptSettle's dependency array.
  const handleNewThreadRef = useRef(newThreadContext.handleNewThread);
  handleNewThreadRef.current = newThreadContext.handleNewThread;
  const settledThreadKeys = useMemo(
    () =>
      new Set(
        settledThreads.map((thread) =>
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        ),
      ),
    [settledThreads],
  );
  const settledThreadKeysRef = useRef(settledThreadKeys);
  settledThreadKeysRef.current = settledThreadKeys;
  const snoozedThreadKeys = useMemo(
    () =>
      new Set(
        snoozedThreads.map((thread) =>
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        ),
      ),
    [snoozedThreads],
  );
  const snoozedThreadKeysRef = useRef(snoozedThreadKeys);
  snoozedThreadKeysRef.current = snoozedThreadKeys;

  const jumpLabelByKey = useMemo(() => {
    const mapping = new Map<string, string>();
    for (const [index, threadKey] of orderedThreadKeys.entries()) {
      const jumpCommand = threadJumpCommandForIndex(index);
      if (!jumpCommand) break;
      const label = shortcutLabelForCommand(keybindings, jumpCommand);
      if (label) mapping.set(threadKey, label);
    }
    return mapping;
  }, [keybindings, orderedThreadKeys]);

  // Settled threads are live shells, so opening one is plain navigation:
  // history stays readable without un-settling, and sending a message or
  // starting a session un-settles server-side.
  const navigateToThread = useCallback(
    async (
      threadRef: ScopedThreadRef,
      opts?: { readonly replace?: boolean; readonly state?: HistoryState },
    ) => {
      if (useThreadSelectionStore.getState().selectedThreadKeys.size > 0) {
        clearSelection();
      }
      if (isMobile) {
        setOpenMobile(false);
      }
      /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
      const draftId = draftIdByThreadKeyRef.current.get(scopedThreadKey(threadRef));
      if (draftId) {
        await router.navigate({
          to: "/draft/$draftId",
          params: buildDraftThreadRouteParams(draftId),
          ...(opts?.replace === true ? { replace: true } : null),
          ...(opts?.state ? { state: opts.state } : null),
        });
        return;
      }
      /* fork:end sidebar-v2-draft-rows */
      await router.navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(threadRef),
        ...(opts?.replace === true ? { replace: true } : null),
        ...(opts?.state ? { state: opts.state } : null),
      });
    },
    [clearSelection, isMobile, router, setOpenMobile],
  );
  /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
  const activateThreadRow = useStableCallback((threadRef: ScopedThreadRef) => {
    openBotWorkOnPick(threadRef);
    return navigateToThread(threadRef);
  });
  /* fork:end fork-bot-work-threads */
  /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
  const openSprintChild = useStableCallback((ref: ScopedThreadRef, view: SprintChildView) => {
    openBotWorkOnPick(ref);
    return navigateToThread(ref, {
      state: sprintChildRouteState(ref, view),
    });
  });
  /* fork:end fork-sprint-thread-split */
  /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
  // Stable, so the handlers built in render never hold navigateToThread's ref reads.
  const openDroppedThread = useStableCallback((threadRef: ScopedThreadRef, replace: boolean) =>
    navigateToThread(threadRef, { replace }),
  );
  const splitDropProps = useSplitDropList("sidebar", {
    // A pair made while a thread is docked would stay hidden behind the dock.
    canPair: (threadKey) => !dockActive && splitModel.pairable.has(threadKey),
    openThreadKey: routeThreadKey,
    openThread: openDroppedThread,
  });
  /* fork:end fork-split-threads */

  const queuePendingFileDrop = useSidebarPendingFileDropStore((s) => s.queuePendingFileDrop);
  const clearPendingFileDrop = useSidebarPendingFileDropStore((s) => s.clearPendingFileDrop);
  const handleThreadFileDrop = useCallback(
    async (threadRef: ScopedThreadRef, files: File[]) => {
      /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
      const draftId = draftIdByThreadKeyRef.current.get(scopedThreadKey(threadRef));
      const target = draftId ?? threadRef;
      const location =
        draftId === undefined
          ? ({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(threadRef),
            } as const)
          : ({
              to: "/draft/$draftId",
              params: buildDraftThreadRouteParams(draftId),
            } as const);
      /* fork:end sidebar-v2-draft-rows */
      const landedBefore =
        router.buildLocation(location).pathname === router.state.location.pathname;
      if (landedBefore) {
        queuePendingFileDrop({ target, files });
        return;
      }

      // Hand files to the composer only once this drop's own history entry commits. Wait on that
      // entry, not navigate: TanStack leaves navigate pending when a blocker declines the push,
      // and settles it early when a later navigation starts.
      const navigationId = `sidebar-file-drop-${(nextFileDropNavigationId += 1)}`;
      const settled = Promise.withResolvers<void>();
      let queuedId: string | null = null;
      const unsubscribeCommit = router.history.subscribe(({ location }) => {
        if (location.state.sidebarFileDropId !== navigationId) return;
        if (queuedId === null) queuedId = queuePendingFileDrop({ target, files });
        settled.resolve();
      });
      const unsubscribeBlocked = onNavigationBlocked(router.history, (state) => {
        if (state.sidebarFileDropId === navigationId) settled.resolve();
      });
      navigateToThread(threadRef, { state: { sidebarFileDropId: navigationId } }).catch(() => {
        if (queuedId !== null) clearPendingFileDrop(queuedId);
        settled.resolve();
      });
      await settled.promise;
      unsubscribeCommit();
      unsubscribeBlocked();
    },
    [clearPendingFileDrop, navigateToThread, queuePendingFileDrop, router],
  );
  const [renamingThreadKey, setRenamingThreadKey] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");
  const renamingOriginalTitleRef = useRef("");
  const startThreadRename = useCallback(
    /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
    (threadRef: ScopedThreadRef, title: string, projectChild = false) => {
      /* fork:end fork-sprint-thread-list */
      if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) return;
      /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
      // Drafts are client-only until the first send; there is no server title
      // to rename, and the painted label is fixed ("New thread").
      if (draftIdByThreadKeyRef.current.has(scopedThreadKey(threadRef))) return;
      /* fork:end sidebar-v2-draft-rows */
      /* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs
       The title edits in place on the card: a rename from the collapsed tabs opens
       the sidebar, and one for a card the list hides never starts a hidden editor. */
      if (!projectChild && !threadByKeyRef.current.has(scopedThreadKey(threadRef))) return;
      if (!isMobile) setSidebarOpen(true);
      /* fork:end fork-collapsed-thread-tabs */
      setRenamingThreadKey(scopedThreadKey(threadRef));
      setRenamingTitle(title);
      renamingOriginalTitleRef.current = title;
      /* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs */
    },
    [isMobile, setSidebarOpen],
  );
  /* fork:end fork-collapsed-thread-tabs */
  const cancelThreadRename = useCallback(() => setRenamingThreadKey(null), []);
  const commitThreadRename = useCallback(
    (threadRef: ScopedThreadRef, title: string) => {
      const originalTitle = renamingOriginalTitleRef.current;
      void (async () => {
        if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) return;
        const trimmed = title.trim();
        setRenamingThreadKey(null);
        if (trimmed.length === 0) {
          toastManager.add({ type: "warning", title: gt`Thread title cannot be empty` });
          return;
        }
        if (trimmed === originalTitle) return;
        const result = await updateThreadMetadata({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, title: trimmed },
        });
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to rename thread`,
              description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
            }),
          );
        }
      })();
    },
    [gt, messages, updateThreadMetadata],
  );

  /* fork:begin fork-perf-optimizations — see .fork/customizations.yaml#fork-perf-optimizations */
  const handleThreadClick = useStableCallback(
    /* fork:end fork-perf-optimizations */
    (event: ReactMouseEvent, threadRef: ScopedThreadRef) => {
      if (isSidebarNestedLinkClick(event.target)) return;
      const isMac = isMacPlatform(navigator.platform);
      const isModClick = isMac ? event.metaKey : event.ctrlKey;
      const threadKey = scopedThreadKey(threadRef);
      const openThreadKey =
        routeRowThreadKey !== null && orderedThreadKeysRef.current.includes(routeRowThreadKey)
          ? routeRowThreadKey
          : null;
      if (isModClick) {
        event.preventDefault();
        toggleThreadSelection(threadKey, openThreadKey);
        return;
      }
      if (event.shiftKey) {
        event.preventDefault();
        rangeSelectTo(threadKey, orderedThreadKeysRef.current, openThreadKey);
        return;
      }
      if (routeThreadKey === threadKey) {
        // macOS keeps counting quick clicks across rows, so only the open row's trailing click is a double-click.
        if (isTrailingDoubleClick(event.detail)) return;
        if (event.detail === 1 && !isMobile && !window.matchMedia("(pointer: coarse)").matches) {
          const { terminalOpen } = selectThreadTerminalUiState(
            useTerminalUiStateStore.getState().terminalUiStateByThreadKey,
            threadRef,
          );
          if (!terminalOpen) composerRef?.current?.focusAtEnd();
        }
      }
      /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
      openBotWorkOnPick(threadRef);
      /* fork:end fork-bot-work-threads */
      navigateToThread(threadRef);
      if (routeThreadKey !== threadKey) return;
      const doc = event.currentTarget.ownerDocument;
      restoreFocusOnThreadReenter(threadRef, doc);
      if (renamingThreadKey === threadKey) return;
      // The click may move focus to the composer, so F2 still renames the row as the next key.
      const disarm = () => {
        doc.removeEventListener("keydown", onNextKey, true);
        doc.removeEventListener("pointerdown", disarm, true);
      };
      const onNextKey = (keyEvent: KeyboardEvent) => {
        disarm();
        const thread = threadByKeyRef.current.get(threadKey);
        if (keyEvent.key !== "F2" || keyEvent.defaultPrevented || !thread) return;
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        startThreadRename(threadRef, thread.title);
      };
      doc.addEventListener("keydown", onNextKey, true);
      doc.addEventListener("pointerdown", disarm, true);
    },
  );

  // A settle per thread at a time: double clicks and repeated menu picks
  // must not dispatch a second settle that fails and toasts a false error.
  const settlingThreadKeysRef = useRef(new Set<string>());
  // Parking the thread you're looking at (settle or snooze) moves you
  // forward: the next remaining card (never a settled or snoozed row, never
  // one leaving in the same batch), or a fresh draft in this project when it
  // was the last active one. Callers snapshot the plan BEFORE the command
  // mutates the partition; background parks never navigate (null plan).
  const planForwardNavigation = useCallback(
    (threadKey: string, coParkingKeys?: ReadonlySet<string>, wrap = true): (() => void) | null => {
      if (routeThreadKeyRef.current !== threadKey) return null;
      /* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs
         A tab can settle the open thread while the list hides its card: start in its project, not at home. */
      const parsedRef = parseScopedThreadKey(threadKey);
      const shell =
        threadByKeyRef.current.get(threadKey) ?? (parsedRef ? readThreadShell(parsedRef) : null);
      /* fork:end fork-collapsed-thread-tabs */
      const orderedKeys = orderedThreadKeysRef.current;
      const settledKeys = settledThreadKeysRef.current;
      const snoozedKeys = snoozedThreadKeysRef.current;
      // An open delegated task or bot work has no row; the row standing in for it anchors the order.
      const currentIndex = orderedKeys.indexOf(routeRowThreadKeyRef.current ?? threadKey);
      const nextCardRefs =
        currentIndex === -1
          ? []
          : [
              ...orderedKeys.slice(currentIndex + 1),
              ...(wrap ? orderedKeys.slice(0, currentIndex) : []),
            ].flatMap((key) => {
              const thread = threadByKeyRef.current.get(key);
              return thread &&
                !settledKeys.has(key) &&
                !snoozedKeys.has(key) &&
                !coParkingKeys?.has(key)
                ? [scopeThreadRef(thread.environmentId, thread.id)]
                : [];
            });
      return () => {
        // Another client can delete, settle or snooze a candidate while the park is pending.
        const now = new Date().toISOString();
        const nextRef = nextCardRefs.find((ref) => {
          /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows
             A draft card has no server shell to recheck; a discarded one has left the index. */
          if (draftIdByThreadKeyRef.current.has(scopedThreadKey(ref))) return true;
          /* fork:end sidebar-v2-draft-rows */
          const thread = readThreadShell(ref);
          return (
            thread !== null &&
            thread.settledOverride !== "settled" &&
            !effectiveSnoozed(thread, { now })
          );
        });
        if (nextRef) navigateToThread(nextRef);
        else if (shell)
          void handleNewThreadRef.current(
            readNewThreadProjectRef(scopeProjectRef(shell.environmentId, shell.projectId)),
          );
        else void router.navigate({ to: "/" });
      };
    },
    [navigateToThread, router],
  );

  /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
  // Discard must not reuse planForwardNavigation: that helper's last-card
  // fallback spawns a fresh draft (correct for settle, wrong here). Neighbor
  // pick lives in pickDiscardNeighborKey; navigation reuses navigateToThread
  // with replace. Await then clear — sync clear while still on /draft/$id
  // races the missing-session redirect into a fresh draft.
  const discardDraftThread = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const threadKey = scopedThreadKey(threadRef);
        const draftId = draftIdByThreadKeyRef.current.get(threadKey);
        if (!draftId) return;

        if (routeThreadKeyRef.current === threadKey) {
          const targetKey = pickDiscardNeighborKey({
            orderedKeys: orderedThreadKeysRef.current,
            currentKey: threadKey,
          });
          const nextThread = targetKey ? threadByKeyRef.current.get(targetKey) : null;
          if (nextThread) {
            await navigateToThread(scopeThreadRef(nextThread.environmentId, nextThread.id), {
              replace: true,
            });
          } else {
            await router.navigate({ to: "/", replace: true });
          }
        }

        releaseComposerDraftUploads(draftId);

        useComposerDraftStore.getState().clearDraftThread(draftId);
      })();
    },
    [navigateToThread, router],
  );
  /* fork:end sidebar-v2-draft-rows */

  const attemptSettle = useCallback(
    (
      threadRef: ScopedThreadRef,
      opts: {
        coSettlingKeys?: ReadonlySet<string>;
        /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
        stayOnThread?: boolean;
        /* fork:end fork-sprints */
      } = {},
    ) => {
      void (async () => {
        const threadKey = scopedThreadKey(threadRef);
        /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
        if (draftIdByThreadKeyRef.current.has(threadKey)) return;
        /* fork:end sidebar-v2-draft-rows */
        if (settlingThreadKeysRef.current.has(threadKey)) return;
        settlingThreadKeysRef.current.add(threadKey);
        try {
          const navigateAfterSettle =
            /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
            opts.stayOnThread === true
              ? null
              : /* fork:end fork-sprints */
                planForwardNavigation(threadKey, opts.coSettlingKeys);
          if (navigateAfterSettle) departRouteThread(threadKey);
          const result = await settleThread(threadRef);
          if (result._tag === "Failure") {
            stayOnRouteThread(threadKey);
            // Never navigate away from a thread that did not settle.
            if (!isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Failed to settle thread`,
                  description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
                }),
              );
            }
            return;
          }
          // Only move forward if the user is still on the settled thread —
          // a navigation made during the await wins over ours.
          if (
            shouldNavigateAfterThreadPark({
              threadKey,
              currentThreadKey: routeThreadKeyRef.current,
              action: "settle",
              now: new Date().toISOString(),
              thread: readThreadShell(threadRef),
            })
          ) {
            navigateAfterSettle?.();
          } else {
            stayOnRouteThread(threadKey);
          }
        } finally {
          settlingThreadKeysRef.current.delete(threadKey);
        }
      })();
    },
    [departRouteThread, stayOnRouteThread, gt, messages, planForwardNavigation, settleThread],
  );
  // The thread.settle shortcut parks the open thread through this same path.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's settle handler in the module-level settleAndAdvance registry
  useEffect(() => registerSettleAndAdvance(attemptSettle), [attemptSettle]);
  // Send-and-next stops at the end of the list (new thread) instead of wrapping to the top.
  const planNextThreadStable = useStableCallback((threadRef: ScopedThreadRef) => {
    const threadKey = scopedThreadKey(threadRef);
    /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
       Projects have no row in this list, so no next thread: send and stay. */
    if (!orderedThreadKeysRef.current.includes(routeRowThreadKeyRef.current ?? threadKey)) {
      return () => {};
    }
    /* fork:end fork-sprints */
    return planForwardNavigation(threadKey, undefined, false) ?? (() => {});
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's list order in the module-level advanceToNextThread registry
  useEffect(() => registerAdvanceToNextThread(planNextThreadStable), [planNextThreadStable]);
  // Post-settle navigation must skip threads settling in this same batch —
  // they are all leaving the card block together. Rows that are already
  // explicitly settled are skipped: nothing to do on a valid mixed selection.
  // Pinned rows ARE included: the decider clears the pin as part of settling,
  // so they park like the rest.
  const settleThreads = useCallback(
    (threadKeys: readonly string[]) => {
      const coSettlingKeys = new Set(threadKeys);
      for (const threadKey of threadKeys) {
        const thread = threadByKeyRef.current.get(threadKey);
        if (!thread || thread.settledOverride === "settled") continue;
        attemptSettle(scopeThreadRef(thread.environmentId, thread.id), { coSettlingKeys });
      }
    },
    [attemptSettle],
  );
  const attemptUnsettle = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const result = await unsettleThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to un-settle thread`,
              description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
            }),
          );
        }
      })();
    },
    [gt, messages, unsettleThread],
  );
  const attemptUnsnooze = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const result = await unsnoozeThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to wake thread`,
              description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
            }),
          );
        }
      })();
    },
    [gt, messages, unsnoozeThread],
  );
  const threadListRef = useRef<HTMLUListElement | null>(null);
  const pointerOutsideThreadList = (point: { x: number; y: number }) => {
    const bounds = threadListRef.current?.getBoundingClientRect();
    return bounds !== undefined && (point.x < bounds.left || point.x > bounds.right);
  };
  const sweepSensorRef = useRef<SidebarPointerSensor | null>(null);
  const sectionByThreadKey = useMemo(() => {
    const map = new Map<string, SidebarSection>();
    const add = (list: readonly EnvironmentThreadShell[], section: SidebarSection) => {
      for (const thread of list) {
        map.set(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)), section);
      }
    };
    add(pinnedThreads, "pinned");
    add(activeThreads, "active");
    add(workingThreads, "working");
    add(snoozedThreads, "snoozed");
    add(settledThreads, "settled");
    return map;
  }, [activeThreads, pinnedThreads, settledThreads, snoozedThreads, workingThreads]);
  const sectionOfThreadKey = useStableCallback((key: string) => sectionByThreadKey.get(key));
  // Drag a row action to apply it to the armed rows in the same section.
  // Staying in one section keeps an overshoot from changing neighboring
  // sections, whose boundaries may be hidden outside a row drag. The sweep
  // runs on upstream's pointer sensor against the fork's painted order
  // (orderedThreadKeys), so unmounting the list cancels it.
  const [actionSweep, setActionSweep] = useState<{
    action: SidebarSweepAction;
    keys: ReadonlySet<string>;
  } | null>(null);
  const startActionSweep = useCallback(
    (threadRef: ScopedThreadRef, action: SidebarSweepAction, event: PointerEvent) => {
      const originKey = scopedThreadKey(threadRef);
      const originSection = sectionOfThreadKey(originKey);
      const canApply = (key: string) => {
        /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
        // Draft cards are not on the server yet; a sweep passes over them.
        if (draftIdByThreadKeyRef.current.has(key)) return false;
        /* fork:end sidebar-v2-draft-rows */
        const thread = threadByKeyRef.current.get(key);
        return (
          thread !== undefined &&
          sectionOfThreadKey(key) === originSection &&
          serverConfigs.has(thread.environmentId)
        );
      };
      let targetKey: string | null = null;
      let sweptKeys: string[] = [];
      const sweepTo = (key: string | null) => {
        if (key === null || key === targetKey) return;
        targetKey = key;
        sweptKeys = resolveSidebarSweepKeys(orderedThreadKeysRef.current, originKey, key, canApply);
        setActionSweep({ action, keys: new Set(sweptKeys) });
      };
      sweepSensorRef.current = new SidebarPointerSensor({
        active: originKey,
        event,
        options: {
          distance: SIDEBAR_DRAG_DISTANCE,
          onAttach: () => {},
          onFinish: () => {
            sweepSensorRef.current = null;
            setActionSweep(null);
          },
          // Leaving the list backs out of the press: show no sweep, and a release there applies nothing.
          onMove: (point) => {
            if (!pointerOutsideThreadList(point)) return false;
            targetKey = null;
            sweptKeys = [];
            setActionSweep(null);
            return true;
          },
          onDrop: pointerOutsideThreadList,
        },
        onPending: () => {},
        onStart: () => sweepTo(originKey),
        onMove: ({ y }) =>
          sweepTo(threadListRef.current && sidebarThreadKeyAtY(threadListRef.current, y)),
        // Also runs after a press that never moved. Nothing is swept then,
        // and the button's own click applies its action. Rows that changed
        // section mid-gesture, say pinned from another device, are skipped.
        onEnd: () => {
          const keys = sweptKeys.filter(canApply);
          if (action === "settle") {
            settleThreads(keys);
            return;
          }
          for (const key of keys) {
            const ref = parseScopedThreadKey(key);
            if (ref === null) continue;
            if (action === "unsettle") attemptUnsettle(ref);
            else attemptUnsnooze(ref);
          }
        },
        onCancel: () => {},
        onAbort: () => {},
      });
    },
    [attemptUnsettle, attemptUnsnooze, sectionOfThreadKey, serverConfigs, settleThreads],
  );
  // Unmounting the sidebar mid-sweep cancels it, the way upstream's
  // SidebarDragLifecycle does for the row drag the fork does not render.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancels an in-flight action sweep when the sidebar unmounts
  useEffect(() => () => sweepSensorRef.current?.cancel(), []);
  // Drag-to-reorder for the pinned block. A drop computes ONE fractional key
  // for the moved thread and sends it to that thread's own server (see
  // planPinnedReorder for the keyless-neighbor materialization case, which
  // instead rewrites every key in the section). The optimistic order keeps
  // the card where it was dropped until EVERY key the drop wrote is
  // reflected in canonical state — a section rewrite is several sequential
  // writes, and releasing on the first landed key would expose the
  // half-written canonical order, reshuffling the block once per write.
  // A failed write clears the override (the card snaps back) with a toast.
  // A key we did NOT write landing (a concurrent client's reorder that must
  // win) and ANY membership change (new pin, unpin, snooze/wake) also
  // release it: the override can't say where members it never saw belong,
  // and holding it would launder a stale order into later drags.
  const pinnedDndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  const [optimisticPinnedOrder, setOptimisticPinnedOrder] = useState<{
    readonly order: readonly string[];
    /** pinOrderKey per thread as of the drop — the baseline that tells a
        concurrent client's write apart from one of our own landing. */
    readonly keysAtDrop: ReadonlyMap<string, string | null>;
    /** The keys this drop writes (one per planned assignment). The
        override holds until all of them appear in canonical state. */
    readonly assignedKeys: ReadonlyMap<string, string>;
  } | null>(null);
  const orderedPinnedThreads = useMemo(() => {
    if (optimisticPinnedOrder === null) return pinnedThreads;
    return orderItemsByPreferredIds({
      items: pinnedThreads,
      preferredIds: optimisticPinnedOrder.order,
      getId: (thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
    });
  }, [optimisticPinnedOrder, pinnedThreads]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the optimistic pinned order once canonical server state confirms or overrides the drop
  useEffect(() => {
    if (optimisticPinnedOrder === null) return;
    const canonical = pinnedThreads.filter((thread) =>
      reorderablePinnedKeys.has(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
    );
    const canonicalKeys = canonical.map((thread) =>
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
    );
    // The override represents one drop against one snapshot of the world.
    // Release it when the world moves on: membership changed (pin/unpin/
    // snooze/wake — the override can't say where members it never saw
    // belong), a key changed to something we did NOT write (a concurrent
    // client's reorder that must win), every key we wrote has landed, or
    // canonical already matches. Releasing on the FIRST landed key instead
    // of the last exposes the half-written order mid-materialization and
    // the block visibly reshuffles once per write.
    const membershipChanged =
      canonicalKeys.length !== optimisticPinnedOrder.order.length ||
      canonicalKeys.some((key) => !optimisticPinnedOrder.order.includes(key));
    const foreignKeyLanded = canonical.some((thread, index) => {
      const threadKey = canonicalKeys[index]!;
      const currentKey = thread.pinOrderKey ?? null;
      if (currentKey === optimisticPinnedOrder.keysAtDrop.get(threadKey)) return false;
      return currentKey !== optimisticPinnedOrder.assignedKeys.get(threadKey);
    });
    const currentKeyByThreadKey = new Map(
      canonical.map((thread, index) => [canonicalKeys[index]!, thread.pinOrderKey ?? null]),
    );
    const allAssignmentsLanded = [...optimisticPinnedOrder.assignedKeys].every(
      ([threadKey, orderKey]) => currentKeyByThreadKey.get(threadKey) === orderKey,
    );
    const orderConfirmed =
      !membershipChanged &&
      canonicalKeys.every((key, index) => key === optimisticPinnedOrder.order[index]);
    if (membershipChanged || foreignKeyLanded || allAssignmentsLanded || orderConfirmed) {
      setOptimisticPinnedOrder(null);
    }
  }, [optimisticPinnedOrder, pinnedThreads, reorderablePinnedKeys]);
  const attemptPin = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
        // Drafts are not on the server yet — same belt-and-braces check the
        // settle/snooze attempts carry.
        if (draftIdByThreadKeyRef.current.has(scopedThreadKey(threadRef))) return;
        /* fork:end sidebar-v2-draft-rows */
        const result = await pinThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to pin thread`,
              description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
            }),
          );
        }
      })();
    },
    [gt, messages, pinThread],
  );
  const attemptUnpin = useCallback(
    (
      threadRef: ScopedThreadRef,
      confirmation?: ReturnType<typeof requestThreadsUnpinConfirmation>,
    ) => {
      void (async () => {
        /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
        if (draftIdByThreadKeyRef.current.has(scopedThreadKey(threadRef))) return;
        /* fork:end sidebar-v2-draft-rows */
        const result = await confirmAndUnpinThread(threadRef, confirmation);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to unpin thread`,
              description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
            }),
          );
        }
      })();
    },
    [gt, messages, confirmAndUnpinThread],
  );

  const handlePinnedDragEnd = useCallback(
    (event: DragEndEvent) => {
      const activeKey = String(event.active.id);
      const overKey = event.over === null ? null : String(event.over.id);
      if (overKey === null || activeKey === overKey) return;
      const reorderable = orderedPinnedThreads.filter((thread) =>
        reorderablePinnedKeys.has(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
      );
      const keys = reorderable.map((thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      );
      const fromIndex = keys.indexOf(activeKey);
      const toIndex = keys.indexOf(overKey);
      if (fromIndex === -1 || toIndex === -1) return;
      const newOrder = arrayMove([...keys], fromIndex, toIndex);
      const threadByKey = new Map(reorderable.map((thread, index) => [keys[index]!, thread]));
      const keysAtDrop = new Map(
        reorderable.map((thread, index) => [keys[index]!, thread.pinOrderKey ?? null]),
      );
      const assignments = planPinnedReorder({
        orderedIds: newOrder,
        keysById: keysAtDrop,
        movedId: activeKey,
      });
      if (assignments.length === 0) return;
      // A drop rewrites the dragged row and every row it renumbers, so all of
      // them must be writable before any of them changes.
      if (
        !checkThreadOperations(
          [activeKey, ...assignments.map(({ id }) => id)].flatMap((key) => {
            const thread = threadByKey.get(key);
            return thread ? [thread] : [];
          }),
          undefined,
          messages,
        )
      )
        return;
      setOptimisticPinnedOrder({
        order: newOrder,
        keysAtDrop,
        assignedKeys: new Map(
          assignments.map((assignment) => [assignment.id, assignment.orderKey]),
        ),
      });
      void (async () => {
        // Sequential, stop on first failure. There is deliberately no
        // rollback: every key write is a complete, valid placement on its
        // own, so a partial materialization leaves a sensible order (and
        // the next drag repairs the rest) — unwinding writes across
        // servers would trade that for real inconsistency windows.
        for (const assignment of assignments) {
          const thread = threadByKey.get(assignment.id);
          if (thread === undefined) continue;
          const result = await reorderPinnedThread(
            scopeThreadRef(thread.environmentId, thread.id),
            assignment.orderKey,
          );
          if (result._tag === "Failure") {
            // Any failure — interrupted included — releases the override:
            // a key that never lands would otherwise hold it until some
            // unrelated world change came along.
            setOptimisticPinnedOrder(null);
            if (isAtomCommandInterrupted(result)) return;
            const error = squashAtomCommandFailure(result);
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: gt`Failed to reorder pinned threads`,
                description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
              }),
            );
            return;
          }
        }
      })();
    },
    [gt, messages, orderedPinnedThreads, reorderPinnedThread, reorderablePinnedKeys],
  );
  // One snooze per thread at a time — same double-dispatch guard as settle.
  const snoozingThreadKeysRef = useRef(new Set<string>());
  const performSnooze = useCallback(
    async (
      threadRef: ScopedThreadRef,
      preset: Pick<SnoozePreset, "snoozedUntil">,
      opts: {
        coSnoozingKeys?: ReadonlySet<string>;
        /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
        stayOnThread?: boolean;
        /* fork:end fork-sprints */
      } = {},
    ) => {
      const threadKey = scopedThreadKey(threadRef);
      /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
      if (draftIdByThreadKeyRef.current.has(threadKey)) {
        return { status: "skipped" } as const;
      }
      /* fork:end sidebar-v2-draft-rows */
      if (snoozingThreadKeysRef.current.has(threadKey)) {
        return { status: "skipped" } as const;
      }
      snoozingThreadKeysRef.current.add(threadKey);
      try {
        // Snoozing the open thread moves you forward, same as settle —
        // both park the thread you're done with for now.
        const navigateAfterSnooze =
          /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
          opts.stayOnThread === true
            ? null
            : /* fork:end fork-sprints */
              planForwardNavigation(threadKey, opts.coSnoozingKeys);
        if (navigateAfterSnooze) departRouteThread(threadKey);
        const result = await snoozeThread(threadRef, preset.snoozedUntil);
        if (result._tag === "Failure") {
          stayOnRouteThread(threadKey);
          // Never navigate away from a thread that did not snooze.
          return isAtomCommandInterrupted(result)
            ? ({ status: "interrupted" } as const)
            : ({ status: "failure", error: squashAtomCommandFailure(result) } as const);
        }
        // Only move forward if the user is still on the snoozed thread —
        // a navigation made during the await wins over ours.
        if (
          shouldNavigateAfterThreadPark({
            threadKey,
            currentThreadKey: routeThreadKeyRef.current,
            action: "snooze",
            now: new Date().toISOString(),
            thread: readThreadShell(threadRef),
          })
        ) {
          navigateAfterSnooze?.();
        } else {
          stayOnRouteThread(threadKey);
        }
        return { status: "success" } as const;
      } finally {
        snoozingThreadKeysRef.current.delete(threadKey);
      }
    },
    [departRouteThread, stayOnRouteThread, planForwardNavigation, snoozeThread],
  );
  const attemptSnooze = useCallback(
    (
      threadRef: ScopedThreadRef,
      preset: Pick<SnoozePreset, "snoozedUntil">,
      opts: {
        coSnoozingKeys?: ReadonlySet<string>;
        /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
        stayOnThread?: boolean;
        /* fork:end fork-sprints */
      } = {},
    ) => {
      void (async () => {
        const outcome = await performSnooze(threadRef, preset, opts);
        if (outcome.status === "failure") {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: gt`Failed to snooze thread`,
              description: thrownErrorMessage(outcome.error, messages) ?? gt`An error occurred.`,
            }),
          );
          return;
        }
      })();
    },
    [gt, messages, performSnooze],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this sidebar's snooze handler in the module-level snoozeAndAdvance registry
  useEffect(() => registerSnoozeAndAdvance(attemptSnooze), [attemptSnooze]);

  const removeFromSelection = useThreadSelectionStore((s) => s.removeFromSelection);
  const handleMultiSelectContextMenu = useCallback(
    async (position: { x: number; y: number }, source?: ContextMenuSource) => {
      const api = readLocalApi();
      if (!api) return;
      // One exact actionable set: keys whose rows are actually rendered
      // right now. Selections can outlive their rows (settled-tail paging,
      // thread deletion elsewhere) and the menu labels must count only what
      // the actions will touch.
      // Upstream's post-delete deselect needs the raw selection (including
      // rows that are no longer rendered), so snapshot it once and derive the
      // actionable set from it.
      const selectionSnapshot = useThreadSelectionStore.getState().selectedThreadKeys;
      const selectedThreadKeys = [...selectionSnapshot];
      const threadKeys = sidebarServerActionThreadKeys({
        selectedThreadKeys: selectionSnapshot,
        hasRenderedRow: (threadKey) => threadByKeyRef.current.has(threadKey),
        isDraft: (threadKey) => draftIdByThreadKeyRef.current.has(threadKey),
      });
      if (threadKeys.length === 0) return;
      const count = threadKeys.length;
      // Snooze (N) is offered when every selected thread can actually take
      // it — a mixed selection with blocked-on-you work would half-apply.
      const selectionNow = new Date();
      const selectedThreads = threadKeys.flatMap((threadKey) => {
        const thread = threadByKeyRef.current.get(threadKey);
        return thread ? [thread] : [];
      });
      const settlingThreads = selectedThreads.filter(
        (thread) => thread.settledOverride !== "settled",
      );
      const canSnoozeSelection = selectedThreads.every(
        (thread) =>
          serverConfigs.has(thread.environmentId) &&
          canSnooze(thread, { now: selectionNow.toISOString() }),
      );
      const titleRegenerationThreads = selectedThreads.filter((thread) =>
        serverConfigs.has(thread.environmentId),
      );
      const regeneratableTitleThreads = titleRegenerationThreads.filter(
        (thread) => thread.titleRegeneration == null,
      );
      const titleRegenerationMenuItem = buildBulkTitleRegenerationContextMenuItem(
        {
          supportedCount: titleRegenerationThreads.length,
          actionableCount: regeneratableTitleThreads.length,
        },
        messages,
      );
      // Unpin (k) counts only the pinned rows in pin-capable environments —
      // on a mixed selection the unpinned rows are untouched, and the item
      // is omitted entirely when nothing selected is pinned.
      const pinnedSelectedThreads = selectedThreads.filter(
        (thread) => serverConfigs.has(thread.environmentId) && thread.pinnedAt != null,
      );
      const unpinMenuItem = buildBulkUnpinContextMenuItem(
        {
          pinnedCount: pinnedSelectedThreads.length,
        },
        messages,
      );
      // Same rule as the single-thread menu: only a settled, completed run can be marked unread.
      const markUnreadThreads = selectedThreads.filter(
        (thread) =>
          canMarkLatestRunUnread(thread.latestRun, thread.source) &&
          threadRuntimeCanArchive(thread.runtime),
      );
      // Presets sync across environments, so the first selected thread's stand for all.
      const menuOpenedAt = new Date();
      const snoozePresets = resolveSnoozePresets(
        menuOpenedAt,
        timestampFormat,
        selectedThreads[0]!.environmentId,
        messages,
      );
      const clicked = await settlePromise(() =>
        api.contextMenu.show(
          [
            ...(unpinMenuItem
              ? [{ ...unpinMenuItem, disabled: !canOperateThreads(pinnedSelectedThreads) }]
              : []),
            {
              id: "settle",
              label: gt`Settle (${{ count: settlingThreads.length }})`,
              disabled: settlingThreads.length === 0 || !canOperateThreads(settlingThreads, true),
            },
            ...(canSnoozeSelection
              ? [
                  {
                    id: "snooze",
                    label: gt`Snooze (${{ count }})`,
                    disabled: !canOperateThreads(selectedThreads, true),
                    children: [
                      ...snoozePresets.map((preset) => ({
                        id: `snooze:${preset.id}`,
                        label: preset.label,
                        detail: preset.whenLabel,
                        disabled: !canOperateThreads(selectedThreads, true),
                      })),
                      {
                        id: "snooze:custom",
                        label: gt`Custom…`,
                        separatorBefore: snoozePresets.length > 0,
                        disabled: !canOperateThreads(selectedThreads, true),
                      },
                    ],
                  },
                ]
              : []),
            ...(titleRegenerationMenuItem
              ? [
                  {
                    ...titleRegenerationMenuItem,
                    disabled:
                      titleRegenerationMenuItem.disabled ||
                      !canOperateThreads(regeneratableTitleThreads),
                  },
                ]
              : []),
            ...(markUnreadThreads.length > 0
              ? [
                  {
                    id: "mark-unread" as const,
                    label: gt`Mark unread (${{ count: markUnreadThreads.length }})`,
                  },
                ]
              : []),
            {
              id: "delete",
              label: gt`Delete (${{ count }})`,
              destructive: true,
              disabled: !canOperateThreads(selectedThreads),
            },
          ],
          position,
          source,
        ),
      );
      if (clicked._tag === "Failure" || clicked.value === null) return;
      const actionTargets =
        clicked.value === "unpin"
          ? pinnedSelectedThreads
          : clicked.value === "regenerate-title"
            ? regeneratableTitleThreads
            : clicked.value === "settle"
              ? settlingThreads.flatMap((thread) => {
                  const current = threadByKeyRef.current.get(
                    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
                  );
                  return current && current.settledOverride !== "settled" ? [current] : [];
                })
              : selectedThreads;
      if (clicked.value === "settle" && actionTargets.length === 0) return;
      if (
        clicked.value !== "mark-unread" &&
        !checkThreadOperations(actionTargets, isThreadTriageAction(clicked.value), messages)
      )
        return;
      if (clicked.value?.startsWith("snooze:")) {
        const preset =
          clicked.value === "snooze:custom"
            ? await requestCustomSnooze()
            : pickSnoozePreset(
                snoozePresets,
                clicked.value.slice("snooze:".length),
                timestampFormat,
                selectedThreads[0]!.environmentId,
                messages,
              );
        if (preset) {
          // Post-snooze navigation must skip threads snoozing in this same
          // batch — they are all leaving the card block together.
          const coSnoozingKeys = new Set(threadKeys);
          clearSelection();
          const outcomes = await Promise.all(
            selectedThreads.map(async (thread) => {
              const threadRef = scopeThreadRef(thread.environmentId, thread.id);
              const outcome = await performSnooze(threadRef, preset, { coSnoozingKeys });
              return { outcome, threadRef };
            }),
          );
          const snoozedThreadRefs = outcomes.flatMap(({ outcome, threadRef }) =>
            outcome.status === "success" ? [threadRef] : [],
          );
          const failures = outcomes.flatMap(({ outcome }) =>
            outcome.status === "failure" ? [outcome.error] : [],
          );

          if (failures.length > 0) {
            const firstError = failures[0];
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title:
                  snoozedThreadRefs.length > 0
                    ? gt`${plural(
                        { count: failures.length },
                        {
                          one: part`Failed to snooze ${{ count: failures.length }} thread`,
                          other: part`Failed to snooze ${{ count: failures.length }} threads`,
                        },
                      )}`
                    : gt`Failed to snooze threads`,
                description: thrownErrorMessage(firstError, messages) ?? gt`An error occurred.`,
              }),
            );
          }
        }
        return;
      }
      if (clicked.value === "unpin") {
        const confirmation =
          pinnedSelectedThreads.length > 1
            ? requestThreadsUnpinConfirmation(pinnedSelectedThreads.length)
            : undefined;
        // Each unpin reports its own failure, like the single-row action.
        for (const thread of pinnedSelectedThreads) {
          attemptUnpin(scopeThreadRef(thread.environmentId, thread.id), confirmation);
        }
        clearSelection();
        return;
      }
      if (clicked.value === "regenerate-title") {
        clearSelection();
        const toast = titleRegenerationToast(
          await Promise.all(
            regeneratableTitleThreads.map((thread) =>
              regenerateThreadTitle({
                environmentId: thread.environmentId,
                input: { threadId: thread.id },
              }),
            ),
          ),
          messages,
        );
        if (toast) toastManager.add(toast);
        return;
      }
      if (clicked.value === "settle") {
        settleThreads(
          actionTargets.map((thread) =>
            scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
          ),
        );
        clearSelection();
        return;
      }
      if (clicked.value === "mark-unread") {
        for (const thread of markUnreadThreads) {
          markThreadUnread(scopeThreadRef(thread.environmentId, thread.id));
        }
        clearSelection();
        return;
      }
      if (clicked.value !== "delete") return;
      if (confirmThreadDelete) {
        const confirmed = await settlePromise(() =>
          api.dialogs.confirm(
            [
              gt`${plural(
                { count },
                {
                  one: part`Delete ${{ count }} thread?`,
                  other: part`Delete ${{ count }} threads?`,
                },
              )}`,
              gt`This permanently clears conversation history for these threads.`,
            ].join("\n"),
            { variant: "destructive" },
          ),
        );
        if (confirmed._tag === "Failure" || !confirmed.value) return;
      }
      if (
        !checkThreadOperations(
          threadKeys.flatMap((threadKey) => {
            const thread = threadByKeyRef.current.get(threadKey);
            return thread ? [thread] : [];
          }),
          undefined,
          messages,
        )
      )
        return;
      const { deletedThreadKeys, firstFailure } = await deleteSelectedThreadEntries({
        entries: threadKeys.map((threadKey) => ({ threadKey })),
        delete: async ({ threadKey }, deletedThreadKeys) => {
          const thread = threadByKeyRef.current.get(threadKey);
          if (!thread) return null;
          return deleteThread(scopeThreadRef(thread.environmentId, thread.id), {
            deletedThreadKeys,
          });
        },
      });
      if (firstFailure !== null) {
        const firstError = squashAtomCommandFailure(firstFailure);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: gt`Failed to delete threads`,
            description: thrownErrorMessage(firstError, messages) ?? gt`An error occurred.`,
          }),
        );
      }
      removeFromSelection(
        getThreadKeysToDeselectAfterDelete(selectedThreadKeys, deletedThreadKeys, (threadKey) => {
          const threadRef = parseScopedThreadKey(threadKey);
          return threadRef !== null && readThreadShell(threadRef) !== null;
        }),
      );
    },
    [
      gt,
      messages,
      attemptUnpin,
      clearSelection,
      confirmThreadDelete,
      deleteThread,
      markThreadUnread,
      performSnooze,
      regenerateThreadTitle,
      removeFromSelection,
      requestThreadsUnpinConfirmation,
      serverConfigs,
      settleThreads,
      timestampFormat,
    ],
  );

  const handleThreadContextMenu = useStableCallback(
    (
      threadRef: ScopedThreadRef,
      position: { x: number; y: number },
      source?: ContextMenuSource,
      /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
      child?: ProjectChildMenu,
      /* fork:end fork-sprint-thread-list */
    ) => {
      void (async () => {
        const api = readLocalApi();
        if (!api) return;
        const threadKey = scopedThreadKey(threadRef);
        /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows
           Upstream's draft rows get this menu (#10637) from its own
           SidebarDraftRow; the fork's draft cards reach it here, and discard
           goes through the fork's own discardDraftThread. */
        const draftId = draftIdByThreadKeyRef.current.get(threadKey);
        if (draftId !== undefined) {
          const session = useComposerDraftStore.getState().getDraftSession(draftId);
          if (!session || session.promotedTo) return;
          const projectGroup = projectGroupsRef.current.find((group) =>
            group.memberProjectRefs.some(
              (ref) =>
                ref.environmentId === session.environmentId && ref.projectId === session.projectId,
            ),
          );
          const workspacePath =
            session.worktreePath ??
            projectByKey.get(`${session.environmentId}:${session.projectId}`)?.workspaceRoot;
          const clicked = await settlePromise(() =>
            api.contextMenu.show(
              buildDraftActionMenuItems(
                {
                  hasPath: Boolean(workspacePath),
                  hasBranch: Boolean(session.branch),
                  hasProject: projectGroup != null,
                },
                messages,
              ),
              position,
              source,
            ),
          );
          if (clicked._tag === "Failure") return;
          switch (clicked.value) {
            case "project-settings":
              if (projectGroup)
                openProjectSettings(projectGroup, {
                  environmentId: session.environmentId,
                  projectId: session.projectId,
                });
              return;
            case "copy-path":
              if (workspacePath) copyPathToClipboard(workspacePath, { path: workspacePath });
              return;
            case "copy-branch":
              if (session.branch) copyBranchToClipboard(session.branch, { branch: session.branch });
              return;
            case "discard": {
              // The menu can stay open while the draft sends; discarding a
              // promoting draft would strand the send.
              const current = useComposerDraftStore.getState().getDraftSession(draftId);
              if (current && !current.promotedTo) discardDraftThread(threadRef);
              return;
            }
            default:
              return;
          }
        }
        /* fork:end sidebar-v2-draft-rows */
        const selectionState = useThreadSelectionStore.getState();
        if (selectionState.hasSelection() && selectionState.selectedThreadKeys.has(threadKey)) {
          await handleMultiSelectContextMenu(position, source);
          return;
        }
        /* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs
           The collapsed tabs open this for threads a collapsed section or the project scope hides. */
        const thread = threadByKeyRef.current.get(threadKey) ?? readThreadShell(threadRef);
        /* fork:end fork-collapsed-thread-tabs */
        if (!thread) return;
        const threadWorkspacePath =
          thread.worktreePath ??
          projectByKey.get(`${thread.environmentId}:${thread.projectId}`)?.workspaceRoot ??
          null;
        const configLoaded = serverConfigs.has(thread.environmentId);
        const isRegeneratingTitle = thread.titleRegeneration != null;
        /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
        const { isSettled, isSnoozed, isPinned, settlement, snooze } = child ?? {
          isSettled: settledThreadKeysRef.current.has(threadKey),
          isSnoozed: snoozedThreadKeysRef.current.has(threadKey),
          isPinned: thread.pinnedAt != null,
          settlement: configLoaded,
          snooze: configLoaded,
        };
        const stayOnThread = child !== undefined;
        /* fork:end fork-sprint-thread-list */
        const snoozePresets = resolveSnoozePresets(
          new Date(),
          timestampFormat,
          thread.environmentId,
          messages,
        );
        const wasPoppedOut = isThreadPoppedOut(threadRef);
        const threadProjectGroup =
          projectGroupsRef.current.find((project) =>
            project.memberProjectRefs.some(
              (projectRef) =>
                projectRef.environmentId === thread.environmentId &&
                projectRef.projectId === thread.projectId,
            ),
          ) ?? null;
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            [
              ...buildThreadActionMenuItems(
                {
                  canOperate: readEnvironmentScope(
                    threadRef.environmentId,
                    AuthOrchestrationOperateScope,
                  ),
                  canTriage: threadTriagePermitted(threadRef.environmentId),
                  branch: thread.branch ?? null,
                  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
                 The scope is a set here; the menu item reads "already scoped"
                 as the set holding exactly this project. */
                  // An archived project is not a filter choice.
                  projectFilter:
                    /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
                    modePolicy.projectControls &&
                    /* fork:end fork-chat-mode */
                    threadProjectGroup &&
                    !threadProjectGroup.archived
                      ? {
                          label: threadProjectGroup.displayName,
                          isActive:
                            projectScopeKeys.size === 1 &&
                            projectScopeKeys.has(threadProjectGroup.projectKey),
                        }
                      : null,
                  /* fork:end fork-sidebar-chrome */
                  isPinned,
                  isSettled,
                  autoSettleEnabled: thread.autoSettleDisabledAt == null,
                  isSnoozed,
                  canSnoozeNow: canSnooze(thread, { now: new Date().toISOString() }),
                  isRegeneratingTitle,
                  isRunning: !threadRuntimeCanArchive(thread.runtime),
                  hasCompletedRun: canMarkLatestRunUnread(thread.latestRun, thread.source),
                  canShareWithGuest: appAtomRegistry.get(
                    canShareWithGuestAtom(threadRef.environmentId),
                  ),
                  canMoveWorkspace: canMoveThreadWorkspace(thread),
                  canPopout: threadPopoutsSupported && (threadPopoutWindowsEnabled || wasPoppedOut),
                  isPoppedOut: wasPoppedOut,
                  canContinueElsewhere:
                    threadCanStartHandoff(thread.handoff) &&
                    readCanMoveThreads(threadRef.environmentId),
                  canTurnIntoProject: canTurnThreadIntoProject(threadRef),
                  supports: {
                    /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
                    settlement,
                    /* fork:end fork-sprint-thread-list */
                    autoSettleOptOut: readEnvironmentSupportsAutoSettleOptOut(
                      threadRef.environmentId,
                    ),
                    /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
                    snooze,
                    pinning: !!child || configLoaded,
                    /* fork:end fork-sprint-thread-list */
                    titleRegeneration: configLoaded,
                  },
                  snoozePresets,
                  /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
                },
                messages,
              ).map((item) =>
                child && (item.id === "pin" || item.id === "unpin")
                  ? {
                      ...item,
                      disabled: false,
                      label: isPinned ? "Unpin from project" : "Pin in project",
                    }
                  : item,
              ),
              /* fork:end fork-sprint-thread-list */
              /* fork:begin fork-linked-work — see .fork/customizations.yaml#fork-linked-work */
              ...membership.items(
                thread,
                readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope),
              ),
              /* fork:end fork-linked-work */
              /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
              chatThreadMenuItem(
                thread,
                readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope),
              ),
              /* fork:end fork-chat-mode */
            ],
            position,
            source,
            { minWidth: 176 },
          ),
        );
        if (clicked._tag === "Failure" || clicked.value === null) return;
        /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
        // Local pins do not require the server's operate grant.
        if (child && (clicked.value === "pin" || clicked.value === "unpin")) {
          child.setPinned(clicked.value === "pin");
          return;
        }
        /* fork:end fork-sprint-thread-list */
        /* fork:begin fork-linked-work — see .fork/customizations.yaml#fork-linked-work */
        if (membership.pick(clicked.value, thread)) return;
        /* fork:end fork-linked-work */
        /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
        if (isChatModeMoveMenuId(clicked.value)) {
          if (checkThreadOperations([thread], undefined, messages)) {
            moveThreadToMode(thread, clicked.value);
          }
          return;
        }
        /* fork:end fork-chat-mode */
        if (
          threadActionRequiresOperate(clicked.value) &&
          !checkThreadOperations([thread], isThreadTriageAction(clicked.value), messages)
        )
          return;
        if (clicked.value?.startsWith("snooze:")) {
          const preset =
            clicked.value === "snooze:custom"
              ? await requestCustomSnooze()
              : pickSnoozePreset(
                  snoozePresets,
                  clicked.value.slice("snooze:".length),
                  timestampFormat,
                  thread.environmentId,
                  messages,
                );
          /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
          if (preset) attemptSnooze(threadRef, preset, { stayOnThread });
          /* fork:end fork-sprint-thread-list */
          return;
        }
        switch (clicked.value) {
          case "popout":
            if (wasPoppedOut) closeThreadPopout(threadRef);
            else popOutThread(threadRef, messages);
            return;
          case "filter-by-project":
            // This item is the only scope control here, so picking the
            // already-scoped project again is the way back to all projects.
            /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
               Scopes to this one project (replacing any multi-project set),
               or back to the shared empty set when it already is the scope. */
            if (threadProjectGroup) {
              setProjectScopeKeys(
                projectScopeKeys.size === 1 && projectScopeKeys.has(threadProjectGroup.projectKey)
                  ? EMPTY_PROJECT_SCOPE
                  : new Set([threadProjectGroup.projectKey]),
              );
            }
            /* fork:end fork-sidebar-chrome */
            return;
          case "project-settings":
            if (threadProjectGroup)
              openProjectSettings(threadProjectGroup, {
                environmentId: threadRef.environmentId,
                projectId: thread.projectId,
              });
            return;
          case "new-thread-on-branch": {
            if (isMobile) setOpenMobile(false);
            // Explicit branch carry-over: reuse the thread's worktree when it
            // has one, otherwise its branch on the local checkout.
            const result = await settlePromise(() =>
              handleNewThreadRef.current(scopeProjectRef(thread.environmentId, thread.projectId), {
                branch: thread.branch,
                worktreePath: thread.worktreePath,
                envMode: thread.worktreePath ? "worktree" : "local",
                startFromOrigin: false,
              }),
            );
            if (result._tag === "Failure") {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Could not create thread`,
                  description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
                }),
              );
            }
            return;
          }
          case "settle":
            /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
            attemptSettle(threadRef, { stayOnThread });
            /* fork:end fork-sprint-thread-list */
            return;
          case "unsettle":
            attemptUnsettle(threadRef);
            return;
          case "unsnooze":
            attemptUnsnooze(threadRef);
            return;
          case "pin":
            attemptPin(threadRef);
            return;
          case "unpin":
            attemptUnpin(threadRef);
            return;
          case "turn-into-project": {
            const result = await turnThreadIntoProject(threadRef);
            if (result._tag === "Success") {
              toastManager.add({
                type: "success",
                title: gt`Project created`,
                description: thread.title,
              });
            } else if (!isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Could not turn thread into a project`,
                  description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
                }),
              );
            }
            return;
          }
          case "auto-settle:enabled":
          case "auto-settle:disabled": {
            const result = await setThreadAutoSettle(
              threadRef,
              clicked.value === "auto-settle:enabled",
            );
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Failed to update auto-settle`,
                  description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
                }),
              );
            }
            return;
          }
          case "rename":
            /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
            startThreadRename(threadRef, thread.title, !!child);
            /* fork:end fork-sprint-thread-list */
            return;
          case "share-guest":
            openGuestShareDialog(threadRef);
            return;
          case "move-workspace":
            openThreadWorkspaceDialog(threadRef, "project");
            return;
          case "continue-elsewhere":
            openThreadHandoffDialog(threadRef);
            return;
          case "regenerate-title": {
            if (isRegeneratingTitle) return;
            const toast = titleRegenerationToast(
              [
                await regenerateThreadTitle({
                  environmentId: threadRef.environmentId,
                  input: { threadId: threadRef.threadId },
                }),
              ],
              messages,
            );
            if (toast) toastManager.add(toast);
            return;
          }
          case "mark-unread":
            markThreadUnread(threadRef);
            return;
          case "copy-path":
            if (!threadWorkspacePath) {
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Path unavailable`,
                  description: gt`This thread does not have a workspace path to copy.`,
                }),
              );
              return;
            }
            copyPathToClipboard(threadWorkspacePath, { path: threadWorkspacePath });
            return;
          case "copy-branch":
            if (thread.branch) {
              copyBranchToClipboard(thread.branch, { branch: thread.branch });
            }
            return;
          case "copy-thread":
            void copyThreadReference(
              threadChipCopyTarget(threadRef, thread.title, configuredHostedAppUrl(), messages),
            );
            return;
          case "copy-thread-id":
            copyThreadIdToClipboard(thread.id, { threadId: thread.id });
            return;
          case "archive": {
            if (confirmThreadArchive) {
              const confirmed = await settlePromise(() =>
                api.dialogs.confirm(gt`Archive thread "${{ title: thread.title }}"?`),
              );
              if (confirmed._tag === "Failure" || !confirmed.value) return;
            }
            let didArchive = false;
            const result = await archiveThread(threadRef, {
              onArchived: () => {
                didArchive = true;
              },
            });
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: didArchive
                    ? gt`Thread archived, but navigation failed`
                    : gt`Failed to archive thread`,
                  description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
                }),
              );
              return;
            }
            return;
          }
          case "delete": {
            if (confirmThreadDelete) {
              const confirmed = await settlePromise(() =>
                api.dialogs.confirm(
                  [
                    gt`Delete thread "${{ title: thread.title }}"?`,
                    gt`This permanently clears conversation history for this thread.`,
                  ].join("\n"),
                  { variant: "destructive" },
                ),
              );
              if (confirmed._tag === "Failure" || !confirmed.value) return;
            }
            const result = await deleteThread(threadRef);
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: gt`Failed to delete thread`,
                  description: thrownErrorMessage(error, messages) ?? gt`An error occurred.`,
                }),
              );
              return;
            }
            return;
          }
          default:
            return;
        }
      })();
    },
  );
  /* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs */
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this menu in the module-level registry the collapsed tabs open it through
  useEffect(() => registerSidebarThreadMenu(handleThreadContextMenu), [handleThreadContextMenu]);
  /* fork:end fork-collapsed-thread-tabs */
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the row actions in the module-level registry a bot panel's thread cards run them through
  useEffect(
    () =>
      registerSidebarThreadActions({
        openSprintChild: (ref) => openSprintChild(ref, "split"),
        pin: attemptPin,
        unpin: attemptUnpin,
        // A card's thread is off this list, so there is no next card to move on to: stay on it.
        snooze: (threadRef, preset) => attemptSnooze(threadRef, preset, { stayOnThread: true }),
        wake: attemptUnsnooze,
        settle: (threadRef) => attemptSettle(threadRef, { stayOnThread: true }),
        unsettle: attemptUnsettle,
      }),
    [
      openSprintChild,
      attemptPin,
      attemptUnpin,
      attemptSnooze,
      attemptUnsnooze,
      attemptSettle,
      attemptUnsettle,
    ],
  );
  /* fork:end fork-sprints */

  // Thread jump (cmd+1..9) and prev/next traversal reuse the same commands as
  // v1 — the keybinding layer is shared, only the ordered list differs.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to window keydown for thread navigation shortcuts using the current thread list
  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent, capture: boolean) => {
      if (event.defaultPrevented || event.repeat || isCommandPaletteOpen() || isModelPickerOpen()) {
        return;
      }
      if (isInsideKeybindingCapture(event.target)) return;
      const command = resolveShortcutCommand(event, keybindings, {
        platform: navigator.platform,
        matchCommand: (candidate) =>
          capture
            ? threadTraversalDirectionFromCommand(candidate) !== null
            : threadJumpIndexFromCommand(candidate) !== null,
        readContext: () => threadShortcutContext(routeThreadRef),
      });
      const navigateToThreadKey = (targetThreadKey: string | null) => {
        if (!targetThreadKey) return false;
        const targetThread = threadByKey.get(targetThreadKey);
        if (!targetThread) return false;
        event.preventDefault();
        event.stopPropagation();
        navigateToThread(scopeThreadRef(targetThread.environmentId, targetThread.id));
        return true;
      };
      // Traversal runs before a focused editor can consume the key. Jumps wait for the
      // bubble phase, because focused widgets (the SSH host suggestions) claim them.
      const traversalDirection = capture ? threadTraversalDirectionFromCommand(command) : null;
      const jumpIndex = capture ? null : threadJumpIndexFromCommand(command ?? "");
      if (traversalDirection === null && jumpIndex === null) return;
      if (blockConfirmationShortcut(event)) return;
      if (traversalDirection !== null) {
        navigateToThreadKey(
          resolveAdjacentThreadId({
            threadIds: orderedThreadKeys,
            currentThreadId: routeRowThreadKey,
            direction: traversalDirection,
          }),
        );
        return;
      }
      if (jumpIndex === null) return;
      navigateToThreadKey(orderedThreadKeys[jumpIndex] ?? null);
    };
    const onCaptureKeyDown = (event: KeyboardEvent) => onWindowKeyDown(event, true);
    const onBubbleKeyDown = (event: KeyboardEvent) => onWindowKeyDown(event, false);
    window.addEventListener("keydown", onCaptureKeyDown, true);
    window.addEventListener("keydown", onBubbleKeyDown);
    return () => {
      window.removeEventListener("keydown", onCaptureKeyDown, true);
      window.removeEventListener("keydown", onBubbleKeyDown);
    };
  }, [
    keybindings,
    navigateToThread,
    orderedThreadKeys,
    routeRowThreadKey,
    routeThreadRef,
    threadByKey,
  ]);

  // Same predicate as v1: hints show only while the held modifiers exactly
  // match a thread-jump binding. Adding Shift (screenshots) or Alt no
  // longer matches ⌘1..9, so the overlay hides for chords like ⌘⇧4.
  const showJumpHints = useThreadJumpHintsVisible(keybindings, routeThreadRef);

  /* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation */
  const listMotionRef = useRef<ReturnType<typeof createSidebarV2ListMotion> | null>(null);
  // A project header drag holds the motion: its own transform is dnd-kit's until the drop.
  const [projectDragActive, setProjectDragActive] = useState(false);
  /* fork:end sidebar-v2-list-animation */
  const shiftGuardRef = useRef<ReturnType<typeof createSidebarShiftGuard> | null>(null);
  const attachThreadListRef = useCallback((node: HTMLUListElement) => {
    threadListRef.current = node;
    /* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation
       A draft row arrives because the route landed on it (startup's draft, New thread), so the
       rows it pushes down were not slid under a pointer. */
    const shiftGuard = createSidebarShiftGuard(node, (row) =>
      draftIdByThreadKeyRef.current.has(row.getAttribute("data-thread-item") ?? ""),
    );
    /* fork:end sidebar-v2-list-animation */
    shiftGuardRef.current = shiftGuard;
    /* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation */
    // Rows grow in and shrink out while their neighbours slide.
    const motion = createSidebarV2ListMotion(node);
    listMotionRef.current = motion;
    motion.update(false);
    return () => {
      motion.dispose();
      shiftGuard.dispose();
      if (listMotionRef.current === motion) listMotionRef.current = null;
      if (shiftGuardRef.current === shiftGuard) shiftGuardRef.current = null;
      if (threadListRef.current === node) threadListRef.current = null;
    };
    /* fork:end sidebar-v2-list-animation */
  }, []);
  /* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation */
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- after each commit the shift guard records moved rows and the list motion animates the ones that came, went or moved
  useLayoutEffect(() => {
    shiftGuardRef.current?.update();
    listMotionRef.current?.update(!projectDragActive);
  });
  /* fork:end sidebar-v2-list-animation */

  /* fork:begin fork-new-agent-draft — see .fork/customizations.yaml#fork-new-agent-draft
     "New agent" opens a blank chat column with no project chosen; the project
     is picked from the pill in that column, which is when the draft gets its
     sidebar row (custom/newAgentDraft). Upstream's "New thread" asked first —
     one project: create in it; several: the palette picker — and that path
     survives on the grouped header's plus below and on the palette's "New
     thread in…". */
  const startNewAgentDraft = useStartNewAgentDraft();
  const handleNewThreadClick = useCallback(() => {
    if (isMobile) setOpenMobile(false);
    void startNewAgentDraft();
  }, [isMobile, setOpenMobile, startNewAgentDraft]);
  /* fork:end fork-new-agent-draft */

  /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
  // Manual project sort makes the headers drag handles. The order lands in
  // the same projectOrder the legacy sidebar's drag reorder writes, through
  // the same store action, so the two sidebars and the palette agree on it.
  // Only with headers on screen, and only unscoped: a flat list has nothing to
  // take hold of, and a scoped list shows a subset of the order being edited.
  const projectReorderEnabled =
    sidebarProjectSortOrder === "manual" &&
    groupByProject &&
    scopedProjectKeys === null &&
    projectGroups.length > 1;
  const projectHeaderSortableKeys = useMemo(
    () =>
      projectReorderEnabled
        ? activeSections.flatMap((section) =>
            section.header && section.header.projectKey !== UNGROUPED_PROJECT_KEY
              ? [section.header.projectKey]
              : [],
          )
        : [],
    [activeSections, projectReorderEnabled],
  );
  const handleProjectDragEnd = useCallback(
    (event: DragEndEvent) => {
      /* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation */
      listMotionRef.current?.release();
      setProjectDragActive(false);
      /* fork:end sidebar-v2-list-animation */
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const activeGroup = projectGroups.find((group) => group.projectKey === active.id);
      const overGroup = projectGroups.find((group) => group.projectKey === over.id);
      if (!activeGroup || !overGroup) return;
      reorderProjects(
        projectGroups,
        projectGroups.indexOf(activeGroup),
        projectGroups.indexOf(overGroup),
      );
    },
    [projectGroups, reorderProjects],
  );
  // The header menu's "Settle all threads": which keys it would touch, per
  // section, derived once from the unfiltered sections so the menu's count
  // and the click agree. A key qualifies when its row can settle at all —
  // the same gates the card's own settle button has, including the operate
  // scope (upstream #9786), so a read-only connection sees a disabled item
  // instead of one rejection toast per thread.
  const settleAllKeysByProjectKey = useMemo(() => {
    const byProjectKey = new Map<string, string[]>();
    for (const section of activeSections) {
      if (!section.header) continue;
      const keys: string[] = [];
      for (const thread of section.threads) {
        const threadKey = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
        if (draftIdByThreadKey.has(threadKey)) continue;
        if (thread.settledOverride === "settled") continue;
        if (!readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope)) continue;
        if (!serverConfigs.has(thread.environmentId)) continue;
        keys.push(threadKey);
      }
      byProjectKey.set(section.header.projectKey, keys);
    }
    return byProjectKey;
  }, [activeSections, draftIdByThreadKey, serverConfigs]);
  const settleAllThreadsInProject = useCallback(
    (projectKey: string) => {
      const threadKeys = settleAllKeysByProjectKey.get(projectKey) ?? [];
      if (threadKeys.length === 0) return;
      settleThreads(threadKeys);
    },
    [settleThreads, settleAllKeysByProjectKey],
  );
  // The header's plus. The chrome row's "New thread" has to ask which project
  // when there are several — that is the "new-thread-in" palette above. A
  // grouped header has already answered it: the run of cards under it IS the
  // project, so the button starts there and skips the picker.
  //
  // Which environment it lands in is buildSidebarProjectPickerEntries' answer,
  // reached by calling it rather than by restating it. A logical project can
  // span environments, and that function prefers the member matching the thread
  // you are looking at, falling back to the group's canonical ref. An earlier
  // revision took the canonical ref directly and claimed in a comment that this
  // agreed with the palette; it does not. Reading a remote thread of a project
  // that also has a local member, the palette starts remote and the shortcut
  // would have started local — the same name on screen, two environments. Two
  // ways to open the same door must not disagree about which room they enter,
  // and a shared derivation is the only version of that which cannot rot.
  const handleNewThreadInProject = useCallback(
    (projectKey: string) => {
      const group = projectGroups.find((candidate) => candidate.projectKey === projectKey);
      if (!group) return;
      const [entry] = buildSidebarProjectPickerEntries({
        groups: [group],
        preferredProjectRef: resolveThreadActionProjectRef({
          activeDraftThread: newThreadContext.activeDraftThread,
          activeThread: newThreadContext.activeThread ?? undefined,
          defaultProjectRef: newThreadContext.defaultProjectRef,
          handleNewThread: newThreadContext.handleNewThread,
        }),
      });
      if (!entry) return;
      if (isMobile) setOpenMobile(false);
      void newThreadContext.handleNewThread(
        readNewThreadProjectRef(
          scopeProjectRef(entry.targetProject.environmentId, entry.targetProject.id),
        ),
      );
    },
    [isMobile, newThreadContext, projectGroups, setOpenMobile],
  );
  /* fork:begin fork-collapsed-thread-tabs — see .fork/customizations.yaml#fork-collapsed-thread-tabs */
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this handler in the module-level registry the collapsed tabs' plus starts through
  useEffect(
    () => registerSidebarStartThreadInProject(handleNewThreadInProject),
    [handleNewThreadInProject],
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the sidebar store's collapse event, which hands the project scope to the collapsed tabs
  useEffect(
    () =>
      onSidebarCollapse(() => {
        const openRef = routeTarget?.kind === "server" ? routeTarget.threadRef : null;
        const openThread =
          openRef &&
          (threads.find(
            (thread) =>
              thread.environmentId === openRef.environmentId && thread.id === openRef.threadId,
          ) ??
            null);
        handSidebarProjectScopeToTabs(
          collapsedTabProjectForScope({ scope: scopedProjectGroups, openThread }),
        );
      }),
    [onSidebarCollapse, routeTarget, scopedProjectGroups, threads],
  );
  /* fork:end fork-collapsed-thread-tabs */
  /* fork:end sidebar-v2-project-grouping */

  // The button mirrors chat.new: in multi-project setups both route through
  // the command palette's "New thread in..." picker, and in single-project
  // setups both create immediately. In multi-project setups the label is only
  // the picker's shortcut: falling back to chat.newLocal would advertise the
  // same shortcut for both the picker and direct create. In single-project
  // setups both commands create directly, so chat.newLocal is a valid
  // fallback. The second tooltip line (multi-project only) advertises
  // shift+click and its keyboard twin chat.newLocal for direct create.
  const newThreadShortcutLabel =
    shortcutLabelForCommand(keybindings, "chat.new") ??
    (projectGroups.length <= 1 ? shortcutLabelForCommand(keybindings, "chat.newLocal") : undefined);
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
     The chrome rows' Search is a CommandDialogTrigger, so it advertises the
     palette shortcut. */
  const commandPaletteShortcutLabel = shortcutLabelForCommand(keybindings, "commandPalette.toggle");
  /* fork:end fork-sidebar-chrome */
  /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads
                       renderOneThreadRow is upstream's renderThreadRow; the
                       name now belongs to the split-aware wrapper below. */
  const renderOneThreadRow = (
    /* fork:end fork-split-threads */
    thread: EnvironmentThreadShell,
    section: SidebarSection,
    options: {
      /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
      // Set by the one caller painting under a project header.
      readonly underProjectHeader?: boolean;
      /* fork:end sidebar-v2-project-grouping */
      readonly sortable?: SortableThreadRowBag;
      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
      readonly statusSection?: SidebarV2StatusBucket;
      /* fork:end sidebar-v2-status-grouping */
      /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
      readonly onOpenSplitPair?: boolean;
      /* fork:end fork-split-threads */
      /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
      readonly botWork?: BotWork | null;
      /* fork:end fork-bot-work-threads */
      /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
      readonly sprintList?: SprintListDetails | undefined;
      /* fork:end fork-sprint-thread-list */
      /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
         Under the Sprints header, which reveals its settings like a status header. */
      readonly inListSection?: boolean;
      /* fork:end fork-sprints */
    } = {},
  ) => {
    const { sortable, statusSection } = options;
    const underProjectHeader = options.underProjectHeader ?? false;
    const threadKey = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
    /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
    // Drafts are not on the server yet — settle/snooze would fail.
    const draftCaps = sidebarDraftRowCapabilities(draftIdByThreadKey.has(threadKey));
    /* fork:end sidebar-v2-draft-rows */
    // Settled and snoozed are the ONLY things that collapse a
    // row: every other thread is a full card. Density comes
    // from users (or the auto rules) actually parking work,
    // not from the sidebar second-guessing what still matters.
    // Working rows stay cards so their live status shows.
    const isCard = section === "active" || section === "pinned" || section === "working";
    const rowVariant = isCard ? "card" : "slim";
    return (
      <SidebarThreadRow
        // Keyed per variant on purpose: when a thread settles,
        // the card fades out in place and the slim row fades
        // in at its settled position instead of one element
        // FLIP-sliding through every row in between (rows here
        // are translucent, so a crossing row reads as text
        // painted over text).
        key={`${threadKey}:${rowVariant}`}
        thread={thread}
        variant={rowVariant}
        // Snoozed rows wake, settled rows un-settle, and cards settle.
        variantAction={
          /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
          threadRowVariantAction(section)
          /* fork:end fork-sprints */
        }
        settlementSupported={
          /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
          draftCaps.canSettle &&
          /* fork:end sidebar-v2-draft-rows */
          serverConfigs.has(thread.environmentId)
        }
        snoozeSupported={
          /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
          draftCaps.canSnooze &&
          /* fork:end sidebar-v2-draft-rows */
          serverConfigs.has(thread.environmentId)
        }
        isPinned={thread.pinnedAt != null}
        /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
        compact={options.inListSection === true ? listSectionCompactCards : compactCards}
        /* fork:end sidebar-v2-compact-cards */
        /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
        onOpenSplitPair={options.onOpenSplitPair === true}
        /* fork:end fork-split-threads */
        /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
        statusSection={statusSection}
        inStatusSection={
          statusSection !== undefined ||
          (section === "working" && workingSectionShown) ||
          (section === "snoozed" && snoozedSectionShown) ||
          (section === "settled" && settledSectionShown) ||
          /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
          options.inListSection === true
          /* fork:end fork-sprints */
        }
        /* fork:end sidebar-v2-status-grouping */
        /* fork:begin sidebar-v2-thread-cards — see .fork/customizations.yaml#sidebar-v2-thread-cards */
        inListSection={options.inListSection === true}
        /* fork:end sidebar-v2-thread-cards */
        sortable={sortable}
        sweepAction={actionSweep?.keys.has(threadKey) ? actionSweep.action : null}
        /* fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area */
        pinningSupported={
          /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
          draftCaps.canPin &&
          /* fork:end sidebar-v2-draft-rows */
          serverConfigs.has(thread.environmentId)
        }
        onPin={attemptPin}
        onUnpin={attemptUnpin}
        /* fork:end sidebar-v2-row-action-hit-area */
        snoozedUntil={section === "snoozed" ? (thread.snoozedUntil ?? null) : null}
        // All sections: a woken thread can classify straight
        // into the settled tail (PR merged while snoozed), and
        // the wake signal must survive the trip. Still-snoozed
        // rows resolve to null on their own.
        wokeAt={threadWokeAt(thread, { now: snoozeNow })}
        /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
        botWork={options.botWork ?? null}
        /* fork:end fork-bot-work-threads */
        /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
        sprintList={options.sprintList}
        revealRef={
          routeRowThreadKey === threadKey && !options.sprintList?.childActive
            ? revealActiveRow
            : undefined
        }
        /* fork:end fork-sprint-thread-list */
        isActive={routeRowThreadKey === threadKey}
        isRouteThread={routeThreadKey === threadKey}
        openPullRequestsInRightPanel={routeThreadRef !== null}
        jumpLabel={showJumpHints ? (jumpLabelByKey.get(threadKey) ?? null) : null}
        currentEnvironmentId={primaryEnvironmentId}
        environmentLabel={environmentLabelById.get(thread.environmentId) ?? null}
        environmentMachine={environmentMachineById.get(thread.environmentId) ?? "server"}

        project={projectByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? null}
        projectIconFallbacks={projectIconFallbacksByKey.get(
          `${thread.environmentId}:${thread.projectId}`,
        )}
        projectTitle={
          projectDisplayNameByKey.get(`${thread.environmentId}:${thread.projectId}`) ?? null
        }
        /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
        // Under a project header the card's repo line would only
        // repeat the header two rows up, once per card, so the
        // branch — what actually tells two threads on one project
        // apart — takes the whole line. Hidden rather than
        // dropped: assistive tech has no "two rows up".
        projectTitleHidden={underProjectHeader}
        /* fork:end sidebar-v2-project-grouping */
        /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
        hideProjectMark={!modePolicy.projectControls}
        /* fork:end fork-chat-mode */
        providerEntryByInstanceId={
          providerEntriesByEnvironment.get(thread.environmentId) ?? EMPTY_PROVIDER_ENTRIES
        }
        timestampFormat={timestampFormat}
        onThreadClick={handleThreadClick}
        /* fork:begin fork-bot-work-threads — see .fork/customizations.yaml#fork-bot-work-threads */
        onThreadActivate={activateThreadRow}
        /* fork:end fork-bot-work-threads */
        onStartRename={startThreadRename}
        onRenameTitleChange={setRenamingTitle}
        onCommitRename={commitThreadRename}
        onCancelRename={cancelThreadRename}
        isRenaming={renamingThreadKey === threadKey}
        renamingTitle={renamingThreadKey === threadKey ? renamingTitle : ""}
        onContextMenu={handleThreadContextMenu}
        /* fork:begin sidebar-v2-draft-rows — see .fork/customizations.yaml#sidebar-v2-draft-rows */
        onDiscardDraft={draftCaps.showDiscard ? discardDraftThread : null}
        /* fork:end sidebar-v2-draft-rows */
        onSettle={attemptSettle}
        onActionSweepStart={startActionSweep}
        onUnsettle={attemptUnsettle}
        onSnooze={attemptSnooze}
        onUnsnooze={attemptUnsnooze}
        onAcknowledgeWoke={acknowledgeWoke}
        onFileDropThreads={handleThreadFileDrop}
      />
    );
  };
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
  const handleProjectSortOrderChange = (sortOrder: typeof sidebarProjectSortOrder) => {
    if (sortOrder === "manual" && sidebarProjectSortOrder !== "manual") {
      snapshotVisibleProjectOrderAsManual(projectGroups);
    }
    void updateClientSettings({ sidebarProjectSortOrder: sortOrder });
  };
  const groupByProjectUnavailableReason =
    visibleProjectCount > 1
      ? null
      : scopedProjectKeys !== null
        ? "Grouping applies when the sidebar shows more than one folder"
        : "Grouping applies once you have more than one folder";
  const renderGroupingControls = (onAnyMenuOpenChange: (open: boolean) => void) => (
    <SidebarV2ThreadControls
      projectGroups={scopeGroups}
      projectScopeKeys={projectScopeKeys}
      scopedProjectDisplayName={scopedProjectsLabel}
      onProjectScopeChange={setProjectScopeKeys}
      onAnyMenuOpenChange={onAnyMenuOpenChange}
      onProjectActions={(event, project) => {
        void handleProjectSettings(event, project);
      }}
      grouping={grouping}
      onGroupingChange={setGrouping}
      compactCards={compactCards}
      onCompactCardsChange={setCompactCards}
      projectSortOrder={sidebarProjectSortOrder}
      onProjectSortOrderChange={handleProjectSortOrderChange}
      groupByProjectUnavailableReason={groupByProjectUnavailableReason}
    />
  );
  /* fork:end fork-sidebar-chrome */
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
     The Projects section's own Compact cards and view settings. */
  /* fork:begin fork-sprints-grid — see .fork/customizations.yaml#fork-sprints-grid */
  const renderSprintsSectionSettings = modePolicy.chat
    ? undefined
    : (onMenuOpenChange: (open: boolean) => void) => (
        <SidebarV2CardSettingsMenu
          compactCards={listSectionCompactCards}
          onCompactCardsChange={setListSectionCompactCards}
          onMenuOpenChange={onMenuOpenChange}
        >
          <SidebarV2SprintsGridMenuItem checked={sprintsGrid} onCheckedChange={setSprintsGrid} />
          {/* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */}
          {!sprintsGrid && (
            <OptionCheckboxItem
              checked={showSprintThreads}
              onCheckedChange={setShowSprintThreads}
              testId="sidebar-v2-sprint-threads-toggle"
            >
              {gt({ context: "sidebar view setting" })`Show threads`}
            </OptionCheckboxItem>
          )}
          {!sprintsGrid && showSprintThreads && (
            <OptionCheckboxItem
              checked={showSprintThreadProviders}
              onCheckedChange={setShowSprintThreadProviders}
              testId="sidebar-v2-sprint-thread-providers-toggle"
            >
              {gt({ context: "sidebar view setting" })`Show provider icons`}
            </OptionCheckboxItem>
          )}
          {/* fork:end fork-sprint-thread-list */}
          {/* fork:begin fork-project-tile-size — see .fork/customizations.yaml#fork-project-tile-size */}
          <ProjectTileSizeMenuRow />
          {/* fork:end fork-project-tile-size */}
        </SidebarV2CardSettingsMenu>
      );
  const visibleSprints = visibleSectionThreads(
    shownSprints,
    sprintsSectionCollapsed,
    routeRowThreadKey,
  );
  /* fork:end fork-sprints-grid */
  /* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles */
  const projectsSectionShown = modePolicy.projectsSection && sprintThreads.length > 0;
  /* fork:end fork-sidebar-profiles */
  /* fork:end fork-sprints */
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
     Hidden while there are none; the New sprint row starts one. */
  /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
  const listedKey = routeListedThreadRef === null ? null : scopedThreadKey(routeListedThreadRef);
  // A direct subagent has the project itself as listed ancestor. A nested one has its own parent row.
  const sprintChildKey = listedKey === routeRowThreadKey ? routeThreadKey : listedKey;
  const renderSprint = (
    sprint: EnvironmentThreadShell,
    sprintList?: SprintListDetails,
    sortable?: SortableThreadRowBag,
  ) =>
    renderOneThreadRow(sprint, "active", {
      inListSection: true,
      sprintList,
      ...(sortable && { sortable }),
      botWork:
        botWorkByKey.get(scopedThreadKey(scopeThreadRef(sprint.environmentId, sprint.id))) ?? null,
    });
  /* fork:end fork-sprint-thread-list */
  const projectsSection = !projectsSectionShown ? null : (
    <SidebarV2SprintsSection
      view={sprintView}
      grid={sprintsGrid}
      collapsed={sprintsSectionCollapsed}
      onToggleCollapsed={() => toggleListSectionCollapsed("sprints")}
      /* fork:begin fork-sprints-grid — see .fork/customizations.yaml#fork-sprints-grid */
      renderTrailing={renderSprintsSectionSettings}
      /* fork:end fork-sprints-grid */
      /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
      renderMarkRead={(engaged) => (
        <SidebarV2HostsMarkRead
          hosts={shownSprints}
          threads={threads}
          now={snoozeNow}
          engaged={engaged}
        />
      )}
      /* fork:end sidebar-section-mark-read */
    >
      {/* fork:begin fork-sprints-grid — see .fork/customizations.yaml#fork-sprints-grid */}
      {sprintsGrid ? (
        <SidebarV2SprintsGrid
          sprints={visibleSprints}
          botWorkByKey={botWorkByKey}
          now={snoozeNow}
          activeThreadKey={routeRowThreadKey}
          revealRef={revealActiveRow}
          onThreadClick={handleThreadClick}
          onContextMenu={handleThreadContextMenu}
        />
      ) : /* fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list */
      showSprintThreads ? (
        <SidebarV2SprintList
          sprints={shownSprints}
          compact={compactCards}
          showProviderIcons={showSprintThreadProviders}
          rename={
            renamingThreadKey === null
              ? null
              : {
                  key: renamingThreadKey,
                  title: renamingTitle,
                  onTitleChange: setRenamingTitle,
                  onCommit: commitThreadRename,
                  onCancel: cancelThreadRename,
                }
          }
          onContextMenu={(ref, position, source, row) => {
            clearSelection();
            handleThreadContextMenu(ref, position, source, row);
          }}
          foldedRows={
            sprintsSectionCollapsed ? visibleSprints.map((sprint) => renderSprint(sprint)) : null
          }
          threads={threads}
          rowSize={CARD_INTRINSIC_SIZE[compactCards ? "compact" : "threadCard"]}
          openThreadKey={sprintChildKey}
          activeThreadKey={routeRowThreadKey === sprintChildKey ? null : sprintChildKey}
          revealRef={revealActiveRow}
          /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
          /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
          onOpen={(ref) => openSprintChild(ref, "full")}
          renderPullRequest={(thread, pr) => (
            <SidebarThreadPullRequestBadge
              thread={thread}
              variant="card"
              pr={pr}
              inPanel={routeThreadRef !== null}
              routed={
                routeThreadRef?.threadId === thread.id &&
                routeThreadRef.environmentId === thread.environmentId
              }
              onOpen={(ref) => openSprintChild(ref, "full")}
            />
          )}
          /* fork:end fork-thread-machine */
          /* fork:end fork-sprint-thread-split */
          renderSprint={renderSprint}
        />
      ) : (
        visibleSprints.map((sprint) => {
          const key = scopedThreadKey(scopeThreadRef(sprint.environmentId, sprint.id));
          return (
            <MemoSortableThreadRow key={key} id={key} environmentId={sprint.environmentId}>
              {(sortable) => renderSprint(sprint, undefined, sortable)}
            </MemoSortableThreadRow>
          );
        })
      )}
      {/* fork:end fork-sprint-thread-list */}
      {/* fork:end fork-sprints-grid */}
    </SidebarV2SprintsSection>
  );
  const listFollowsSection = projectsSection !== null;
  /* fork:end fork-sprints */
  return (
    <SidebarFolderDrop>
      <SidebarChromeHeader
        isElectron={isElectron}
        /* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
        modeTabs={<SidebarModeTabs mode={modePolicy.mode} onModeChange={modePolicy.switchMode} />}
        /* fork:end fork-chat-mode */
      />
      {/* oxlint-disable-next-line shadcn/no-restyle -- the fork's list owns its own spacing */}
      <SidebarContent className="gap-0">
        {/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
            Control rows are fork-owned; only these call sites live here.
            See custom/SidebarV2ChromeRows.tsx. */}
        {/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode
            Chat's only row is New chat: no search, projects, scope or grouping. */}
        {modePolicy.chat ? (
          <SidebarV2ChatActionRows />
        ) : (
          <>
            {/* fork:end fork-chat-mode */}
            <SidebarV2ChromeActionRows
              commandPaletteShortcutLabel={commandPaletteShortcutLabel}
              newThreadShortcutLabel={newThreadShortcutLabel ?? null}
              newThreadDisabled={projects.length === 0}
              /* fork:begin fork-new-agent-draft — see .fork/customizations.yaml#fork-new-agent-draft
                 Lit while the open draft still has no project: the column it
                 opened is this row's until the pill assigns one. */
              newThreadActive={isUnassignedDraft(newThreadContext.activeDraftThread)}
              /* fork:end fork-new-agent-draft */
              onNewThread={handleNewThreadClick}
              /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
              newSprintDefaultProject={sprintDefaultProject(threads, routeThreadRef)}
              /* fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles */
              newSprintShown={modePolicy.projectsSection}
              /* fork:end fork-sidebar-profiles */
              /* fork:end fork-sprints */
            />
            {/* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */}
            {projectsSection}
            {/* fork:end fork-sprints */}
            {!hasGroupingHeaders ? (
              <SidebarV2ProjectScopeRow
                followsSection={listFollowsSection}
                /* fork:begin sidebar-v2-threads-fold — see .fork/customizations.yaml#sidebar-v2-threads-fold */
                collapsed={threadsSectionCollapsed}
                onToggleCollapsed={() => toggleListSectionCollapsed("threads")}
                /* fork:end sidebar-v2-threads-fold */
                projectGroups={scopeGroups}
                projectScopeKeys={projectScopeKeys}
                scopedProjectDisplayName={scopedProjectsLabel}
                onProjectScopeChange={setProjectScopeKeys}
                menuOpen={projectScopeMenuState.open}
                onMenuOpenChange={(open) =>
                  dispatchProjectScopeMenu({ type: "open-changed", open })
                }
                onProjectActions={(event, project) => {
                  void handleProjectSettings(event, project);
                }}
                /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
               One grouping value; the menu's radios pick it. */
                grouping={grouping}
                onGroupingChange={setGrouping}
                /* fork:end sidebar-v2-status-grouping */
                /* fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards */
                compactCards={compactCards}
                onCompactCardsChange={setCompactCards}
                /* fork:end sidebar-v2-compact-cards */
                // The same client setting the legacy sidebar's sort menu edits.
                projectSortOrder={sidebarProjectSortOrder}
                onProjectSortOrderChange={handleProjectSortOrderChange}
                // An option that visibly does nothing teaches nothing. Where headers
                // are suppressed — one project on screen, by scope or by having only
                // one — it says so instead of quietly ignoring the click.
                groupByProjectUnavailableReason={groupByProjectUnavailableReason}
              />
            ) : null}
            {/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */}
          </>
        )}
        {/* fork:end fork-chat-mode */}
        {/* fork:end fork-sidebar-chrome */}
        {/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
            The list's two sides are padded to look equal, not to measure
            equal. scrollbar-gutter:stable reserves the scrollbar inside this
            padding box, so a symmetric px-2 spends 8px on the left and 8 plus
            the scrollbar on the right (Figma 113:3718 list `px-8`). The end
            padding gives that width back; the gutter still holds, so the
            scrollbar keeps its lane and the cards are 8px from both edges.

            One source for the 8: both sides read --sidebar-list-pad, so
            retuning the start padding cannot leave the end subtracting from a
            stale base. The width subtracted is measured rather than taken from
            --app-scrollbar-width, which is only true where ::-webkit-scrollbar
            applies — see custom/useScrollGutterWidth. */}
        <SidebarGroup
          ref={listScrollGutterRef}
          /* fork:begin fork-stage-stamps — see .fork/customizations.yaml#fork-stage-stamps */
          data-fork-thread-list=""
          /* fork:end fork-stage-stamps */
          // oxlint-disable-next-line shadcn/no-restyle, shadcn/no-arbitrary-values -- measured scroll gutter
          className="min-h-0 flex-1 overflow-y-auto pb-1 [--sidebar-list-pad:--spacing(2)] ps-(--sidebar-list-pad) pe-[calc(var(--sidebar-list-pad)-var(--sidebar-list-gutter,0px))] [scrollbar-gutter:stable]"
        >
          {/* fork:end fork-sidebar-chrome */}
          {/* A scope can hide every active thread; say so even when its project still has settled ones. */}
          {pinnedThreads.length +
            activeThreads.length +
            workingThreads.length +
            snoozedThreads.length ===
            0 &&
          (settledCount === 0 || scopedProjectsLabel !== null) ? (
            <div className="flex flex-col items-center gap-2 px-2 py-6 text-center text-xs text-muted-foreground/60">
              {/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
                  The scope names one project or a count, so the copy reads
                  "No threads in 2 projects yet" as well as one project's name. */}
              {projects.length === 0 ? (
                <>
                  <span>
                    <T>No projects yet</T>
                  </span>
                  <button
                    type="button"
                    onClick={openAddProjectCommandPalette}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
                  >
                    <PlusIcon className="-mx-0.5 size-3" />
                    <T>Add project</T>
                  </button>
                </>
              ) : scopedProjectsLabel !== null ? (
                <>
                  <span>
                    {settledCount > 0
                      ? gt`No active threads in ${{ project: scopedProjectsLabel }}`
                      : gt`No threads in ${{ project: scopedProjectsLabel }} yet`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setProjectScopeKeys(EMPTY_PROJECT_SCOPE)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
                  >
                    <T>Show all projects</T>
                  </button>
                </>
              ) : (
                <T>No threads yet</T>
              )}
              {/* fork:end fork-sidebar-chrome */}
            </div>
          ) : null}
          <TooltipProvider
            key="sidebar-thread-tooltips-150"
            delay={150}
            closeDelay={0}
            timeout={400}
          >
            {/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping
                Project headers are sortable under manual sort. The contexts
                wrap the whole list because the headers sit between the cards
                in it; the strategy displaces nothing, so the cards never move
                until the drop rewrites the order. Nested inside is the pinned
                block's own DndContext, which owns its cards' listeners. */}
            <DndContext
              sensors={pinnedDndSensors}
              // A section is its header and its cards, so the target is the
              // section the pointer is in, not the nearest header centre.
              collisionDetection={sidebarV2ProjectSectionCollision}
              modifiers={[restrictToVerticalAxis, restrictToFirstScrollableAncestor]}
              /* fork:begin sidebar-v2-list-animation — see .fork/customizations.yaml#sidebar-v2-list-animation */
              onDragStart={() => {
                listMotionRef.current?.suspend();
                setProjectDragActive(true);
              }}
              onDragCancel={() => {
                listMotionRef.current?.release();
                setProjectDragActive(false);
              }}
              /* fork:end sidebar-v2-list-animation */
              onDragEnd={handleProjectDragEnd}
            >
              <SortableContext
                items={projectHeaderSortableKeys}
                strategy={SIDEBAR_V2_PROJECT_HEADER_SORTING_STRATEGY}
              >
                {/* fork:end sidebar-v2-project-grouping */}
                {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                Rows carry no vertical padding of their own, so this gap is the
                only space between them and the project header's margins are
                derived from it — both live in custom/sidebarV2CardAlignment. */}
                <ul
                  ref={attachThreadListRef}
                  // VoiceOver treats an exposed list as an interaction boundary,
                  // which hides its rows from ordinary linear navigation. A
                  // presentational list also makes its implicit listitems
                  // presentational while preserving every descendant control.
                  role="presentation"
                  className={cn(
                    // relative: the list motion's leaving rows are placed against it.
                    "relative flex flex-col",
                    SIDEBAR_V2_CARD_ALIGNMENT.listGap,
                    // Status headers only: project headers keep their own 24/8 lead, and the
                    // headerless pinned cards there would read as the section above's.
                    hasGroupingHeaders &&
                      sidebarV2SectionLead(
                        listFollowsSection &&
                          statusGrouped &&
                          // A folder's header, when it is the first, keeps the project grouping's lead.
                          (pinnedSectionShown || !showsProjectHeaders),
                      ),
                    // An action sweep owns the pointer: rows it passes over
                    // neither show hover actions nor open tooltips, even
                    // controls that opt back in, like the Woke pill.
                    actionSweep !== null && "**:pointer-events-none",
                  )}
                  /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads */
                  {...splitDropProps}
                  /* fork:end fork-split-threads */
                >
                  {/* fork:end sidebar-v2-card-rows */}
                  {(() => {
                    /* fork:begin fork-split-threads — see .fork/customizations.yaml#fork-split-threads
                       A split pair paints as one row at its first member;
                       splitModel (custom/splitThreads/sidebarSplitRows) decides. */
                    const renderThreadRow = (
                      thread: EnvironmentThreadShell,
                      section: SidebarSection,
                      options: Parameters<typeof renderOneThreadRow>[2] = {},
                    ) => {
                      const splitRow = splitModel.rows.get(
                        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
                      );
                      if (splitRow?.kind === "skip") return null;
                      if (splitRow === undefined) {
                        return renderOneThreadRow(thread, section, options);
                      }
                      // A docked thread owns the column, so the pair is not what is open.
                      const pairOpen =
                        !dockActive &&
                        routeRowThreadKey !== null &&
                        splitRow.memberKeys.includes(routeRowThreadKey);
                      return (
                        <SidebarSplitPairRow
                          key={splitRow.key}
                          projectSection={options.underProjectHeader === true}
                          shape={threadRowShape({ variant: "card", compact: compactCards })}
                          active={pairOpen}
                        >
                          {[splitRow.left, splitRow.right].map((card) =>
                            renderOneThreadRow(card, section, {
                              ...options,
                              // A partner from another project keeps its repo
                              // line: the header above names the other project.
                              ...(card.environmentId === thread.environmentId &&
                              card.projectId === thread.projectId
                                ? {}
                                : { underProjectHeader: false }),
                              onOpenSplitPair: pairOpen,
                            }),
                          )}
                        </SidebarSplitPairRow>
                      );
                    };
                    /* fork:end fork-split-threads */
                    // Pinned block: full cards above the inbox, closed by a
                    // thin divider (the pin glyphs carry the meaning, so no
                    // header text). Vanishes entirely at count 0. Pinned cards
                    // stay flat above the grouped sections — a pin freezes
                    // prominence across projects.
                    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
                    const renderedPinnedThreads = pinnedCollapsed
                      ? orderedPinnedThreads.filter(keepOpenRow)
                      : orderedPinnedThreads;
                    const renderStatusSection = (
                      section: Omit<NonNullable<typeof draftsSection>, "statusSections">,
                      isFirst: boolean,
                      // The folder whose header this section sits under.
                      projectKey?: string,
                    ) => {
                      const status = section.status;
                      const nested = projectKey !== undefined;
                      const nestedKey = nested ? projectStatusSectionKey(projectKey, status) : null;
                      return [
                        <SidebarV2StatusSectionHeader
                          key={`status-section-header:${nestedKey ?? status}`}
                          nested={nested}
                          section={status}
                          isFirst={isFirst}
                          collapsed={section.collapsed}
                          onToggleCollapsed={() =>
                            nestedKey === null
                              ? toggleStatusSectionCollapsed(status)
                              : toggleProjectStatusCollapsed(nestedKey)
                          }
                          // The folder's header above carries the list controls.
                          renderTrailing={nested ? undefined : renderGroupingControls}
                          /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
                          renderMarkRead={() => (
                            <SidebarV2SectionMarkRead
                              threads={section.allThreads}
                              now={snoozeNow}
                              holds={completedHolds}
                            />
                          )}
                          /* fork:end sidebar-section-mark-read */
                        />,
                        ...section.threads.map((thread) =>
                          renderThreadRow(thread, "active", {
                            statusSection: status,
                            underProjectHeader: nested,
                          }),
                        ),
                      ];
                    };
                    /* fork:end sidebar-v2-status-grouping */
                    const items: ReactNode[] = [
                      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
                      // Drafts paints first, above the pinned block.
                      ...(draftsSection ? renderStatusSection(draftsSection, true) : []),
                      pinnedSectionShown ? (
                        <SidebarV2StatusSectionHeader
                          key="status-section-header:pinned"
                          section="pinned"
                          isFirst={draftsSection === null}
                          collapsed={pinnedCollapsed}
                          onToggleCollapsed={() => toggleStatusSectionCollapsed("pinned")}
                          renderTrailing={renderGroupingControls}
                          /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
                          renderMarkRead={() => (
                            <SidebarV2SectionMarkRead threads={pinnedThreads} now={snoozeNow} />
                          )}
                          /* fork:end sidebar-section-mark-read */
                        />
                      ) : null,
                      /* fork:end sidebar-v2-status-grouping */
                      renderedPinnedThreads.length > 0 ? (
                        <li
                          key="pinned-dnd"
                          /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
                          data-fork-status-section={pinnedSectionShown ? "" : undefined}
                          /* fork:end sidebar-v2-status-grouping */
                          className="list-none"
                        >
                          <DndContext
                            sensors={pinnedDndSensors}
                            collisionDetection={closestCenter}
                            modifiers={[restrictToVerticalAxis, restrictToFirstScrollableAncestor]}
                            onDragEnd={handlePinnedDragEnd}
                          >
                            <SortableContext
                              items={renderedPinnedThreads
                                .map((thread) =>
                                  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
                                )
                                .filter((threadKey) => reorderablePinnedKeys.has(threadKey))}
                              strategy={verticalListSortingStrategy}
                            >
                              {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                              Same gap as the outer list so pinned cards sit 2px apart
                              like every other card. */}
                              <ul
                                role="list"
                                aria-label="Pinned threads"
                                className={cn("flex flex-col", SIDEBAR_V2_CARD_ALIGNMENT.listGap)}
                              >
                                {/* fork:end sidebar-v2-card-rows */}
                                {renderedPinnedThreads.map((thread) => {
                                  const threadKey = scopedThreadKey(
                                    scopeThreadRef(thread.environmentId, thread.id),
                                  );
                                  if (!reorderablePinnedKeys.has(threadKey)) {
                                    return renderThreadRow(thread, "pinned");
                                  }
                                  return (
                                    <MemoSortableThreadRow
                                      key={threadKey}
                                      id={threadKey}
                                      environmentId={thread.environmentId}
                                      // Renaming selects text with the pointer; a drag
                                      // sensor on the row would eat that (#12935).
                                      disabled={renamingThreadKey === threadKey}
                                    >
                                      {(bag) =>
                                        renderThreadRow(thread, "pinned", { sortable: bag })
                                      }
                                    </MemoSortableThreadRow>
                                  );
                                })}
                              </ul>
                            </SortableContext>
                          </DndContext>
                        </li>
                      ) : null,
                    ];
                    if (
                      pinnedThreads.length > 0 &&
                      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
                      !pinnedSectionShown
                      /* fork:end sidebar-v2-status-grouping */
                    ) {
                      items.push(
                        <li
                          key="pinned-divider"
                          aria-hidden
                          data-testid="sidebar-v2-pinned-divider"
                          /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                         Margin derived off the list gap so halving that gap did
                         not quietly tighten this hairline too. */
                          className={cn(
                            "mx-2.5 h-px list-none bg-(--fork-sidebar-rule)",
                            SIDEBAR_V2_CARD_ALIGNMENT.pinnedDividerMargin,
                          )}
                          /* fork:end sidebar-v2-card-rows */
                        />,
                      );
                    }
                    /* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */
                    // Only the active cards sectionize. The two shelves below are
                    // time-ordered tails whose value is that they stay short.
                    // Flat is the one-headerless-section case, so this is the only
                    // path either way — and it is the same sequence
                    // orderedActiveThreads flattens.
                    items.push(
                      ...listSections.flatMap((section, sectionIndex) => {
                        // Bound here rather than read off `section.header` inside the
                        // callback below: the narrowing does not survive into a
                        // closure, and the key the plus starts a thread from must be
                        // the one this header was drawn for.
                        const header = section.header;
                        const headerGroup = header?.group ?? null;
                        // The group gap belongs to the open section above: a
                        // header after a closed (or empty) one sits close.
                        // `threads` here is the painted list, so a collapsed
                        // group that still shows the route thread counts as
                        // open — it painted a card.
                        const previousSection = listSections[sectionIndex - 1];
                        const afterOpenSection =
                          previousSection === undefined
                            ? pinnedSectionShown && renderedPinnedThreads.length > 0
                            : previousSection.threads.length > 0 ||
                              // An open folder with every status folded still paints their headers.
                              previousSection.statusSections !== undefined;
                        /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
                        if (section.kind === "status") {
                          // Below a Drafts or Pinned header, the first status
                          // section takes the ordinary lead.
                          return renderStatusSection(
                            section,
                            sectionIndex === 0 && !pinnedSectionShown && draftsSection === null,
                          );
                        }
                        /* fork:end sidebar-v2-status-grouping */
                        return [
                          ...(header
                            ? [
                                <SidebarV2ProjectGroupHeader
                                  key={`project-group-header:${header.projectKey}`}
                                  label={header.displayName}
                                  tile={folderHeaderTile(headerGroup, headerProjectsIn)}
                                  projectKey={header.projectKey}
                                  reorderable={
                                    projectReorderEnabled &&
                                    header.projectKey !== UNGROUPED_PROJECT_KEY
                                  }
                                  isFirst={sectionIndex === 0 && !pinnedSectionShown}
                                  afterOpenSection={afterOpenSection}
                                  leadsStatusSections={statusGrouped}
                                  collapsed={section.collapsed}
                                  onToggleCollapsed={() =>
                                    toggleProjectGroupCollapsed(header.projectKey)
                                  }
                                  // The unresolved-project section names no project,
                                  // so there is nowhere for its plus to start a
                                  // thread. Keyed off the bucket's own identity
                                  // rather than off its label being null: the label
                                  // is a rendering detail that happens to correlate
                                  // today, and one signal carrying two meanings is
                                  // how it stops correlating later.
                                  onNewThread={
                                    header.projectKey === UNGROUPED_PROJECT_KEY
                                      ? undefined
                                      : () => handleNewThreadInProject(header.projectKey)
                                  }
                                  // Same door as the filter menu's per-project
                                  // overflow: the project settings page.
                                  onProjectSettings={
                                    headerGroup === null
                                      ? undefined
                                      : () => openProjectSettings(headerGroup)
                                  }
                                  // Settle every active thread in the section —
                                  // the multi-select "Settle (N)" path, addressed
                                  // by project instead of by selection. Counted
                                  // from the unfiltered section so a collapsed
                                  // group still settles what it hides; drafts,
                                  // already-settled rows and environments without
                                  // settlement are left out, and the count names
                                  // exactly what the click will touch.
                                  settleAllCount={
                                    settleAllKeysByProjectKey.get(header.projectKey)?.length ?? 0
                                  }
                                  onSettleAllThreads={
                                    header.projectKey === UNGROUPED_PROJECT_KEY
                                      ? undefined
                                      : () => settleAllThreadsInProject(header.projectKey)
                                  }
                                  /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
                                  markReadItem={
                                    <SidebarV2MarkReadMenuItem
                                      threads={section.allThreads}
                                      now={snoozeNow}
                                      holds={statusGrouped ? completedHolds : undefined}
                                    />
                                  }
                                  /* fork:end sidebar-section-mark-read */
                                  renderTrailingListControls={renderGroupingControls}
                                />,
                              ]
                            : []),
                          ...(header && section.statusSections
                            ? section.statusSections.flatMap((statusSection, statusIndex) =>
                                renderStatusSection(
                                  statusSection,
                                  statusIndex === 0,
                                  header.projectKey,
                                ),
                              )
                            : section.threads.map((thread) =>
                                renderThreadRow(thread, "active", {
                                  underProjectHeader: header !== null,
                                }),
                              )),
                        ];
                      }),
                    );
                    /* fork:end sidebar-v2-project-grouping */
                    // Working shelf (beta, upstream #13926): busy threads fold
                    // under the inbox until they need you. Same header shape as
                    // the two shelves below; its rows stay full cards so their
                    // live status shows. Vanishes entirely at count 0.
                    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
                       Same header as the status sections in every grouping, leaving upstream's
                       hairline shelf below unreached. */
                    if (workingSectionShown) {
                      items.push(
                        <SidebarV2StatusSectionHeader
                          key="status-section-header:working"
                          section="working"
                          isFirst={items.every((item) => item === null)}
                          collapsed={!workingShelfExpanded}
                          onToggleCollapsed={toggleWorkingShelf}
                          renderTrailing={hasGroupingHeaders ? renderGroupingControls : undefined}
                          /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
                          renderMarkRead={() => (
                            <SidebarV2SectionMarkRead threads={workingThreads} now={snoozeNow} />
                          )}
                          /* fork:end sidebar-section-mark-read */
                        />,
                      );
                      for (const thread of visibleWorkingThreads) {
                        items.push(renderThreadRow(thread, "working"));
                      }
                    } else /* fork:end sidebar-v2-status-grouping */
                    if (workingThreads.length > 0) {
                      items.push(
                        <li
                          key="working-shelf-header"
                          data-thread-selection-safe
                          className="list-none"
                        >
                          <button
                            type="button"
                            onClick={toggleWorkingShelf}
                            aria-expanded={workingShelfExpanded}
                            data-testid="sidebar-v2-working-shelf-toggle"
                            /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                           Same margins as the snoozed and settled shelves. */
                            className={cn(
                              "flex w-full cursor-pointer items-center gap-2 px-2.5 text-left",
                              SIDEBAR_V2_CARD_ALIGNMENT.shelfHeaderLead,
                              SIDEBAR_V2_CARD_ALIGNMENT.shelfHeaderTrail,
                            )}
                            /* fork:end sidebar-v2-card-rows */
                          >
                            <span className="text-xs font-medium text-sidebar-muted-foreground/60">
                              {workingShelfExpanded
                                ? gt({ context: "sidebar section" })`Working`
                                : `Working (${workingThreads.length})`}
                            </span>
                            {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */}
                            <span className="h-px flex-1 bg-(--fork-sidebar-rule)" />
                            {/* fork:end sidebar-v2-card-rows */}
                            <ChevronDownIcon
                              aria-hidden
                              className={cn(
                                // fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area
                                // Same derivation as the snoozed shelf below.
                                // fork:end sidebar-v2-row-action-hit-area
                                SIDEBAR_V2_TRAILING_OFFSET.shelfChevron,
                                "size-3 text-sidebar-muted-foreground/60 transition-transform",
                                workingShelfExpanded && "rotate-180",
                              )}
                            />
                          </button>
                        </li>,
                      );
                      for (const thread of visibleWorkingThreads) {
                        items.push(renderThreadRow(thread, "working"));
                      }
                    }
                    // Snoozed shelf: between the inbox and Settled — out of the
                    // way, never gone. The header always renders while anything
                    // is snoozed (the count is the whole footprint when
                    // collapsed); rows only when expanded. Vanishes entirely at
                    // count 0.
                    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
                       Same header as the status sections in every grouping, leaving upstream's
                       hairline shelf below unreached; the shelf's expanded flag picks the rows. */
                    if (snoozedSectionShown) {
                      items.push(
                        <SidebarV2StatusSectionHeader
                          key="status-section-header:snoozed"
                          section="snoozed"
                          isFirst={items.every((item) => item === null)}
                          collapsed={!snoozedShelfExpanded}
                          onToggleCollapsed={toggleSnoozedShelf}
                          renderTrailing={hasGroupingHeaders ? renderGroupingControls : undefined}
                          /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
                          renderMarkRead={() => (
                            <SidebarV2SectionMarkRead threads={snoozedThreads} now={snoozeNow} />
                          )}
                          /* fork:end sidebar-section-mark-read */
                        />,
                      );
                    } else /* fork:end sidebar-v2-status-grouping */
                    if (snoozedThreads.length > 0) {
                      items.push(
                        <li
                          key="snoozed-shelf-header"
                          data-thread-selection-safe
                          className="list-none"
                        >
                          <button
                            type="button"
                            onClick={toggleSnoozedShelf}
                            aria-expanded={snoozedShelfExpanded}
                            data-testid="sidebar-v2-snoozed-shelf-toggle"
                            /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                           Margins derived off the list gap, so halving that
                           gap left this shelf's spacing where it was. */
                            className={cn(
                              "flex w-full cursor-pointer items-center gap-2 px-2.5 text-left",
                              SIDEBAR_V2_CARD_ALIGNMENT.shelfHeaderLead,
                              SIDEBAR_V2_CARD_ALIGNMENT.shelfHeaderTrail,
                            )}
                            /* fork:end sidebar-v2-card-rows */
                          >
                            <span className="text-xs font-medium text-info-foreground">
                              {snoozedShelfExpanded
                                ? gt({ context: "sidebar section" })`Snoozed`
                                : `Snoozed (${snoozedThreads.length})`}
                            </span>
                            <span className="h-px flex-1 bg-info/20" />
                            <ChevronDownIcon
                              aria-hidden
                              className={cn(
                                // fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area
                                // Centres the chevron on the trailing column's 24px axis;
                                // the offset constant carries the derivation.
                                // fork:end sidebar-v2-row-action-hit-area
                                SIDEBAR_V2_TRAILING_OFFSET.shelfChevron,
                                "size-3 text-info-foreground transition-transform",
                                snoozedShelfExpanded && "rotate-180",
                              )}
                            />
                          </button>
                        </li>,
                      );
                    }
                    for (const thread of visibleSnoozedThreads) {
                      items.push(renderThreadRow(thread, "snoozed"));
                    }
                    /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping
                       Same header as the status sections in every grouping, leaving upstream's
                       hairline shelf below unreached; the tail's expanded flag picks the rows. */
                    if (settledSectionShown) {
                      items.push(
                        <SidebarV2StatusSectionHeader
                          key="status-section-header:settled"
                          section="settled"
                          // First only when nothing painted above it.
                          isFirst={items.every((item) => item === null)}
                          collapsed={!settledShelfExpanded}
                          onToggleCollapsed={toggleSettledShelf}
                          renderTrailing={hasGroupingHeaders ? renderGroupingControls : undefined}
                          /* fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read */
                          renderMarkRead={() => (
                            <SidebarV2SectionMarkRead threads={settledThreads} now={snoozeNow} />
                          )}
                          /* fork:end sidebar-section-mark-read */
                        />,
                      );
                    } else /* fork:end sidebar-v2-status-grouping */
                    if (settledCount > 0) {
                      items.push(
                        <li
                          key="settled-shelf-header"
                          data-thread-selection-safe
                          className="list-none"
                        >
                          <button
                            type="button"
                            onClick={toggleSettledShelf}
                            aria-expanded={settledShelfExpanded}
                            data-testid="sidebar-v2-settled-shelf-toggle"
                            /* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows
                           Margins derived off the list gap, so halving that
                           gap left this shelf's spacing where it was. */
                            className={cn(
                              "flex w-full cursor-pointer items-center gap-2 px-2.5 text-left",
                              SIDEBAR_V2_CARD_ALIGNMENT.shelfHeaderLead,
                              SIDEBAR_V2_CARD_ALIGNMENT.shelfHeaderTrail,
                            )}
                            /* fork:end sidebar-v2-card-rows */
                          >
                            <span className="text-xs font-medium text-muted-foreground/50">
                              {settledShelfExpanded
                                ? gt({ context: "sidebar section" })`Settled`
                                : `Settled (${settledCount})`}
                            </span>
                            {/* fork:begin sidebar-v2-card-rows — see .fork/customizations.yaml#sidebar-v2-card-rows */}
                            <span className="h-px flex-1 bg-(--fork-sidebar-rule)" />
                            {/* fork:end sidebar-v2-card-rows */}
                            <ChevronDownIcon
                              aria-hidden
                              className={cn(
                                // fork:begin sidebar-v2-row-action-hit-area — see .fork/customizations.yaml#sidebar-v2-row-action-hit-area
                                // Same derivation as the snoozed shelf above.
                                // fork:end sidebar-v2-row-action-hit-area
                                SIDEBAR_V2_TRAILING_OFFSET.shelfChevron,
                                "size-3 text-muted-foreground/50 transition-transform",
                                settledShelfExpanded && "rotate-180",
                              )}
                            />
                          </button>
                        </li>,
                      );
                    }
                    for (const thread of renderedSettledThreads) {
                      items.push(renderThreadRow(thread, "settled"));
                    }
                    /* fork:begin sidebar-v2-threads-fold — see .fork/customizations.yaml#sidebar-v2-threads-fold
                       The Threads row's label folds the whole list under it. */
                    return threadsSectionCollapsed ? [] : items;
                    /* fork:end sidebar-v2-threads-fold */
                  })()}
                  {settledShelfExpanded &&
                  hiddenSettledCount > 0 &&
                  /* fork:begin sidebar-v2-threads-fold — see .fork/customizations.yaml#sidebar-v2-threads-fold */
                  !threadsSectionCollapsed ? (
                    /* fork:end sidebar-v2-threads-fold */
                    <li
                      /* fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping */
                      data-fork-status-section={settledSectionShown ? "" : undefined}
                      /* fork:end sidebar-v2-status-grouping */
                      className="list-none"
                    >
                      <button
                        type="button"
                        aria-disabled={olderSettledShelf.loading}
                        onClick={() => {
                          if (olderSettledShelf.loading) return;
                          olderSettledShelf.retry();
                          // A failed page was already counted when it was first asked for.
                          if (!olderSettledFailed) showMoreSettled();
                        }}
                        className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-sidebar-muted-foreground/55 hover:bg-sidebar-row-hover hover:text-sidebar-foreground aria-disabled:cursor-default"
                      >
                        <PlusIcon aria-hidden className="size-4 shrink-0" />
                        {olderSettledShelf.loading
                          ? gt`Loading`
                          : olderSettledFailed
                            ? gt`Could not load older threads. Retry`
                            : gt`${plural(
                                {
                                  count: Math.min(
                                    hiddenSettledCount,
                                    THREAD_LIST_SETTLED_PAGE_COUNT,
                                  ),
                                },
                                {
                                  one: part`Show ${{ count: Math.min(hiddenSettledCount, THREAD_LIST_SETTLED_PAGE_COUNT) }} more`,
                                  other: part`Show ${{ count: Math.min(hiddenSettledCount, THREAD_LIST_SETTLED_PAGE_COUNT) }} more`,
                                },
                              )}`}
                      </button>
                    </li>
                  ) : null}
                </ul>
                {/* fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping */}
              </SortableContext>
            </DndContext>
            {/* fork:end sidebar-v2-project-grouping */}
          </TooltipProvider>
        </SidebarGroup>
      </SidebarContent>
      <SidebarChromeFooter isElectron={isElectron} />
    </SidebarFolderDrop>
  );
}
