import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { expect, it } from "@effect/vitest";
import { ProjectId, EventId, MessageId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type {
  OrchestrationV2Run,
  OrchestrationV2AppThread,
  OrchestrationV2Command,
} from "@t3tools/contracts/orchestrationV2";
import type { OrchestrationProjectShell } from "@t3tools/contracts/orchestrationProject";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import {
  FORK_COORDINATOR_TAG,
  FORK_DELEGATED_TASK_THREAD_PREFIX,
} from "@t3tools/shared/forkBotTags";
import * as GitManager from "../git/GitManager.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProjectSetupScriptRunner from "../project/ProjectSetupScriptRunner.ts";
import * as RepositoryIdentityResolver from "../project/RepositoryIdentityResolver.ts";
import * as PullRequestService from "../pullRequest/PullRequestService.ts";
import * as ServerActivation from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as TerminalManager from "../terminal/Manager.ts";
import * as PendingSettleScripts from "./PendingSettleScripts.ts";
import * as ProjectStore from "./ProjectStore.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ThreadSettlementService from "./ThreadSettlementService.ts";
const DAY_MS = 24 * 60 * 60 * 1_000;
const NOW = "2026-08-28T12:00:00.000Z";
const PROJECT_ID = ProjectId.make("settlement-project");

type AutoSettleCommand = Extract<OrchestrationV2Command, { readonly type: "thread.auto-settle" }>;
const project: OrchestrationProjectShell = {
  id: PROJECT_ID,
  title: PROJECT_ID,
  workspaceRoot: "/workspace/project",
  defaultModelSelection: null,
  scripts: [],
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: NOW,
};

const mergedPullRequest: GitManager.GitBranchPullRequest = {
  number: 42,
  title: "PR",
  url: "https://example.test/owner/repository/pull/42",
  baseRef: "main",
  headRef: "feature",
  state: "merged",
  repositoryKey: "example.test/owner/repository",
  updatedAt: NOW,
  closedAt: null,
  mergedAt: NOW,
};

const projectionStoreSql = ProjectionStore.layer.pipe(
  Layer.provide(NodeCrypto.layerDigest),
  Layer.provideMerge(SqlitePersistence.layerMemory),
);

const appThread = (
  id: string,
  settledOverride: OrchestrationV2AppThread["settledOverride"],
  worktreePath: string | null = null,
): OrchestrationV2AppThread => {
  const threadId = ThreadId.make(id);
  return {
    createdBy: "user",
    creationSource: "web",
    id: threadId,
    projectId: PROJECT_ID,
    title: id,
    providerInstanceId: ProviderInstanceId.make("codex"),
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath,
    activeProviderThreadId: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
    forkedFrom: null,
    createdAt: DateTime.makeUnsafe(NOW),
    updatedAt: DateTime.makeUnsafe(NOW),
    archivedAt: null,
    settledOverride,
    settledAt: settledOverride === "settled" ? DateTime.makeUnsafe(NOW) : null,
    lastVisitedAt: null,
    deletedAt: null,
  };
};

const sweep = Effect.fn("forkChildSettlement.sweep")(function* (
  autoSettleAfterDays: number | null,
) {
  const store = yield* ProjectionStore.ProjectionStoreV2;
  const read = yield* Deferred.make<void>();
  const commands: AutoSettleCommand[] = [];
  const dependencies = Layer.mergeAll(
    PendingSettleScripts.layer,
    Layer.mock(ProjectStore.ProjectStoreV2)({ listShells: () => Effect.succeed([project]) }),
    Layer.succeed(ProjectionStore.ProjectionStoreV2, {
      ...store,
      getSettlementCandidates: (id) =>
        store.getSettlementCandidates(id).pipe(Effect.tap(() => Deferred.succeed(read, undefined))),
    }),
    Layer.mock(Orchestrator.OrchestratorV2)({
      streamDomainEvents: Stream.never,
      dispatch: (command) => {
        if (command.type !== "thread.auto-settle") return Effect.die("Unexpected command");
        commands.push(command);
        return Effect.succeed({ sequence: 1, storedEvents: [] });
      },
    }),
    Layer.mock(TerminalManager.TerminalManager)({
      hasActiveSubprocess: () => Effect.succeed(false),
    }),
    Layer.mock(ProjectSetupScriptRunner.ProjectSetupScriptRunner)({}),
    Layer.mock(GitManager.GitManager)({
      branchPullRequest: () => Effect.succeed(mergedPullRequest),
    }),
    Layer.mock(PullRequestService.PullRequestService)({
      subscribeMerges: Effect.succeed(Stream.never),
      subscribeRefreshes: Stream.never,
      pollsChecks: () => false,
    }),
    Layer.mock(RepositoryIdentityResolver.RepositoryIdentityResolver)({
      resolve: () => Effect.succeed(null),
    }),
    ServerSettings.layerTest({
      sidebarAutoSettleAfterDays: autoSettleAfterDays,
      sidebarAutoSettleOnMerge: autoSettleAfterDays !== null,
    }),
    Layer.succeed(ServerActivation.ServerActivation, Effect.void),
    NodeCrypto.layer,
    FileSystem.layerNoop({ exists: () => Effect.succeed(true) }),
    Path.layer,
  );
  return yield* Effect.gen(function* () {
    const reactor = yield* ThreadSettlementService.make;
    yield* reactor.start();
    yield* Deferred.await(read);
    yield* reactor.drain;
    return commands;
  }).pipe(Effect.provide(dependencies));
});

it.effect.each([
  ["on", 2, [`${FORK_DELEGATED_TASK_THREAD_PREFIX}shared-stale`, "native-child"]],
  ["off", null, ["native-child"]],
] as const)(
  "a coordinator's delegate in its checkout settles like a sidebar thread (settings %s)",
  ([, autoSettleAfterDays, expected]) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(NOW));
      const store = yield* ProjectionStore.ProjectionStoreV2;
      const stale = DateTime.makeUnsafe(Date.parse(NOW) - 3 * DAY_MS);
      const parent = { ...appThread("coordinator", "settled"), tags: [FORK_COORDINATOR_TAG] };
      const child = (id: string, endedAt: DateTime.Utc, overrides = {}) => ({
        ...appThread(id, null),
        createdAt: endedAt,
        updatedAt: endedAt,
        lineage: {
          rootThreadId: parent.id,
          parentThreadId: parent.id,
          relationshipToParent: "subagent" as const,
        },
        ...overrides,
      });
      const children = [
        child(`${FORK_DELEGATED_TASK_THREAD_PREFIX}shared-fresh`, DateTime.makeUnsafe(NOW)),
        child(`${FORK_DELEGATED_TASK_THREAD_PREFIX}shared-stale`, stale),
        child(`${FORK_DELEGATED_TASK_THREAD_PREFIX}opted-out`, stale, {
          autoSettleDisabledAt: DateTime.makeUnsafe(NOW),
        }),
        child(`${FORK_DELEGATED_TASK_THREAD_PREFIX}own-checkout`, DateTime.makeUnsafe(NOW), {
          worktreePath: "/worktrees/own",
        }),
        // A native subagent keeps upstream's rule: it settles with its parent.
        child("native-child", DateTime.makeUnsafe(NOW)),
      ];
      for (const thread of [parent, ...children]) {
        yield* store.apply({
          type: "thread.created",
          id: EventId.make(`created:${thread.id}`),
          threadId: thread.id,
          occurredAt: thread.createdAt,
          payload: thread,
        });
      }
      for (const thread of children) {
        const run: OrchestrationV2Run = {
          id: RunId.make(`run:${thread.id}`),
          threadId: thread.id,
          ordinal: 1,
          providerInstanceId: parent.providerInstanceId,
          modelSelection: parent.modelSelection,
          providerThreadId: null,
          userMessageId: MessageId.make(`message:${thread.id}`),
          rootNodeId: null,
          activeAttemptId: null,
          status: "completed",
          requestedAt: thread.createdAt,
          startedAt: thread.createdAt,
          completedAt: thread.createdAt,
          checkpointId: null,
          contextHandoffId: null,
        };
        yield* store.apply({
          type: "run.created",
          id: EventId.make(`created:${run.id}`),
          threadId: thread.id,
          occurredAt: thread.createdAt,
          payload: run,
        });
      }

      const commands = yield* sweep(autoSettleAfterDays);
      expect(commands.map((command) => command.threadId).toSorted()).toEqual(
        [...expected].toSorted(),
      );
      const delegate = commands.find((command) => command.threadId !== "native-child");
      if (delegate !== undefined) expect(delegate.settledAt).toEqual(stale);
    }).pipe(Effect.provide(projectionStoreSql)),
);

it.effect(
  "a delegate can settle from the PR its parent watches without settling an unrelated sibling",
  () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse(NOW));
      const store = yield* ProjectionStore.ProjectionStoreV2;
      const at = DateTime.makeUnsafe(Date.parse(NOW) - DAY_MS);
      const parent = {
        ...appThread("owner", "settled"),
        pullRequests: [
          {
            host: "example.test",
            repository: "owner/repository",
            number: 42,
            url: "https://example.test/owner/repository/pull/42",
            source: "manual" as const,
            linkedAt: DateTime.formatIso(at),
            snapshot: null,
            stack: null,
          },
        ],
      };
      const child = {
        ...appThread(`${FORK_DELEGATED_TASK_THREAD_PREFIX}delegate`, null, "/worktrees/delegate"),
        branch: "feature",
        lineage: {
          rootThreadId: parent.id,
          parentThreadId: parent.id,
          relationshipToParent: "subagent" as const,
        },
      };
      for (const payload of [parent, child, { ...appThread("sibling", null), branch: "feature" }]) {
        yield* store.apply({
          type: "thread.created",
          id: EventId.make("created:" + payload.id),
          threadId: payload.id,
          occurredAt: at,
          payload: { ...payload, createdAt: at, updatedAt: at },
        });
      }
      expect((yield* sweep(2)).map((command) => command.threadId)).toEqual([child.id]);
    }).pipe(Effect.provide(projectionStoreSql)),
);
