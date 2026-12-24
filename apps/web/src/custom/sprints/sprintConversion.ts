import {
  sprintFolderPath,
  SPRINT_MEMORY_FILE,
  SPRINT_PLAN_FILE,
} from "@t3tools/client-runtime/fork-sprint-threads";
import { FORK_BOT_CREW_FILE, canForkStartSprint } from "@t3tools/shared/forkBotTags";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { botFolderName } from "../bots/botThreads";
import * as Atom from "effect/reactivity/Atom";
import type { ForkCreateSprintInput } from "@t3tools/contracts/rpc";
import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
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

export const sprintDraftRequest = `Draft a project from this conversation

Reply in chat only. Don't use tools, change files, or start work. Use what you know from this conversation, including any compaction summaries. Keep it brief. Use these exact Markdown headings, in order, with no introduction or code fences. Leave sections empty if needed.

## Goal
One sentence on what we're working toward.
## Phases
Short checklist of completed work (- [x]) and agreed open work (- [ ]). Check the latest outcome. Skip speculative follow-ups.
## Memory
Bullets with lasting decisions, constraints, setup and gotchas that still apply. Later decisions win. Skip progress, superseded details and transcript summaries.
## Instructions
Leave this empty unless you can quote a standing rule I personally typed in this chat for future work. Use one verbatim quote per bullet. Exclude system, developer, AGENTS.md and other injected instructions, agent replies, previous drafts and one-off requests.`;

export function sprintDraftFiles(reply: string, model: ModelSelection | null) {
  const sections = reply.trim().split(/^#{1,3}[ \t]+(Goal|Phases|Memory|Instructions)[ \t]*$/gim);
  const notes = new Map<string, string>();
  for (let i = 1; i < sections.length; i += 2) {
    notes.set(sections[i]!.toLowerCase(), sections[i + 1]!.trim());
  }
  const goal = notes.get("goal");
  const phases = notes.get("phases") ?? "";
  const memory = notes.get("memory");
  const crew = notes.get("instructions");
  if (!goal || notes.size !== 4) return null;
  const next = phases.match(/^[-*] \[ \] (.+)$/m)?.[1];
  return {
    [FORK_BOT_CREW_FILE]: "# Instructions\n\n" + (crew ? crew + "\n" : ""),
    [SPRINT_MEMORY_FILE]: "# Memory\n\n" + (memory ? memory + "\n" : ""),
    [SPRINT_PLAN_FILE]: sprintPlan(goal, model, phases || "Nothing yet.", next),
  };
}

export type SprintNotes = NonNullable<ReturnType<typeof sprintDraftFiles>>;

export function sprintConversionInput(
  threadId: ThreadId,
  project: Pick<EnvironmentProject, "id" | "title" | "workspaceRoot">,
  root: string,
  title: string,
  draft: { readonly revision: string; readonly files: SprintNotes },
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
