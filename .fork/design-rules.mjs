/**
 * The fork's design-system lint rules — see `.fork/DESIGN-RULES.md`.
 *
 * The per-file TSX half runs in oxlint: the root vite.config.ts appends DESIGN_LINT_OVERRIDES.
 * The CSS and cross-file half is `.fork/design-lint.mjs`.
 */

/** Fork-owned TSX: new modules and the upstream modules the fork shadows. */
export const DESIGN_LINT_TSX_SCOPE = ["apps/web/src/custom/**", "apps/web/src/overrides/**"];

/**
 * Overrides are upstream modules, so the rules about what fork code builds by hand stay on
 * custom/ only; the shadcn rules are upstream's own and hold for both.
 */
export const DESIGN_LINT_CUSTOM_ONLY_SCOPE = ["apps/web/src/custom/**"];

const NOT_IN_TESTS = [
  "**/*.{test,spec,bench}.{ts,tsx}",
  "**/*.browser.test.{ts,tsx}",
  // Vendored from NoahHendrickson/the-forge; kept verbatim for re-syncs.
  "apps/web/src/custom/designMode/engine/vendor/**",
];

/**
 * A5's allowlist on top of upstream's (vite.config.ts): kinds of value no token can express. A
 * value only one component uses is not a kind: it takes a reasoned line suppression at its site.
 */
export const DESIGN_ARBITRARY_VALUE_ALLOW = [
  // Upstream also allows "layout", which waves through h-[26px] and w-[13px]; A5 does not.
  "transition",
  // Upstream's own: em insets that keep inline chips on the text's own scale.
  "rounded-[inherit]",
  "gap-[0.33em]",
  "gap-[0.2em]",
  "leading-[normal]",
  "underline-offset-[0.2em]",
  "rounded-[25%]",
  "text-[length:80cqh]",
  "bg-[Highlight]",
  // Properties Tailwind has no utility for, set to a keyword: there is no value to tokenise.
  "[-webkit-app-region:no-drag]",
  "[scrollbar-width:none]",
  "[scrollbar-width:thin]",
  "[content-visibility:auto]",
  "[image-rendering:pixelated]",
  "[text-box:trim-both_cap_alphabetic]",
  // Grid tracks made only of fr, auto and minmax(0, …): proportions, not sizes.
  "grid-cols-[auto_minmax(0,1fr)]",
  "grid-cols-[minmax(0,2fr)_minmax(0,3fr)]",
  "grid-cols-[1fr_1fr_auto]",
  "grid-cols-[1fr_auto_1fr]",
  // Viewport, container and anchor clamps: the vw/vh/%/anchor term is the point.
  "max-h-[60vh]",
  "h-[min(20rem,30vh)]",
  "w-[min(32rem,calc(100vw-2rem))]",
  "w-[min(24rem,calc(100vw-2rem))]",
  "max-w-[min(22rem,calc(100vw-2rem))]",
  "max-w-[calc(100vw-3rem)]",
  "max-h-[min(28rem,calc(var(--available-height)-1rem))]",
  "min-w-[min(100%,11rem)]",
  // Built only from tokens (and a hairline): a fill sized by the --fill the component sets, the
  // titlebar controls' inset, a 1px rim in --color-border, a parent's radius less its inset.
  "[background:linear-gradient(var(--muted-foreground),var(--muted-foreground))_0_0/var(--fill)_100%_no-repeat,var(--border)]",
  "pl-[calc(var(--workspace-controls-left)+var(--workspace-titlebar-control-size)+var(--workspace-titlebar-control-gap))]",
  "shadow-[inset_0_1px_0_var(--color-border)]",
  "rounded-[calc(var(--radius-sm)-2px)]",
  // A fork keyframes name with its timing: Tailwind has no utility for a fork keyframe.
  "animate-[sidebar-v2-film_linear_infinite]",
];

/**
 * Exceptions that are not a line comment: a whole selector or file the rule does not fit.
 * `match` is a substring of the selector (or of the component name for B5); a B5 `name` must match
 * the component exactly. Each needs a reason. design-lint.mjs reads these.
 */
export const DESIGN_LINT_ALLOWLIST = [
  // { rule: "A1", file: "apps/web/src/theme.custom.css", match: ".fork-wordmark", reason: "…" },
  ...b5Exempt("route page", "a route's whole screen", {
    "scheduled/ScheduledPage.tsx": ["ScheduledPage"],
    "scheduled/ScheduledTaskDetail.tsx": ["ScheduledTaskDetail"],
    "scheduled/ScheduledTaskEditor.tsx": ["ScheduledTaskEditor"],
  }),
  ...b5Exempt("page layout", "lays out one screen or panel", {
    "DraftLaunchpad.tsx": ["DraftLaunchpad"],
    "sideChat/SideChatShell.tsx": ["SideChatShell"],
    "splitThreads/SplitThreadPanes.tsx": ["SplitThreadPanes"],
    "bots/BotThreadsPanel.tsx": [
      "BotThreadsPanelFrame",
      "BotThreadsHeader",
      "BotThreadsListBody",
      "BotThreadsList",
    ],
    "sprints/SprintPanel.tsx": ["SprintPanel"],
    "coordinator/CoordinatorPanel.tsx": ["CoordinatorPanel"],
    "sprints/ProjectChatPanel.tsx": ["ProjectChatPanel"],
    "sprints/SprintConversionDialog.tsx": ["SprintConversionDialog"],
    "sprints/NewSprintDialog.tsx": ["NewSprintDialog"],
    "designMode/panel/ForkDesignPanel.tsx": ["ForkDesignPanel"],
    "designMode/ForkLayersTree.tsx": ["ForkLayersTree"],
  }),
  ...b5Exempt("section", "lays out storied atoms for one region of one screen", {
    "SidebarV2ChromeRows.tsx": ["SidebarV2ChromeActionRows", "SidebarV2ChatActionRows"],
    "CollapsedThreadTabs.tsx": ["CollapsedThreadTabs"],
    "sprints/SidebarV2SprintList.tsx": ["SidebarV2SprintList"],
    "sprints/SidebarV2SprintsSection.tsx": ["SidebarV2SprintsSection"],
    "sprints/SidebarV2SprintsGrid.tsx": ["SidebarV2SprintsGrid"],
    "sidebarProfile/FolderTiles.tsx": ["FolderTiles"],
    "coordinator/CoordinatorMemory.tsx": ["CoordinatorMemory"],
    "coordinator/CoordinatorSidebar.tsx": ["CoordinatorSidebar"],
    "coordinator/SidebarV2CoordinatorsSection.tsx": ["SidebarV2CoordinatorsSection"],
    "SidebarV2ListSection.tsx": ["SidebarV2ListSection"],
    "sprints/SprintGoal.tsx": ["SprintGoal"],
    "sprints/SprintThreadModel.tsx": ["SprintThreadModel"],
    "sprints/SprintContext.tsx": ["SprintContext"],
    "sprints/ProjectThreadSettings.tsx": ["ProjectThreadSettings", "ProjectThreadHeaderSettings"],
    "sprints/SprintSettings.tsx": ["SprintSettings"],
    // Settings › Folders: upstream's settings rows with the storied tile.
    "folderIcons/FolderIconList.tsx": ["FolderIconList"],
    "folderIcons/FolderProjectTiles.tsx": ["FolderProjectTiles"],
    "threadLaunchCards/ForkThreadLaunchCards.tsx": ["ForkThreadRowList"],
    "sprints/SprintPanelTabs.tsx": ["SprintPanelTabStrip", "SprintPanelTabContent"],
    "sprints/SprintFileEditor.tsx": ["SprintFileEditor", "SprintFileFooter", "NoSprintFileAccess"],
    "bots/BotThreadsChild.tsx": [
      "BotThreadsChildHeading",
      "BotThreadsChildConversation",
      "BotThreadsChildPanelBody",
    ],
    "sprints/SprintPullRequests.tsx": ["SprintPullRequests"],
    "sprints/SprintEmptyConversation.tsx": ["SprintEmptyConversation"],
    "scheduled/ScheduledRunsTable.tsx": ["ScheduledRunsHeader"],
    "designMode/panel/SentPreviewResolution.tsx": ["SentPreviewResolution"],
    "designMode/panel/sections/AppearanceSection.tsx": ["AppearanceSection"],
    "designMode/panel/sections/LayoutSection.tsx": ["LayoutSection"],
    "designMode/panel/sections/PaintSections.tsx": [
      "FillSection",
      "StrokeSection",
      "MarginSection",
    ],
    "designMode/panel/sections/PositionSection.tsx": ["PositionSection"],
    "designMode/panel/sections/TypographySection.tsx": ["TypographySection"],
    "designMode/panel/sections/section.tsx": ["SideFields"],
  }),
  ...b5Exempt("provider", "draws no UI of its own", {
    "ForkSubagentLinkChip.tsx": ["ForkSubagentLinkScope"],
    "forkTimelineRowMotion.tsx": ["ForkTimelineRowFrame"],
    "voice/ForkDictationHotkeyHost.tsx": ["ForkDictationHotkeyHost"],
    "threadLaunchCards/ForkAnswering.tsx": ["ForkAnswering", "ForkAnsweringRoom"],
    "designMode/ForkPreviewDesignMode.tsx": ["ForkPreviewDesignMode"],
    // Renders whatever the picker's host passes for a model row.
    "modelRowControl.tsx": ["RowControlSlot"],
    // Holds upstream's PR list as children; its own line shows only when the thread is gone.
    "EmbeddedThreadPullRequestsPanel.tsx": ["EmbeddedThreadPullRequestsPanel"],
  }),
  ...b5Exempt("backdrop", "full-bleed art behind a screen", {
    "BasicNewAgentBackdrop.tsx": ["BasicNewAgentBackdrop"],
    "pixelTexture/PixelTextureBackdrop.tsx": ["PixelTextureBackdrop"],
  }),
  ...b5Exempt("part", "the unstyled base under the storied tab strips", {
    "SegmentedTabs.tsx": {
      SegmentedTabs: "Tabs",
      SegmentedTab: "Tabs",
      SegmentedMenuTabs: "MenuTabs",
      SegmentedMenuTab: "MenuTabs",
    },
  }),
  ...b5Exempt("wrapper", "reads live state, then draws the storied view", {
    "bots/BotThreadsCard.tsx": { BotThreadsCard: "BotThreadsCardView" },
    "sprints/SidebarV2SprintsGrid.tsx": { SidebarV2SprintsGridMenuItem: "OptionCheckboxItem" },
    "SidebarV2SectionMarkRead.tsx": {
      BotThreadsSectionMarkRead: "SidebarV2MarkReadButton",
      SidebarV2HostsMarkRead: "SidebarV2MarkReadButton",
      SidebarV2SectionMarkRead: "SidebarV2MarkReadButton",
    },
    "bots/BotThreadRowActions.tsx": { BotThreadRowTrailing: "BotThreadRowTrailingView" },
    "coordinator/CoordinatorTile.tsx": {
      CoordinatorTile: "SprintTileMark",
      CoordinatorHeaderTile: "SprintTileMark",
    },
    "sprints/SprintTile.tsx": { SprintTile: "SprintTileMark" },
    "sidebarProfile/FolderTiles.tsx": { FolderMark: "SprintTileMark" },
    "sidebarProfile/SidebarProfileMenu.tsx": { SidebarProfileMenu: "SidebarProfileMenuPopup" },
    "sprints/SidebarV2SprintsSection.tsx": { SidebarSprintTile: "SprintTileMark" },
    // The header tile and its fill and size picker, whose swatches are the storied tile.
    "sprints/SprintTilePicker.tsx": {
      SprintTilePicker: "SprintTileMark",
      SprintHeaderTile: "SprintTileMark",
    },
    "ForkSubagentGroup.tsx": {
      ForkSubagentGroup: "ForkSubagentStartLineView",
      ForkSubagentNotice: "ForkSubagentStartLineView",
    },
    "ForkSubagentLinkChip.tsx": { ForkSubagentLinkChip: "SubagentLinkMark" },
    // The Sprints and Coordinators section icons.
    "bots/BotHeaderIcon.tsx": { BotHeaderIcon: "Icons" },
    // A sprint's starters, else upstream's line.
    "sprints/SprintEmptyConversation.tsx": { SprintEmptyConversationOr: "StarterCard" },
    "SidebarProviderUpdatesButton.tsx": {
      SidebarProviderUpdatesButton: "SidebarProviderUpdatesButtonView",
    },
    "music/MusicStrip.tsx": { SidebarMusicStrip: "MusicStripCardView" },
    "SidebarV2AutomationsHoverCard.tsx": {
      SidebarV2AutomationsHoverCard: "SidebarV2AutomationsHoverCardView",
    },
    // ForkWorkReportRow picks the row or the request card a report's thread needs.
    "threadLaunchCards/ForkThreadLaunchCards.tsx": {
      ForkThreadHookRow: "ForkThreadHookRowView",
      ForkWorkReportRow: "ForkThreadHookRowView",
      // The row's provider mark wearing the thread's status, read live.
      ThreadMark: "ForkThreadRowMark",
    },
    "threadLaunchCards/ForkMergeCard.tsx": {
      ForkMergeCard: "ForkMergeCardView",
      // A merge card's line and its Merge all, which the "needs you" card draws too.
      MergeCardLine: "ForkMergeCardLineView",
    },
    "threadLaunchCards/ForkNeedsYouCard.tsx": { ForkNeedsYouCard: "ForkMergeCardView" },
    // What waits, and whether its card is open.
    "nextSteps/ForkWaiting.tsx": {
      ForkWaitingChip: "ForkWaitingChipView",
      ForkWaitingCard: "ForkWaitingCardView",
    },
    // Send the step and place the card: under the agent's reply, or under a thread's row.
    "nextSteps/ForkNextSteps.tsx": {
      ForkNextStepsCard: "ForkNextStepsCardView",
      ForkReplyNextSteps: "ForkNextStepsCardView",
      ForkThreadNextSteps: "ForkNextStepsCardView",
    },
    "threadLaunchCards/ForkThreadRequestCard.tsx": {
      ForkThreadRequestCard: "ForkThreadQuestionCardView",
      ForkAnsweredRequestCard: "ForkAnsweredRequestCardView",
      // A request card's body, which the "needs you" card opens under its line.
      ThreadQuestion: "ForkThreadQuestionCardView",
      ThreadApproval: "ForkThreadApprovalCardView",
    },
    "threadLaunchCards/ForkThreadReadyToMerge.tsx": {
      ForkThreadReadyToMerge: "ForkThreadReadyToMergeView",
      // Holds Merge PR's sent state.
      ForkMergeRequestChip: "ForkMergeRequestChipView",
      MergeRequestChip: "ForkMergeRequestChipView",
      // One PR of a thread as the composer's chip, read live.
      ForkLinkPullRequestChip: "PullRequestChipControl",
    },
    "bots/BotThreadsPanel.tsx": { BotThreadsCloseButton: "StagePanelCloseButton" },
    "coordinator/CoordinatorDraftToggle.tsx": { CoordinatorDraftToggle: "CheckboxPill" },
    // Picks the fork's provider mark or upstream's ProviderInstanceIcon.
    "ForkThreadProviderMark.tsx": { ForkThreadProviderMark: "ForkProviderMark" },
    "ComposerPullRequestChip.tsx": { ThreadPullRequestChip: "PullRequestChipControl" },
    // ComposerModelPicker, drawn as Fork/Model picker.
    "scheduled/ScheduledTaskModelPicker.tsx": { ScheduledTaskModelPicker: "ModelPicker" },
    "sprints/SprintModelPicker.tsx": { SprintModelPicker: "ModelPicker" },
    // The rows' effort control and its menu, and a checklist row's box (Fork/Thread models).
    "effortMenu.tsx": { EffortValue: "ModelPicker", EffortMenu: "ModelPicker" },
    "modelRowControl.tsx": { ModelRowCheckbox: "ThreadModelMenu" },
    // The sidebar chrome's look on a primitive, Fork/Sidebar controls.
    "SidebarChromeButton.tsx": {
      SidebarChromeGroup: "SidebarControls",
      SidebarChromeRadioItem: "SidebarControls",
      SidebarChromeSubTrigger: "SidebarProfileMenuPopup",
    },
  }),
  ...b5Exempt("upstream wrapper", "an upstream control that draws the look, over fork state", {
    "ChangeLinkAccess.tsx": { ChangeLinkAccess: "Button", ChangeLinkAccessDialog: "Dialog" },
    "scheduled/ScheduledRunsTable.tsx": { ScheduledRunRows: "TableRow" },
    "SubagentRowHoverCardPopup.tsx": { SubagentRowHoverCardPopup: "ThreadHoverCardPopup" },
    "noeyLessZen.tsx": { NoeyLessZenRow: "SettingsRow" },
    "folderIcons/folderIcon.tsx": { CustomIconBadge: "Badge" },
    "SidebarV2SectionMarkRead.tsx": { SidebarV2MarkReadMenuItem: "MenuItem" },
    "ComposerModelPicker.tsx": { ComposerModelPicker: "ProviderModelPicker" },
    "DraftMachineChip.tsx": { DraftMachineChip: "BranchToolbarEnvironmentSelector" },
  }),
  ...b5Exempt("frame", "draws only the slots its storied callers fill", {
    "ForkQuestionCard.tsx": { ForkQuestionCard: "ComposerCards" },
    // The frame the storied sprint thread card draws in.
    "bots/BotThreadsPanel.tsx": { BotThreadsRowFrame: "BotThreadsCardView" },
  }),
  ...b5Exempt("part", "drawn only inside the storied card or row", {
    "ForkQuestionOption.tsx": { ForkQuestionOption: "ComposerCards" },
    "minimizedQuestion.tsx": { MinimizeQuestionButton: "ComposerCards" },
    // Also drawn in a conversation's thread row.
    "bots/BotThreadRowChips.tsx": { BotThreadRowChips: "BotThreadsCardView" },
    // The sidebar row's hover cell, pinned glyph and snooze menu, drawn in a sprint card's time slot too.
    "bots/BotThreadRowActions.tsx": { BotThreadRowTrailingView: "BotThreadsCardView" },
    "ThreadRowActionCell.tsx": {
      ThreadRowActionCell: "BotThreadsCardView",
      ThreadRowPinnedMark: "BotThreadsCardView",
    },
    "SidebarSnoozeMenuButton.tsx": { SnoozeMenuButton: "BotThreadsCardView" },
    // The project and model, the sidebar thread card's second line and a panel card's fallback.
    "SidebarV2ThreadCardSubtitle.tsx": { ThreadCardProjectModel: "SidebarV2ThreadCardSubtitle" },
  }),
];

/** B5 exemption kinds. Layout kinds (route page, page layout, section) may not hold atoms; a
    wrapper, frame or part names the storied component or story it draws in `wraps`; an upstream
    wrapper names the upstream export it wraps, which its file imports. design-lint checks all of
    it (rules/stories.mjs). */
export const B5_KINDS = [
  "route page",
  "page layout",
  "section",
  "provider",
  "backdrop",
  "wrapper",
  "upstream wrapper",
  "frame",
  "part",
];

/** B5 entries for components that are not atomic: `byFile` maps each file to its names, or to
    `{ name: wraps }` for the kinds that name what they draw. A name must match exactly. */
function b5Exempt(kind, reason, byFile) {
  return Object.entries(byFile).flatMap(([file, names]) =>
    (Array.isArray(names) ? names.map((name) => [name, undefined]) : Object.entries(names)).map(
      ([name, wraps]) => ({
        rule: "B5",
        file: `apps/web/src/custom/${file}`,
        name,
        kind,
        reason: `${kind}: ${reason}`,
        ...(wraps === undefined ? {} : { wraps }),
      }),
    ),
  );
}

/** Custom properties another library or the browser sets at runtime, so C3 cannot see them. */
export const RUNTIME_TOKEN_PREFIXES = [
  "--tw-", // Tailwind's per-utility plumbing
  // Base UI stamps these on positioners and popups as inline styles.
  "--anchor-",
  "--available-",
  "--transform-origin",
  "--popup-",
  "--positioner-",
  "--collapsible-",
  "--accordion-",
  "--active-tab-",
  "--scroll-area-",
  "--toast-",
  "--nested-dialogs",
];

/** The overrides vite.config.ts appends to `lint.overrides`, after the block that turns shadcn off. */
export const DESIGN_LINT_OVERRIDES = [
  {
    files: DESIGN_LINT_TSX_SCOPE,
    excludeFiles: NOT_IN_TESTS,
    rules: {
      "shadcn/no-raw-colors": "error",
      "shadcn/no-arbitrary-values": ["error", { allow: DESIGN_ARBITRARY_VALUE_ALLOW }],
      "shadcn/no-restyle": [
        "error",
        {
          allow: ["layout"],
          contracts: [
            {
              // CollapsibleTrigger has no styled counterpart; other triggers use render={<Button …/>}.
              pattern: "^CollapsibleTrigger$",
              allow: ["layout", "color", "typography", "spacing", "shape", "effects", "motion"],
            },
          ],
        },
      ],
    },
  },
  {
    files: DESIGN_LINT_CUSTOM_ONLY_SCOPE,
    excludeFiles: NOT_IN_TESTS,
    rules: {
      "t3code/no-hand-built-primitives": "error",
      "t3code/no-hand-built-status-marks": "error",
      "t3code/no-direct-icon-imports": "error",
    },
  },
  {
    // The shim itself, and the one module that draws status marks.
    files: ["apps/web/src/custom/icons/**"],
    rules: { "t3code/no-direct-icon-imports": "off", "t3code/no-hand-built-status-marks": "off" },
  },
  {
    files: ["apps/web/src/custom/SidebarV2StatusIndicator.tsx"],
    rules: { "t3code/no-hand-built-status-marks": "off" },
  },
];
