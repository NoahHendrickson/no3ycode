/**
 * Fork lint overrides and warning budgets for rules introduced after the fork.
 * Fork UI can restyle primitives. Deferred compiler and style rules still warn,
 * and lint-owned.mjs prevents their counts from rising above the baselines below.
 */

/** Fork-owned paths where the rules below warn instead of erroring. */
const DEFERRED_LINT_SCOPE = [
  "apps/web/src/custom/**",
  "apps/web/src/overrides/**",
  "apps/web/src/__fork_guards__/**",
  // The fork owns this file's Sidebar() body, which still memoizes by hand.
  "apps/web/src/components/Sidebar.tsx",
  "apps/web/src/components/sidebar/SidebarChrome.tsx",
  // Fork-owned code outside apps/web/src, deferred alongside it since the 2026-10-28 sync.
  ".fork/**",
  "apps/web/fork/**",
  "apps/desktop/src/fork/**",
  "apps/desktop/src/preview/DesignSource*.ts",
  "apps/desktop/src/app/Desktop*Fork*.test.ts",
  "apps/server/src/**/fork*.ts",
  "apps/server/src/git/resolveBootstrapThreadBranch.ts",
  "apps/server/src/scheduledTasks/githubPrTrigger.ts",
  "packages/contracts/src/scheduledTaskRuns.ts",
  "packages/shared/src/forkDesignProps.ts",
];

/** `[oxlint plugin/rule, baseline]` — the baseline is the most warnings allowed. */
export const DEFERRED_LINT_RULES = [
  ["react/exhaustive-effect-dependencies", 3],
  // Sidebar.tsx's context-menu callbacks list upstream's regenerateThreadTitle (2026-11-13 sync).
  ["react/memo-dependencies", 11],
  ["react/refs", 13],
  ["react/set-state-in-effect", 4],
  // +2 in the 2026-11-22 sync: Sidebar.tsx's route-departure callbacks for upstream's settle fix.
  ["t3code/no-manual-memo", 122],
  ["t3code/no-outset-state-indicators", 4],
  // Section dividers in the vendored design-mode engine, kept verbatim for re-syncs.
  ["t3code/no-low-value-comments", 786],
  ["t3code/no-raw-resize-observer", 3],
  // Upstream rules new in the 2026-10-28 sync; fork code predates them.
  ["react/preserve-manual-memoization", 1],
  ["t3code/no-em-dash-copy", 86],
  ["t3code/no-unreasoned-state-sync", 30],
  ["t3code/require-disposable-render", 13],
  ["t3code/no-frame-waits-in-browser-tests", 1],
  // Upstream translated the app in the 2026-11-22 sync; fork copy stays English (fork-i18n-catalog).
  // +11 for fork-typography-settings: the font presets, their aria label and the two size rows.
  // +3 for the draft project picker: its search and pin labels.
  // +98 for fork-sprints, fork-thread-launch-cards and fork-coordinator-threads: menus, panels, cards.
  ["t3code/no-untranslated-copy", 892], // -6: the sidebar row's snooze menu, hover cell and pin moved to custom/ (fork-sprints).
];

export const FORK_LINT_OVERRIDES = [
  {
    // Fork-owned files restyle upstream primitives by design (pinned class
    // lists in .fork/customizations.yaml, fork-* classes in theme.custom.css),
    // so `@shadcn/lint` stays on only for upstream code. Fork lines inside
    // upstream files use `oxlint-disable-next-line` instead.
    files: [
      "apps/web/src/custom/**",
      "apps/web/src/overrides/**",
      "apps/web/src/__fork_guards__/**",
    ],
    rules: {
      "shadcn/no-restyle": "off",
      "shadcn/no-arbitrary-values": "off",
      "shadcn/require-static-classes": "off",
      "shadcn/no-unknown-classes": "off",
      "shadcn/no-raw-colors": "off",
    },
  },
  {
    files: DEFERRED_LINT_SCOPE,
    rules: Object.fromEntries(DEFERRED_LINT_RULES.map(([rule]) => [rule, "warn"])),
  },
];
