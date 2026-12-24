/** The thread's next step, ruled or learned, as a pill above the composer; a click sends it. See
    `.fork/customizations.yaml#fork-composer-next-step`. */
import type { HabitSuggestion } from "@t3tools/client-runtime/fork-composer-habits";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import { memo } from "react";

import { ComposerControl } from "~/components/chat/ComposerControl";
import {
  type ComposerThreadTarget,
  composerDraftHasUserContent,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { useEnvironmentQuery } from "~/state/query";
import { vcsEnvironment } from "~/state/vcs";

import {
  lastOwnerPrompt,
  pickComposerNextStep,
  type PickedComposerNextStep,
} from "@t3tools/client-runtime/fork-composer-next-step";
import { forgetComposerHabit, useComposerHabitSuggestion } from "./composerHabits";
import { resolveThreadOwnedCurrentPullRequestLink } from "@t3tools/client-runtime/fork-owned-pull-requests";
import { useThreadAutoMerge } from "./threadAutoMerge";
import {
  GitMergeIcon,
  GitPullRequestArrowIcon,
  EyeIcon,
  RocketIcon,
  SparklesIcon,
  XIcon,
} from "./icons/lucide-hugeicons";

const KIND_ICON: Record<PickedComposerNextStep["kind"], typeof EyeIcon> = {
  "open-pr": GitPullRequestArrowIcon,
  babysit: EyeIcon,
  merge: GitMergeIcon,
  release: RocketIcon,
  learned: SparklesIcon,
};

export const ComposerNextStepPill = memo(function ComposerNextStepPill(props: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  /** ChatView's git-status cwd, null when the checkout is on another branch than the thread. */
  readonly cwd: string | null;
  readonly branch: string | null;
  /** The latest run completed and nothing waits on the owner. */
  readonly settled: boolean;
  readonly pullRequests: ReadonlyArray<ThreadPullRequestLink>;
  readonly messages: ThreadStructure["messages"] | null;
  readonly draftTarget: ComposerThreadTarget;
  readonly onSend: (prompt: string) => void;
}) {
  // The PR chip beside it reads this same status, so the two resolve the thread's PR alike.
  const status = useEnvironmentQuery(
    props.cwd === null
      ? null
      : vcsEnvironment.status({ environmentId: props.environmentId, input: { cwd: props.cwd } }),
  ).data;
  // A click sends at once, so it waits for an empty composer rather than racing what's written.
  const draftHasContent = useComposerDraftStore((store) =>
    composerDraftHasUserContent(store.getComposerDraft(props.draftTarget)),
  );
  const previous = props.messages === null ? null : lastOwnerPrompt(props.messages);
  const habit = useComposerHabitSuggestion(previous);
  // The link pickComposerNextStep reads, so Merge holds for the PR its rule is about.
  const autoMerge = useThreadAutoMerge(
    props.environmentId,
    props.projectId,
    resolveThreadOwnedCurrentPullRequestLink({
      pullRequests: props.pullRequests,
      branch: props.branch,
    }),
  );
  if (!props.settled || draftHasContent || props.messages === null) return null;
  const step = pickComposerNextStep({
    lastOwnerPrompt: previous,
    links: props.pullRequests,
    branch: props.branch,
    branchPullRequest: null,
    gitStatus: status ?? null,
    habit,
    autoMergeEnabled: autoMerge === "unknown" ? null : autoMerge !== null,
  });
  if (step === null) return null;
  return (
    <ComposerNextStepPillView step={step} onSend={props.onSend} onForget={forgetComposerHabit} />
  );
});

/** @public — the pill as drawn, for a picked step; Storybook renders it on its own. */
export function ComposerNextStepPillView(props: {
  readonly step: PickedComposerNextStep;
  readonly onSend: (prompt: string) => void;
  /** Stops suggesting a learned step. */
  readonly onForget: (habit: HabitSuggestion) => void;
}) {
  const { step } = props;
  const Icon = KIND_ICON[step.kind];
  const { habit: learned } = step;
  if (learned === null) {
    return (
      <ComposerControl
        size="xs"
        data-fork-composer-status-chip="next-step"
        data-fork-next-step={step.kind}
        title={`Send "${step.prompt}"`}
        onClick={() => props.onSend(step.prompt)}
      >
        <Icon aria-hidden />
        {step.label}
      </ComposerControl>
    );
  }
  return (
    <span
      data-fork-composer-status-chip="learned-step"
      className="inline-flex min-w-0 items-center"
    >
      <ComposerControl
        size="xs"
        data-fork-status-chip-main=""
        title={`You usually send this next. Send "${step.prompt}"`}
        onClick={() => props.onSend(step.prompt)}
      >
        <Icon aria-hidden />
        <span className="max-w-64 truncate">{step.label}</span>
      </ComposerControl>
      <ComposerControl
        size="xs"
        data-fork-status-chip-stop=""
        aria-label="Stop suggesting this"
        title="Stop suggesting this"
        onClick={() => props.onForget(learned)}
      >
        <XIcon aria-hidden />
      </ComposerControl>
    </span>
  );
}
