/**
 * The Sidebar V2 control rows — search, new agent, new sprint, automations, pull
 * requests, and the Threads row (its view menu) — see `.fork/customizations.yaml#fork-sidebar-chrome`.
 *
 * Metrics from Figma t3-fork node 364:11246: the action rows are the
 * design system's ghost Button (364:10544) stacked 2px apart inside the
 * panel's 8px inset — 32px tall, 10px corners, 12px inline padding, a 16px
 * leading icon 6px from a 14px Regular label, everything at the panel's
 * foreground. The Threads row below (368:21211) is the project headers'
 * shape on the same inset: a muted 13px semibold label, then the view
 * menu's 32px icon button on the list edge.
 *
 * Fork-owned rather than fenced in place: this is pure presentation, and
 * leaving it inline meant `Sidebar.tsx` carried the whole rewrite while the
 * manifest could only watch the file it sat in. Here the fence upstream
 * carries collapses to call sites.
 *
 * The prop surface is wide because these rows are genuinely interactive — a
 * command palette trigger, a radio group, labeled actions and a
 * per-project overflow action. It is all data and callbacks, though: no
 * upstream state is reached into, so an upstream refactor of how that state
 * is produced cannot break this file. The Automations, Pull requests and New
 * sprint rows and Chat's New chat row are the exceptions: they own their
 * router reads, state or dialog, so the Sidebar.tsx call site stays small.
 */
import type { SidebarProjectSortOrder } from "@t3tools/contracts/settings";
import type {
  ComponentProps,
  ComponentType,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  SVGProps,
} from "react";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { useGT } from "gt-react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { CheckIcon, FolderIcon, SearchIcon } from "./icons/lucide-hugeicons";
// Fork-only glyphs (no lucide counterpart) come from the shim's own path: this
// file is fork-owned, so there is no upstream import site to preserve.
import {
  EllipsisVerticalIcon,
  GitPullRequestIcon,
  NavigationArrowIcon,
  SettingsIcon,
  ZapIcon,
} from "./icons/lucide-hugeicons";
import { openCommandPalette } from "~/commandPaletteBus";
import { useIsInletActive } from "~/custom/forkActivePalette";
import {
  Menu,
  MenuItemDetail,
  MenuPopup,
  MenuRadioGroup,
  MenuSearchInput,
  MenuSub,
  MenuSubPopup,
  MenuTrigger,
} from "~/components/ui/menu";
import { useSidebarMobile } from "~/components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { ProjectFavicon, type ProjectFaviconProject } from "~/components/ProjectFavicon";
import { cn } from "~/lib/utils";
import type { SidebarV2Grouping } from "./sidebarV2ProjectGrouping";
import { SidebarV2IconButton } from "./SidebarV2IconButton";
import { SIDEBAR_V2_TRAILING_OFFSET } from "./sidebarV2TrailingColumn";
import { SidebarV2SectionLabel } from "./SidebarV2SectionLabel";
import {
  SidebarChromeButton,
  SidebarChromeGroup,
  SidebarChromeRadioItem,
  SidebarChromeSubTrigger,
} from "./SidebarChromeButton";
import { useQuietThreadShells } from "~/state/entities";
import { usePullRequestsSupported } from "~/state/environments";
import { useHiddenNavigationEntries } from "~/hooks/useHiddenNavigationEntries";
import { readPullRequestListPreferences } from "~/components/pullRequest/pullRequestListPreferences";
import {
  listScheduledRunActivity,
  SCHEDULED_RUN_ACTIVITY_MARKS,
  summarizeScheduledRunActivity,
} from "./scheduledRunActivity";
import { SidebarV2AutomationsHoverCard } from "./SidebarV2AutomationsHoverCard";
import { SidebarV2StatusMark, type SidebarV2TopStatusMark } from "./SidebarV2StatusIndicator";
import { SIDEBAR_V2_CARD_ALIGNMENT, sidebarV2SectionLead } from "./sidebarV2CardAlignment";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useShownThreadRouteTarget } from "~/hooks/useShownThreadRouteTarget";
import { isChatDraft } from "./chatMode";
import { useStartNewChat } from "./useChatMode";
import { NewSprintDialog } from "./sprints/NewSprintDialog";

/** Structural on purpose: the four fields these rows read, no more. The row is
    generic over anything satisfying it, so the callbacks hand back upstream's
    own richer project object untouched — the seam stays narrow without the fork
    having to restate, or import, a type it does not use. */
export interface SidebarV2ChromeProjectGroup extends ProjectFaviconProject {
  readonly projectKey: string;
  readonly displayName: string;
}

type NewSprintDefaultProject = ComponentProps<typeof NewSprintDialog>["defaultProject"];

const SORT_ORDER_LABELS: Record<SidebarProjectSortOrder, string> = {
  updated_at: "Last user message",
  created_at: "Created at",
  manual: "Manual",
};
const SORT_ORDERS: ReadonlyArray<SidebarProjectSortOrder> = ["updated_at", "created_at", "manual"];

/** The box of the design system's ghost Button at its default size (Figma 364:10544); the
    look is SidebarChromeButton's, which keeps the sidebar's own hover token. */
const CHROME_ACTION = "h-auto w-full";

type ChromeIcon = ComponentType<SVGProps<SVGSVGElement>>;

/** New agent, New sprint, Automations, and Pull requests share one shape; Search
    keeps its own (a div label, see ChromeSearchRow). onClick is optional so a row can hand
    the same button to PopoverTrigger / DialogTrigger via `render`. Extra
    props (ref, aria-expanded) forward onto the button. */
function ChromeLabeledAction({
  icon: Icon,
  label,
  ariaLabel,
  title,
  testId,
  disabled,
  active,
  onClick,
  trailing,
  className,
  ...rest
}: {
  readonly icon: ChromeIcon;
  readonly label: string;
  readonly ariaLabel: string;
  readonly title?: string | undefined;
  readonly testId: string;
  readonly disabled?: boolean | undefined;
  /** Holds the row in its hover fill. The New agent row is "active" while the
      open draft has no project yet — the column it opened is still the
      row's own until a project is chosen and the draft gets a card. Scheduled
      uses the same fill while its page is the one on screen. */
  readonly active?: boolean | undefined;
  readonly onClick?: () => void;
  readonly trailing?: ReactNode;
  readonly className?: string;
} & Omit<
  ComponentProps<typeof SidebarChromeButton>,
  | "aria-label"
  | "children"
  | "className"
  | "disabled"
  | "isActive"
  | "onClick"
  | "size"
  | "title"
  | "type"
>) {
  return (
    <SidebarChromeButton
      type="button"
      className={cn(CHROME_ACTION, className)}
      isActive={active === true}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
      data-testid={testId}
      // The palettes style these rows' corners and active state by it.
      data-fork-chrome-row=""
      {...rest}
    >
      <Icon className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {trailing}
    </SidebarChromeButton>
  );
}

/**
 * Opens the palette through the bus. A dialog
 * trigger here never opened it on a phone, where the sidebar is a modal sheet:
 * the tap only closed the sheet.
 */
function ChromeSearchRow(props: { readonly commandPaletteShortcutLabel: string | null }) {
  const { isMobile, setOpenMobile } = useSidebarMobile();
  return (
    <SidebarChromeButton
      type="button"
      aria-label={
        props.commandPaletteShortcutLabel
          ? `Search threads and commands (${props.commandPaletteShortcutLabel})`
          : "Search threads and commands"
      }
      className={CHROME_ACTION}
      data-testid="command-palette-trigger"
      data-fork-chrome-row=""
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        openCommandPalette();
      }}
    >
      <SearchIcon className="size-4 shrink-0" />
      <div className="flex-1 truncate text-left">Search</div>
    </SidebarChromeButton>
  );
}

/** Search + New agent + New sprint + Automations + Pull requests share one group so Figma's
 *  stacked action block (364:11246) does not pick up inter-group padding: the
 *  block starts flush under the header and stacks its rows 2px apart inside
 *  the panel's 8px inset. */
export function SidebarV2ChromeActionRows(props: {
  readonly commandPaletteShortcutLabel: string | null;
  readonly newThreadShortcutLabel: string | null;
  readonly newThreadDisabled: boolean;
  /** True while the open draft is an unassigned "New agent" draft — see
      custom/newAgentDraft. The row keeps its hover fill until a project is
      chosen, which is when the draft leaves this row for a card. */
  readonly newThreadActive: boolean;
  readonly onNewThread: () => void;
  /** The project a new sprint starts in, when the open thread has one (fork-sprints). */
  readonly newSprintDefaultProject: NewSprintDefaultProject;
  /** Off in the Threads profile, which shows no projects (fork-sidebar-profiles). */
  readonly newSprintShown: boolean;
}) {
  const newThreadDisabledReason = props.newThreadDisabled
    ? "Add a folder to start an agent"
    : undefined;
  return (
    <SidebarChromeGroup data-fork-chrome-rows="" stack>
      <ChromeSearchRow commandPaletteShortcutLabel={props.commandPaletteShortcutLabel} />
      <ChromeLabeledAction
        icon={NavigationArrowIcon}
        label="New agent"
        ariaLabel={
          props.newThreadDisabled
            ? newThreadDisabledReason!
            : props.newThreadShortcutLabel
              ? `New agent (${props.newThreadShortcutLabel})`
              : "New agent"
        }
        title={newThreadDisabledReason}
        testId="sidebar-v2-new-thread"
        disabled={props.newThreadDisabled}
        active={props.newThreadActive}
        onClick={props.onNewThread}
      />
      {props.newSprintShown ? (
        <ChromeNewSprintRow defaultProject={props.newSprintDefaultProject} />
      ) : null}
      <ChromeAutomationsRow />
      <ChromePullRequestsRow />
    </SidebarChromeGroup>
  );
}

/** Chat's rows (custom/chatMode): New chat alone, lit while the open draft is a chat not yet
    sent. */
export function SidebarV2ChatActionRows() {
  const startNewChat = useStartNewChat();
  const routeTarget = useShownThreadRouteTarget().shownTarget;
  const draftId = routeTarget?.kind === "draft" ? routeTarget.draftId : null;
  const active = useComposerDraftStore((store) => {
    const draft = draftId === null ? null : store.getDraftSession(draftId);
    return draft?.promotedTo == null && isChatDraft(draft);
  });
  return (
    <SidebarChromeGroup data-fork-chrome-rows="" stack>
      <ChromeLabeledAction
        icon={NavigationArrowIcon}
        label="New chat"
        ariaLabel="New chat"
        testId="sidebar-v2-new-chat"
        active={active}
        onClick={() => void startNewChat()}
      />
    </SidebarChromeGroup>
  );
}

/** Opens the New sprint dialog. It owns the dialog, since the Sprints section is hidden until a
    sprint exists. */
function ChromeNewSprintRow(props: { readonly defaultProject: NewSprintDefaultProject }) {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <ChromeLabeledAction
        icon={FolderIcon}
        label="New project"
        ariaLabel="New project"
        testId="sidebar-v2-new-sprint"
        onClick={() => setCreating(true)}
      />
      {creating ? (
        <NewSprintDialog defaultProject={props.defaultProject} onDone={() => setCreating(false)} />
      ) : null}
    </>
  );
}

/** Upstream's footer Pull requests icon, promoted to a row. Absent where the
    environment cannot list pull requests, or where Settings hides the entry, as the icon was. */
function ChromePullRequestsRow() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const supported = usePullRequestsSupported();
  const [hiddenEntries] = useHiddenNavigationEntries();
  const isOnPullRequests = useLocation({
    select: (location) => location.pathname === "/pull-requests",
  });
  if (!supported || hiddenEntries.includes("pullRequests")) return null;
  return (
    <ChromeLabeledAction
      icon={GitPullRequestIcon}
      label="Pull requests"
      ariaLabel="Pull requests"
      testId="sidebar-v2-pull-requests"
      active={isOnPullRequests}
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/pull-requests", search: readPullRequestListPreferences() });
      }}
    />
  );
}

const SCHEDULED_TASKS_PATH = "/scheduled";

/** The chrome door to every automation across every project and environment —
    see `.fork/customizations.yaml#fork-sidebar-scheduled-row`. It goes to the
    fork's /scheduled page (custom/scheduled) rather than a popover, lights
    while that page is open, and closes the mobile sheet before navigating.

    Automation runs are off the project groups (custom/scheduledRunsOffSidebar),
    so the row reports the live ones (fork-scheduled-runs-off-sidebar): a count
    with the rain while they work, the amber dot once one waits on you, the
    failed dot for a failure nobody has opened. While any are live the row
    opens All runs, which lists newest first, and hovering it lists them the
    way a thread card's hover card describes its thread. */
function ChromeAutomationsRow() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const isOnScheduledTasks = useLocation({
    select: (location) => location.pathname === SCHEDULED_TASKS_PATH,
  });
  const threads = useQuietThreadShells();
  const runs = useMemo(() => listScheduledRunActivity(threads), [threads]);
  const { working, needsYou, failed } = summarizeScheduledRunActivity(runs);
  const live = working + needsYou + failed;
  const openScheduledTasks = useCallback(() => {
    if (isMobile) setOpenMobile(false);
    void navigate(
      live > 0
        ? { to: SCHEDULED_TASKS_PATH, search: { view: "runs" } }
        : { to: SCHEDULED_TASKS_PATH },
    );
  }, [isMobile, live, navigate, setOpenMobile]);
  const activityLabel = [
    working > 0 ? `${working} running` : null,
    needsYou > 0 ? `${needsYou} waiting on you` : null,
    failed > 0 ? `${failed} failed` : null,
  ]
    .filter((part) => part !== null)
    .join(", ");
  const status: SidebarV2TopStatusMark = {
    ...SCHEDULED_RUN_ACTIVITY_MARKS[needsYou > 0 ? "needsYou" : failed > 0 ? "failed" : "working"],
    label: activityLabel,
  };
  const row = (
    <ChromeLabeledAction
      icon={ZapIcon}
      label="Automations"
      ariaLabel={live > 0 ? `Automations — ${activityLabel}` : "Automations"}
      testId="sidebar-v2-scheduled"
      active={isOnScheduledTasks}
      onClick={openScheduledTasks}
      trailing={
        live > 0 ? (
          // As the button's last span this inherits sidebarMenuButtonVariants'
          // truncate, whose overflow clips the mark anywhere it inks past this
          // 16px line box. overflow-visible! lifts the clip; the button's own
          // overflow-hidden still bounds the row.
          <span
            className={cn(
              "flex shrink-0 items-center gap-1.5 overflow-visible! text-sidebar-meta text-muted-foreground tabular-nums",
              SIDEBAR_V2_TRAILING_OFFSET.chromeStatus,
            )}
            data-testid="sidebar-v2-scheduled-activity"
          >
            <span aria-hidden>{live}</span>
            {/* The card's status box, so rain and dots centre on one axis. */}
            <span
              className={cn(
                "flex shrink-0 items-center justify-center",
                SIDEBAR_V2_CARD_ALIGNMENT.statusBox,
              )}
            >
              <SidebarV2StatusMark status={status} seed="sidebar-v2-scheduled" />
            </span>
          </span>
        ) : null
      }
    />
  );
  return (
    <Tooltip disabled={live === 0}>
      {/* Outside the thread list's provider; match its 150ms open. */}
      <TooltipTrigger render={row} delay={150} closeDelay={0} />
      <SidebarV2AutomationsHoverCard
        title={activityLabel.charAt(0).toUpperCase() + activityLabel.slice(1)}
        runs={runs}
      />
    </Tooltip>
  );
}

/** A scope row: ui/menu's checkbox item shape (32px, rounded-sm, highlight on
    the accent) as one flex row on the switch row's 8px start inset, so the
    box, the icons and the labels stack on one edge with "Group by". */
const SCOPE_ITEM =
  "flex h-8 min-h-8 cursor-pointer select-none items-center gap-2 rounded-sm ps-2 pe-1.5 text-sm font-medium text-foreground outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-64";
/** The design system's checkbox box (ui/checkbox), drawn on the menu item's
    own indicator: a bordered 16px square that fills with the primary colour
    when checked. keepMounted holds the empty box on unchecked rows, which is
    what tells the eye these are several independent toggles rather than one
    pick. The mark is the design's 3-stroke check at 12px. The two states are
    chosen off the checked prop rather than data-checked: variants, because
    the unchecked dark: fill sorts after data-checked: in Tailwind's cascade
    and was painting over the checked one.

    The unchecked box borders on a foreground alpha in dark, not on --input:
    the fork palettes make --input an opaque grey that lands on the hovered
    row's own 8% foreground wash (theme.custom.css), so the box vanished the
    moment the pointer reached its row. An alpha reads as a lift of whatever
    the row paints, hovered or not — the same reasoning as the wash itself.
    Light keeps ui/checkbox's border-input, which clears the zinc hover. */
const SCOPE_CHECKBOX = "inline-flex size-4 shrink-0 items-center justify-center rounded-sm border";
const SCOPE_CHECKBOX_OFF = "border-input bg-transparent dark:border-foreground/24";
const SCOPE_CHECKBOX_ON = "border-primary bg-primary text-primary-foreground";

const EMPTY_PROJECT_SCOPE: ReadonlySet<string> = new Set();

/** One row of the scope list. Built on Base UI's item directly rather than
    ui/menu's MenuCheckboxItem, whose indicator unmounts when unchecked and
    draws a bare check glyph — the box has to stay on screen either way. The
    data-slot keeps the fork's dark-mode hover wash (theme.custom.css) on it. */
export function ScopeCheckboxItem(props: {
  readonly checked: boolean;
  readonly onCheckedChange: () => void;
  readonly testId?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <MenuPrimitive.CheckboxItem
      closeOnClick={false}
      checked={props.checked}
      onCheckedChange={props.onCheckedChange}
      className={SCOPE_ITEM}
      data-slot="menu-checkbox-item"
      data-testid={props.testId}
    >
      <MenuPrimitive.CheckboxItemIndicator
        keepMounted
        className={cn(SCOPE_CHECKBOX, props.checked ? SCOPE_CHECKBOX_ON : SCOPE_CHECKBOX_OFF)}
      >
        {props.checked ? <CheckIcon className="size-3" strokeWidth={3} /> : null}
      </MenuPrimitive.CheckboxItemIndicator>
      {props.children}
    </MenuPrimitive.CheckboxItem>
  );
}

/** The filter menu's dividers run edge to edge: the popup pads its rows by
    4px and ui/menu's separator insets a further 8px, which left a short rule
    floating between sections this menu separates by kind. The negative margin
    cancels the popup's padding, and my-2 gives each section a little more
    air than ui/menu's my-1. data-slot keeps the fork's divider tint
    (theme.custom.css). */
function FullWidthMenuSeparator() {
  return (
    <MenuPrimitive.Separator className="-mx-1 my-2 h-px bg-border" data-slot="menu-separator" />
  );
}

/** The menu's view options, such as the Compact cards checkbox: the label first,
    the control on the trailing edge, so they read as settings rather than as
    more rows of the scope list below them, whose boxes lead. They show the current choice at rest. */
const OPTION_ITEM = cn(SCOPE_ITEM, "justify-between gap-4");

/** A view option whose control is not a checkbox, such as a row of tabs. */
export function OptionRow(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className={cn(OPTION_ITEM, "cursor-default")}>
      <span className="min-w-0 truncate">{props.label}</span>
      {props.children}
    </div>
  );
}

export function OptionCheckboxItem(props: {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly testId: string;
  readonly children: ReactNode;
}) {
  return (
    <MenuPrimitive.CheckboxItem
      closeOnClick={false}
      checked={props.checked}
      onCheckedChange={(checked) => props.onCheckedChange(checked)}
      className={OPTION_ITEM}
      data-slot="menu-checkbox-item"
      data-testid={props.testId}
    >
      <span className="min-w-0 truncate">{props.children}</span>
      <MenuPrimitive.CheckboxItemIndicator
        keepMounted
        className={cn(SCOPE_CHECKBOX, props.checked ? SCOPE_CHECKBOX_ON : SCOPE_CHECKBOX_OFF)}
      >
        {props.checked ? <CheckIcon className="size-3" strokeWidth={3} /> : null}
      </MenuPrimitive.CheckboxItemIndicator>
    </MenuPrimitive.CheckboxItem>
  );
}

const GROUPING_LABELS: Record<SidebarV2Grouping, string> = {
  status: "Status",
  project: "Folder",
  "project-status": "Folder, then status",
  none: "None",
};

/** The groupings with headers, in menu order; None sits apart below them. */
const GROUPINGS: ReadonlyArray<Exclude<SidebarV2Grouping, "none">> = [
  "status",
  "project",
  "project-status",
];

export interface SidebarV2ThreadControlsProps<TProject extends SidebarV2ChromeProjectGroup> {
  readonly projectGroups: ReadonlyArray<TProject>;
  /** Project keys the list is scoped to; empty means every project. */
  readonly projectScopeKeys: ReadonlySet<string>;
  /** Names the active scope — one project's name, or a count — null when
      showing all projects. */
  readonly scopedProjectDisplayName: string | null;
  readonly onProjectScopeChange: (scopeKeys: ReadonlySet<string>) => void;
  readonly menuOpen?: boolean | undefined;
  readonly onMenuOpenChange?: ((open: boolean) => void) | undefined;
  /** Fires whenever the view menu opens or closes, so a hover-revealed
      grouping header pins its controls while it is open. */
  readonly onAnyMenuOpenChange?: ((open: boolean) => void) | undefined;
  readonly onProjectActions: (event: ReactMouseEvent<HTMLButtonElement>, project: TProject) => void;
  /** How the active cards are sectioned. One value, so two modes cannot both be on. */
  readonly grouping: SidebarV2Grouping;
  readonly onGroupingChange: (grouping: SidebarV2Grouping) => void;
  /** Non-null disables both folder groupings and says why — see the call site. */
  readonly groupByProjectUnavailableReason: string | null;
  /** One-line cards — see `sidebar-v2-compact-cards`. */
  readonly compactCards: boolean;
  readonly onCompactCardsChange: (compactCards: boolean) => void;
  /** The client's project sort order — the same setting the legacy sidebar's
      sort menu and Settings edit, so the surfaces cannot disagree. */
  readonly projectSortOrder: SidebarProjectSortOrder;
  readonly onProjectSortOrderChange: (sortOrder: SidebarProjectSortOrder) => void;
}

interface SidebarV2ProjectScopeRowProps<
  TProject extends SidebarV2ChromeProjectGroup,
> extends SidebarV2ThreadControlsProps<TProject> {
  readonly menuOpen: boolean;
  readonly onMenuOpenChange: (open: boolean) => void;
  /** Folds the whole list under this row — see `fork-bots`. Omitted where the row cannot fold. */
  readonly collapsed?: boolean;
  readonly onToggleCollapsed?: () => void;
  /** Under Sprints: the status sections' pitch instead of the 24px. */
  readonly followsSection: boolean;
}

export function SidebarV2ProjectScopeRow<TProject extends SidebarV2ChromeProjectGroup>(
  props: SidebarV2ProjectScopeRowProps<TProject>,
) {
  return (
    // Figma 368:21211 — the project headers' row shape: a muted label, 13px
    // semibold like the status-section labels, on the same 12px inset as the cards' prompt, then the view menu
    // as a 32px icon button pulled onto the list edge. mt-6 is the gap between
    // the action block and this row: 24px, the same as the gap between
    // status groups in the list, so the row reads as the start of the list
    // rather than as the tail of the actions above it. A margin, not padding:
    // SidebarContent zeroes the top padding of a group that follows another
    // ([&>[data-sidebar=group]+[data-sidebar=group]]:pt-0), so a pt-* here
    // never reaches the screen.
    // data-fork-projects-row is the palette's hook: Glass re-inks this row, the
    // project headers and the card meta lines together (theme.custom.palettes.css).
    <SidebarChromeGroup
      data-fork-projects-row=""
      className={sidebarV2SectionLead(props.followsSection)}
    >
      <div className="flex min-h-8 items-center gap-1.5 px-3">
        <span role="heading" aria-level={2} className="min-w-0 flex-1 truncate text-left">
          <SidebarV2SectionLabel
            collapsed={props.collapsed === true}
            onToggle={props.onToggleCollapsed}
            testId="sidebar-v2-threads-section-toggle"
          >
            Threads
          </SidebarV2SectionLabel>
        </span>
        <div className="-me-3 flex shrink-0 items-center">
          <SidebarV2ThreadControls {...props} />
        </div>
      </div>
    </SidebarChromeGroup>
  );
}

/** The view menu's gear: sort, grouping, density and project scope in one
    menu. Shared by the standalone Threads fallback row and every grouping
    header. Adding a project lives in the command palette and the empty state. */
export function SidebarV2ThreadControls<TProject extends SidebarV2ChromeProjectGroup>(
  props: SidebarV2ThreadControlsProps<TProject>,
) {
  const { isMobile } = useSidebarMobile();
  // Inlet joins the menu to its button, and a phone's sheet leaves no room beside it.
  const hangsFromGear = useIsInletActive() || isMobile;
  const [uncontrolledFilterMenuOpen, setUncontrolledFilterMenuOpen] = useState(false);
  const filterMenuOpen = props.menuOpen ?? uncontrolledFilterMenuOpen;
  const isScoped = props.projectScopeKeys.size > 0;
  const filterAriaLabel = isScoped
    ? `Filter threads by folder — showing ${props.scopedProjectDisplayName ?? "selected folders"}. Opens view options.`
    : "View options: sort, group and filter threads";
  const filterTooltip = isScoped
    ? `Showing ${props.scopedProjectDisplayName ?? "selected folders"}`
    : "View options";

  const handleFilterMenuOpenChange = (open: boolean) => {
    if (props.onMenuOpenChange) {
      props.onMenuOpenChange(open);
    } else {
      setUncontrolledFilterMenuOpen(open);
    }
    props.onAnyMenuOpenChange?.(open);
  };

  const handleProjectActions = (event: ReactMouseEvent<HTMLButtonElement>, project: TProject) => {
    if (props.onMenuOpenChange === undefined) {
      setUncontrolledFilterMenuOpen(false);
      props.onAnyMenuOpenChange?.(false);
    }
    props.onProjectActions(event, project);
  };

  // The menu acts on projects, so it waits for the first one.
  if (props.projectGroups.length === 0) return null;

  return (
    <Menu open={filterMenuOpen} onOpenChange={handleFilterMenuOpenChange}>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <SidebarChromeButton
                  shape="icon"
                  // The active scope lifts the glyph to foreground.
                  lit={isScoped}
                  type="button"
                  aria-label={filterAriaLabel}
                  data-testid="sidebar-v2-project-filter"
                  data-fork-tab-trigger=""
                  onClick={(event) => event.stopPropagation()}
                />
              }
            />
          }
        >
          <SettingsIcon className="size-4 shrink-0" />
        </TooltipTrigger>
        <TooltipPopup side="top">{filterTooltip}</TooltipPopup>
      </Tooltip>
      {/* Beside the sidebar, so the list it regroups stays in view: 16 clears the gear's 11px
          inset from the edge. */}
      <MenuPopup
        side={hangsFromGear ? "bottom" : "right"}
        align={hangsFromGear ? "end" : "start"}
        sideOffset={hangsFromGear ? 4 : 16}
        data-fork-tab-menu="sidebar"
        data-fork-solid-popup=""
        className="min-w-56"
      >
        {/* 10 is the row's 5px inset in this menu, then the same 5px gap this menu leaves beside
            the sidebar. */}
        <ThreadsViewMenuContent
          {...props}
          onProjectActions={handleProjectActions}
          submenuOffset={hangsFromGear ? 0 : 10}
        />
      </MenuPopup>
    </Menu>
  );
}

/** The Sprints header's gear: Compact cards alone, the one view setting that
    changes their cards. Grouping and the project scope never touch them (owner, 2026-12-01). */
export function SidebarV2CardSettingsMenu(props: {
  readonly compactCards: boolean;
  readonly onCompactCardsChange: (compactCards: boolean) => void;
  readonly onMenuOpenChange: (open: boolean) => void;
  /** The surface its menu takes (`data-fork-tab-menu`): the sidebar's, or a bot Threads panel's. */
  readonly tabMenu?: "sidebar" | "bot-threads";
  /** More items after Compact cards. */
  readonly children?: ReactNode;
}) {
  const gt = useGT();
  const label = gt({ context: "sidebar section menu button" })`View settings`;
  return (
    <Menu onOpenChange={props.onMenuOpenChange}>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <SidebarChromeButton
                  shape="icon"
                  type="button"
                  aria-label={label}
                  data-testid="sidebar-v2-card-settings"
                  data-fork-tab-trigger=""
                  onClick={(event) => event.stopPropagation()}
                />
              }
            />
          }
        >
          <SettingsIcon className="size-4 shrink-0" />
        </TooltipTrigger>
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="end" data-fork-tab-menu={props.tabMenu ?? "sidebar"} className="min-w-48">
        <OptionCheckboxItem
          checked={props.compactCards}
          onCheckedChange={props.onCompactCardsChange}
          testId="sidebar-v2-compact-cards-toggle"
        >
          {gt({ context: "sidebar view setting" })`Compact cards`}
        </OptionCheckboxItem>
        {props.children}
      </MenuPopup>
    </Menu>
  );
}

/** The view menu's body. Its own component so it unmounts with the closed popup:
    the search resets on every close path, and the glide only runs while open. */
function ThreadsViewMenuContent<TProject extends SidebarV2ChromeProjectGroup>(
  props: Pick<
    SidebarV2ProjectScopeRowProps<TProject>,
    | "projectGroups"
    | "projectScopeKeys"
    | "onProjectScopeChange"
    | "onProjectActions"
    | "grouping"
    | "onGroupingChange"
    | "groupByProjectUnavailableReason"
    | "compactCards"
    | "onCompactCardsChange"
    | "projectSortOrder"
    | "onProjectSortOrderChange"
  > & { readonly submenuOffset: number },
) {
  const [projectQuery, setProjectQuery] = useState("");
  const unavailableNoteId = useId();
  const projectListRef = useRef<HTMLDivElement>(null);
  const isScoped = props.projectScopeKeys.size > 0;
  const normalizedProjectQuery = projectQuery.trim().toLowerCase();
  const visibleProjectGroups =
    normalizedProjectQuery === ""
      ? props.projectGroups
      : props.projectGroups.filter((project) =>
          project.displayName.toLowerCase().includes(normalizedProjectQuery),
        );
  const toggleProjectScope = (projectKey: string) => {
    const next = new Set(props.projectScopeKeys);
    if (!next.delete(projectKey)) next.add(projectKey);
    props.onProjectScopeChange(next);
  };

  return (
    <>
      {/* Above the scope list, not below it: with enough projects the
      list scrolls, and a preference that decides how the whole
      sidebar reads should not be the thing you have to scroll to. */}
      <MenuSub>
        <SidebarChromeSubTrigger data-testid="sidebar-v2-group-by">
          <span className="flex-1">Group by</span>
          <MenuItemDetail>{GROUPING_LABELS[props.grouping]}</MenuItemDetail>
        </SidebarChromeSubTrigger>
        <MenuSubPopup
          data-fork-tab-menu="sidebar"
          data-fork-solid-popup=""
          sideOffset={props.submenuOffset}
          className="min-w-48"
        >
          {/* Stays open on a pick while the header it hangs from stays in the list. */}
          <MenuRadioGroup
            aria-label="Group threads by"
            value={props.grouping}
            onValueChange={(value) => props.onGroupingChange(value as SidebarV2Grouping)}
          >
            {GROUPINGS.map((grouping) => {
              // Disabled rather than inert where grouping by folder draws no header; the note
              // below says why.
              const unavailable =
                grouping !== "status" && props.groupByProjectUnavailableReason !== null;
              return (
                <SidebarChromeRadioItem
                  key={grouping}
                  value={grouping}
                  disabled={unavailable}
                  aria-describedby={unavailable ? unavailableNoteId : undefined}
                  data-testid={`sidebar-v2-group-by-${grouping}`}
                  className="h-8 min-h-8"
                >
                  {GROUPING_LABELS[grouping]}
                </SidebarChromeRadioItem>
              );
            })}
            {props.groupByProjectUnavailableReason === null ? null : (
              <p
                id={unavailableNoteId}
                className="max-w-48 px-2 py-1 text-xs text-pretty text-muted-foreground"
              >
                {props.groupByProjectUnavailableReason}
              </p>
            )}
            <FullWidthMenuSeparator />
            <SidebarChromeRadioItem
              value="none"
              data-testid="sidebar-v2-group-by-none"
              className="h-8 min-h-8"
            >
              {GROUPING_LABELS.none}
            </SidebarChromeRadioItem>
          </MenuRadioGroup>
        </MenuSubPopup>
      </MenuSub>
      <MenuSub>
        <SidebarChromeSubTrigger data-testid="sidebar-v2-project-sort">
          <span className="flex-1">Sort folders</span>
          <MenuItemDetail>{SORT_ORDER_LABELS[props.projectSortOrder]}</MenuItemDetail>
        </SidebarChromeSubTrigger>
        <MenuSubPopup
          data-fork-tab-menu="sidebar"
          data-fork-solid-popup=""
          sideOffset={props.submenuOffset}
          className="min-w-48"
        >
          <MenuRadioGroup
            aria-label="Sort folders"
            value={props.projectSortOrder}
            onValueChange={(value) =>
              props.onProjectSortOrderChange(value as SidebarProjectSortOrder)
            }
          >
            {SORT_ORDERS.map((sortOrder) => (
              <SidebarChromeRadioItem
                key={sortOrder}
                value={sortOrder}
                closeOnClick
                className="h-8 min-h-8"
              >
                {SORT_ORDER_LABELS[sortOrder]}
              </SidebarChromeRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuSubPopup>
      </MenuSub>
      <OptionCheckboxItem
        checked={props.compactCards}
        onCheckedChange={props.onCompactCardsChange}
        testId="sidebar-v2-compact-cards-toggle"
      >
        Compact cards
      </OptionCheckboxItem>
      <FullWidthMenuSeparator />
      <MenuSearchInput
        boxed
        value={projectQuery}
        onChange={(event) => setProjectQuery(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          // Into the filtered list, past "All projects" while searching: the
          // menu's own ArrowDown would start over at Group by.
          const items = projectListRef.current?.querySelectorAll<HTMLElement>(
            '[role="menuitemcheckbox"]',
          );
          const target = (normalizedProjectQuery === "" ? undefined : items?.[1]) ?? items?.[0];
          if (!target) return;
          event.preventDefault();
          event.stopPropagation();
          target.focus();
        }}
        placeholder="Search folders"
        aria-label="Search folders"
        data-testid="sidebar-v2-project-scope-search"
      />
      {/* Checkboxes, not radios: the scope is a set, so several
      projects can be on at once and each toggles independently.
      The menu stays open across toggles. "All projects" is checked
      while the set is empty and clears it when chosen. */}
      <div ref={projectListRef} className="max-h-60 overflow-y-auto">
        <ScopeCheckboxItem
          checked={!isScoped}
          onCheckedChange={() => props.onProjectScopeChange(EMPTY_PROJECT_SCOPE)}
          testId="sidebar-v2-project-scope-all"
        >
          <FolderIcon className="size-4 shrink-0" />
          <span className="min-w-0 truncate text-sm">All folders</span>
        </ScopeCheckboxItem>
        {visibleProjectGroups.length === 0 ? (
          <div className="flex h-8 items-center px-2 text-sm text-muted-foreground">
            No matching folders
          </div>
        ) : null}
        {visibleProjectGroups.map((project) => (
          <ScopeCheckboxItem
            key={project.projectKey}
            checked={props.projectScopeKeys.has(project.projectKey)}
            onCheckedChange={() => toggleProjectScope(project.projectKey)}
          >
            <ProjectFavicon project={project} className="size-4 shrink-0" />
            <span className="min-w-0 truncate text-sm">{project.displayName}</span>
            <SidebarV2IconButton
              aria-label={`Folder actions for ${project.displayName}`}
              // A menu row is shorter than Button's 44px coarse-pointer target, which would reach
              // into the neighbouring project's row; the visual box is the target here.
              className="ml-auto pointer-coarse:after:hidden"
              // Stopping pointerdown keeps the checkbox item from toggling
              // the project as a side effect of reaching its overflow.
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => props.onProjectActions(event, project)}
            >
              <EllipsisVerticalIcon className="size-4" />
            </SidebarV2IconButton>
          </ScopeCheckboxItem>
        ))}
      </div>
    </>
  );
}
