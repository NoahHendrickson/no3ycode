import {
  GitMergeIcon,
  GitPullRequestArrowIcon,
  GitPullRequestClosedIcon,
  GitPullRequestDraftIcon,
  LayersIcon,
  Link2Icon,
  Unlink2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import type { PullRequestState } from "@t3tools/contracts/pullRequest";
import { msg } from "gt-react";
import type { Unresolved } from "~/i18n/messages";

/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
import type { IconSvgElement } from "~/custom/icons/hugeiconsFill";
import { HugeGlyph, type LucideIcon } from "~/custom/icons/lucide-hugeicons";

const branchBolt: IconSvgElement = [
  ["circle", { cx: 5, cy: 5, r: 2.6, stroke: "currentColor", key: "top" }],
  ["circle", { cx: 5, cy: 19, r: 2.6, stroke: "currentColor", key: "bottom" }],
  ["path", { d: "M5 8v8", stroke: "currentColor", key: "branch" }],
  [
    "path",
    {
      d: "M19 2 10 13h5l-2 9 9-12h-5Z",
      fill: "currentColor",
      stroke: "currentColor",
      strokeWidth: 1,
      key: "bolt",
    },
  ],
];

const AutoMergeIcon: LucideIcon = ({ weight: _weight, ...props }) => (
  <HugeGlyph {...props} data={branchBolt} filled={false} data-fork-pr-auto-merge="" />
);
/* fork:end fork-thread-machine */

export const PullRequestGlyph = {
  /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
  autoMerge: AutoMergeIcon,
  /* fork:end fork-thread-machine */
  pullRequest: GitPullRequestArrowIcon,
  reopen: GitPullRequestArrowIcon,
  draft: GitPullRequestDraftIcon,
  closed: GitPullRequestClosedIcon,
  merged: GitMergeIcon,
  conflicting: TriangleAlertIcon,
  stack: LayersIcon,
  link: Link2Icon,
  unlink: Unlink2Icon,
} as const;

export type PullRequestGlyphIcon = (typeof PullRequestGlyph)[keyof typeof PullRequestGlyph];

export interface PullRequestStatePresentation {
  /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
  readonly mergeIntent?: "host" | "watch";
  /* fork:end fork-thread-machine */
  readonly label: string;
  readonly toneClassName: string;
  readonly Icon: PullRequestGlyphIcon;
}

export const PULL_REQUEST_STATE_PRESENTATION = {
  open: {
    label: msg({ context: "pull request state" })`Open`,
    /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme
       fork-pr-tone is the hook Inlet Black's charcoal surfaces remap PR tones on
       (theme.custom.inlet-black.css). */
    toneClassName: "text-emerald-600 dark:text-emerald-300/90 fork-pr-tone",
    /* fork:end fork-inlet-theme */
    Icon: PullRequestGlyph.pullRequest,
  },
  draft: {
    label: msg({ context: "pull request state" })`Draft`,
    toneClassName: "text-zinc-500 dark:text-zinc-400/80",
    Icon: PullRequestGlyph.draft,
  },
  closed: {
    label: msg({ context: "pull request state" })`Closed`,
    /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
    toneClassName: "text-red-600 dark:text-red-300/90 fork-pr-tone",
    /* fork:end fork-inlet-theme */
    Icon: PullRequestGlyph.closed,
  },
  merged: {
    label: msg({ context: "pull request state" })`Merged`,
    /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
    toneClassName: "text-violet-600 dark:text-violet-300/90 fork-pr-tone",
    /* fork:end fork-inlet-theme */
    Icon: PullRequestGlyph.merged,
  },
} as const satisfies Record<PullRequestState | "draft", Unresolved<PullRequestStatePresentation>>;
