import type {
  ForkSprintDraft,
  ThreadId,
  RunId,
  OrchestrationV2AppThread,
  OrchestrationV2Run,
} from "@t3tools/contracts";
import { canForkStartSprint } from "@t3tools/shared/forkBotTags";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { ManagedProjectFolders } from "./ManagedProjectFolders.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import { threadHasUnfinishedWork } from "../orchestration-v2/Orchestrator.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import { forkInheritedRunOrdinals } from "../orchestration-v2/ProjectionStore.ts";
import * as ProjectService from "./ProjectService.ts";
import { ThreadWorkspaceError } from "./ThreadWorkspaceService.ts";
import {
  sprintChunks,
  sprintEntries,
  sprintPrompt,
  sprintRevision,
  verifiedSprintDraft,
} from "./forkSprintDraft.ts";

export class ForkSprintDraftService extends Context.Service<
  ForkSprintDraftService,
  {
    readonly draft: (
      threadId: ThreadId,
    ) => Effect.Effect<{ draft: ForkSprintDraft; revision: string }, ThreadWorkspaceError>;
  }
>()("t3/project/ForkSprintDraftService") {}

const cancelledBeforeStart = (run: OrchestrationV2Run) =>
  run.status === "cancelled" && run.startedAt === null;

const make = Effect.gen(function* () {
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const projects = yield* ProjectService.ProjectService;
  const fileSystem = yield* FileSystem.FileSystem;
  const fail = (reason: string) => (cause: unknown) => new ThreadWorkspaceError({ reason, cause });
  const folders = yield* ManagedProjectFolders;
  const generation = yield* TextGeneration.TextGeneration;
  const inheritedEntries = Effect.fn("ForkSprintDraftService.inheritedEntries")(function* (
    thread: OrchestrationV2AppThread,
  ) {
    const segments: ReturnType<typeof sprintEntries>[] = [];
    const seen = new Set([thread.id]);
    let current = thread;
    while (
      current.forkedFrom?.type === "run" &&
      current.lineage.sideChat !== true &&
      !seen.has(current.forkedFrom.threadId)
    ) {
      const { threadId, runId } = current.forkedFrom;
      seen.add(threadId);
      const source = yield* threads
        .getThreadRecords(threadId, ["messages", "runs", "turnItems"], {
          messageRoles: ["user", "assistant"],
          turnItemTypes: ["compaction"],
        })
        .pipe(Effect.mapError(fail("Could not read the conversation.")));
      const ordinals = forkInheritedRunOrdinals(
        source.runs.filter((run) => !cancelledBeforeStart(run)),
        current.createdAt,
      );
      const limit = ordinals.get(runId);
      if (limit === undefined)
        return yield* new ThreadWorkspaceError({ reason: "Could not read inherited history." });
      const inherited = (row: { runId: RunId | null }) =>
        row.runId === null
          ? source.thread.historyOrigin === "v1_import"
          : (ordinals.get(row.runId) ?? Infinity) <= limit;
      segments.push(
        sprintEntries(source.messages.filter(inherited), source.turnItems.filter(inherited)),
      );
      current = source.thread;
    }
    return segments.reverse().flat();
  });
  const draftSprint: ForkSprintDraftService["Service"]["draft"] = Effect.fn(
    "ForkSprintDraftService.draft",
  )(function* (threadId) {
    const current = yield* threads
      .getThreadRecords(threadId, ["runs", "runtimeRequests", "messages", "turnItems"], {
        messageRoles: ["user", "assistant"],
        turnItemTypes: ["compaction"],
      })
      .pipe(Effect.mapError(fail("Could not read the conversation.")));
    const { thread } = current;
    if (!canForkStartSprint(thread) || threadHasUnfinishedWork(current))
      return yield* new ThreadWorkspaceError({ reason: "Choose an idle regular thread." });
    const project = yield* projects
      .getById(thread.projectId)
      .pipe(Effect.mapError(fail("Could not read the folder.")));
    if (
      Option.isNone(project) ||
      project.value.archivedAt != null ||
      project.value.deletedAt != null
    )
      return yield* new ThreadWorkspaceError({ reason: "The folder is unavailable." });
    if (yield* folders.isScratchProject(thread.projectId))
      return yield* new ThreadWorkspaceError({ reason: "Move this thread to a folder first." });
    const isDirectory = (path: string) =>
      fileSystem.stat(path).pipe(
        Effect.map((info) => info.type === "Directory"),
        Effect.orElseSucceed(() => false),
      );
    const cwd = (yield* isDirectory(project.value.workspaceRoot))
      ? project.value.workspaceRoot
      : thread.worktreePath && (yield* isDirectory(thread.worktreePath))
        ? thread.worktreePath
        : null;
    if (!cwd)
      return yield* new ThreadWorkspaceError({ reason: "The folder is missing on this machine." });
    const excluded = new Set(
      current.runs
        .filter((r) => r.status === "rolled_back" || cancelledBeforeStart(r))
        .map((r) => r.id),
    );
    const entries = (yield* inheritedEntries(thread)).concat(
      sprintEntries(
        current.messages.filter((m) => !m.runId || !excluded.has(m.runId)),
        current.turnItems.filter((i) => !i.runId || !excluded.has(i.runId)),
      ),
    );
    const ownerMessages = entries.filter((e) => e.source === "owner").map((e) => e.text);
    let draft: ForkSprintDraft | undefined;
    for (const chunk of sprintChunks(entries)) {
      const result = yield* generation
        .generateSprintDraft({
          cwd,
          projectId: thread.projectId,
          modelSelection: thread.modelSelection,
          prompt: sprintPrompt(chunk, draft),
        })
        .pipe(
          Effect.timeout("2 minutes"),
          Effect.mapError(
            fail(
              "Could not draft with this thread’s model. Check its availability or select another model in the thread.",
            ),
          ),
        );
      draft = verifiedSprintDraft(result, ownerMessages);
    }
    if (!draft?.goal)
      return yield* new ThreadWorkspaceError({
        reason: "The conversation has no project goal yet.",
      });
    return { draft, revision: sprintRevision(thread, current.runs) };
  });
  return ForkSprintDraftService.of({ draft: draftSprint });
});
export const layer = Layer.effect(ForkSprintDraftService, make);
