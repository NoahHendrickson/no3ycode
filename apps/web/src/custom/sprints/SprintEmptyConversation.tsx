/**
 * A sprint's empty conversation — see `.fork/customizations.yaml#fork-sprints`. A few ways to
 * start, in the split agent's starter card; a row writes its prompt into the composer draft and
 * never sends it.
 */
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { isSprintThread } from "@t3tools/client-runtime/fork-sprint-threads";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ReactNode } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { useQuietThreadShell } from "~/state/entities";

import { ActivityIcon, SearchIcon, TargetIcon } from "../icons/lucide-hugeicons";
import { StarterCard } from "../StarterCard";

const SPRINT_STARTERS = [
  {
    key: "plan",
    label: "Plan this project from its goal",
    Icon: TargetIcon,
    prompt:
      "Plan this project from the goal in PLAN.md: write its phases and what you would start first, then check with me before starting any threads.",
  },
  {
    key: "explore",
    label: "Explore the folder and suggest what to work on",
    Icon: SearchIcon,
    prompt:
      "Start a thread that explores this project’s folders and saves a short report to the library of what this project should work on. When it reports, suggest a plan from it.",
  },
  {
    key: "status",
    label: "What's the status of everything?",
    Icon: ActivityIcon,
    prompt: "What's the status of everything?",
  },
] as const;

function SprintEmptyConversation(props: { readonly sprintRef: ScopedThreadRef }) {
  const write = (prompt: string) => {
    const store = useComposerDraftStore.getState();
    const written = store.getComposerDraft(props.sprintRef)?.prompt ?? "";
    if (written.includes(prompt)) return;
    store.setPrompt(props.sprintRef, written.trim() === "" ? prompt : `${written}\n\n${prompt}`);
  };
  return (
    <div className="flex w-full justify-center px-4" data-testid="sprint-empty-conversation">
      <StarterCard starters={SPRINT_STARTERS} onPick={write} />
    </div>
  );
}

/** The empty conversation's slot: a sprint's starters, and `fallback` for every other thread. */
export function SprintEmptyConversationOr(props: {
  readonly threadKey: string;
  readonly fallback: ReactNode;
}) {
  const threadRef = parseScopedThreadKey(props.threadKey);
  const shell = useQuietThreadShell(threadRef);
  if (shell !== null && threadRef !== null && isSprintThread(shell.source)) {
    return <SprintEmptyConversation sprintRef={threadRef} />;
  }
  return props.fallback;
}
