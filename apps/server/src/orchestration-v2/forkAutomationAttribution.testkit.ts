import { assert } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ThreadLaunch from "./ThreadLaunchService.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";
import { CommandId, ScheduledTaskId } from "@t3tools/contracts/baseSchemas";
import { OrchestrationV2ThreadProjectionJson } from "@t3tools/contracts/orchestrationV2";
import * as Schema from "effect/Schema";
import * as Scheduler from "../scheduling/Scheduler.ts";
import * as ScheduledTasks from "../scheduledTasks/ScheduledTaskService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import * as SecretRequests from "../secrets/SecretRequests.ts";

const encodeThreadProjection = Schema.encodeEffect(OrchestrationV2ThreadProjectionJson);

export function checkAutomationAttribution(
  target: "existing" | "new" | "listed",
  createdBy: "user" | "agent",
  draft: ThreadLaunch.ThreadLaunchInput,
  workspaceRoot: string,
) {
  const { projectId, modelSelection } = draft;
  const layerScheduledTasks = ScheduledTasks.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Scheduler.layer,
        Layer.succeed(SecretRequests.SecretRequests, {
          answer: () => Effect.die("unused"),
          savedRef: () => Effect.die("unused"),
          consume: () => Effect.die("unused"),
          saveToFile: () => Effect.die("unused"),
          savePasted: () => Effect.die("unused"),
        }),
        ManagedPolicy.layerTest(),
      ),
    ),
  );
  return Effect.gen(function* () {
    const tasks = yield* ScheduledTasks.ScheduledTaskService;
    const launches = yield* ThreadLaunch.ThreadLaunchService;
    const projects = yield* ProjectService.ProjectService;
    const threads = yield* ThreadManagement.ThreadManagementService;
    // The launch fixture names the project; dispatching a run reads the stored one.
    yield* projects.create({
      commandId: CommandId.make("command:attribution-project"),
      projectId,
      title: "Project",
      workspaceRoot,
      defaultModelSelection: modelSelection,
    });
    const existing = target === "existing" ? yield* launches.launch(draft) : null;
    const { task } = yield* tasks.upsert({
      id: ScheduledTaskId.make("scheduled-task:attribution"),
      title: draft.title,
      prompt: "Audit performance and crashes.",
      enabled: false,
      schedule: { type: "interval", everyMs: 60_000 },
      projectId,
      threadId: existing?.threadId ?? null,
      workspaceStrategy: { type: "root" },
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      createdBy,
      creationSource: createdBy === "agent" ? "mcp" : "web",
      ...(target === "listed" ? { showInSidebar: true } : {}),
    });
    const result = yield* tasks.runNow({ id: task.id });
    assert.equal(result.task.lastRunStatus, "succeeded");
    const projectThreads = yield* threads.listProjectThreads({
      projectId,
      includeSubagents: false,
    });
    const thread =
      projectThreads.find((candidate) => candidate.id === existing?.threadId) ?? projectThreads[0];
    assert.isDefined(thread);
    assert.equal(result.threadId, thread.id);
    const projection = yield* threads.getThreadProjection(thread.id);
    const wire = yield* encodeThreadProjection(projection);
    assert.equal(wire.messages[0]?.text, task.prompt);
    assert.equal(wire.messages[0]?.scheduledTaskId, task.id);
    assert.equal(wire.messages[0]?.createdBy, createdBy);
    const turnItem = wire.turnItems.find(
      (item): item is Extract<typeof item, { type: "user_message" }> =>
        item.type === "user_message",
    );
    assert.equal(turnItem?.text, task.prompt);
    assert.equal(turnItem?.scheduledTaskId, task.id);
    /* fork:begin fork-scheduled-runs-off-sidebar — see .fork/customizations.yaml#fork-scheduled-runs-off-sidebar */
    // Only a thread the task launched carries its id; a bound thread stays the user's.
    const launchedBy = target === "new" ? task.id : undefined;
    assert.equal((yield* threads.getThreadShell(thread.id))?.scheduledTaskId, launchedBy);
    assert.equal(projection.thread.scheduledTaskId, launchedBy);
    /* fork:end fork-scheduled-runs-off-sidebar */
  }).pipe(Effect.provide(layerScheduledTasks));
}
