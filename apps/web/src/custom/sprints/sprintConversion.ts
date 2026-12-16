import {
  sprintFolderPath,
  SPRINT_MEMORY_FILE,
  SPRINT_PLAN_FILE,
} from "@t3tools/client-runtime/fork-sprint-threads";
import { FORK_BOT_CREW_FILE, canForkStartSprint } from "@t3tools/shared/forkBotTags";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { botFolderName } from "../bots/botThreads";
import { Atom } from "effect/reactivity";
import type {
  ForkCreateSprintInput,
  ThreadId,
  ForkSprintDraft,
  ModelSelection,
  OrchestrationV2ThreadShell,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { sprintPlan, sprintSeedFiles } from "./sprintSeedFiles";

export const sprintConversion = Atom.make<ScopedThreadRef | null>(null).pipe(Atom.keepAlive);

export function canDraftSprint(thread: OrchestrationV2ThreadShell) {
  return (
    canForkStartSprint(thread) &&
    !thread.activeRunId &&
    !thread.pendingRuntimeRequest &&
    !["preparing", "queued", "starting", "running", "waiting"].includes(thread.status)
  );
}

export function sprintDraftFiles(draft: ForkSprintDraft, model: ModelSelection | null) {
  const lines = (items: readonly string[]) => items.map((item) => `- ${item}\n`).join("");
  const phases = [
    ...draft.done.map((item) => `- [x] ${item}`),
    ...draft.open.map((item) => `- [ ] ${item}`),
  ];
  return {
    [FORK_BOT_CREW_FILE]: "# Instructions\n\n" + lines(draft.crew),
    [SPRINT_MEMORY_FILE]: "# Memory\n\n" + lines(draft.memory),
    [SPRINT_PLAN_FILE]: sprintPlan(
      draft.goal,
      model,
      phases.join("\n") || "Nothing yet.",
      draft.open[0] ?? "Nothing yet.",
    ),
  };
}

export function sprintConversionInput(
  threadId: ThreadId,
  project: Pick<EnvironmentProject, "id" | "title" | "workspaceRoot">,
  root: string,
  title: string,
  draft: { readonly revision: string; readonly files: ReturnType<typeof sprintDraftFiles> },
): ForkCreateSprintInput {
  const folder = botFolderName(title, threadId);
  return {
    threadId,
    projectId: project.id,
    folder,
    title,
    revision: draft.revision,
    files: sprintSeedFiles({
      name: title,
      threadId,
      projectId: project.id,
      projectTitle: project.title,
      projectRoot: project.workspaceRoot,
      folderPath: sprintFolderPath(root, folder),
      notes: draft.files,
      otherProjects: [],
      today: new Date().toISOString().slice(0, 10),
    }),
  };
}
