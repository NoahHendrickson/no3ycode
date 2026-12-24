import { describe, expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import { taskToDraft } from "../components/settings/scheduledTasksSettings.logic";
import { scheduledTaskModelWithOptions } from "../custom/scheduled/scheduledTaskModel.logic";

const decodeTask = Schema.decodeSync(ScheduledTask);
const saved = Schema.decodeSync(ModelSelection)({
  instanceId: "codex",
  model: "gpt-5.4",
  options: [
    { id: "reasoningEffort", value: "high" },
    { id: "serviceTier", value: "priority" },
  ],
});

// The draft holds upstream's one modelSelection; the fork's picker edits its options.
describe("fork guard: scheduled task effort", () => {
  it("round-trips edited effort through the persisted task and editor draft", () => {
    const edited = scheduledTaskModelWithOptions(saved, [
      { id: "reasoningEffort", value: "low" },
      { id: "serviceTier", value: "priority" },
    ]);
    const task = decodeTask({
      id: "scheduled-task:effort",
      title: "Review PRs",
      prompt: "Review for bugs",
      enabled: true,
      schedule: { type: "interval", everyMs: 3600000 },
      projectId: "project",
      threadId: null,
      workspaceStrategy: { type: "root" },
      modelSelection: edited,
      runtimeMode: "full-access",
      interactionMode: "default",
      createdBy: "user",
      creationSource: "web",
      createdAt: "2026-10-12T00:00:00.000Z",
      updatedAt: "2026-10-12T00:00:00.000Z",
      nextRunAt: null,
      lastRunAt: null,
      lastRunStatus: "never",
      lastRunError: null,
      runCount: 0,
    });
    expect(taskToDraft(task).modelSelection).toEqual({
      ...saved,
      options: [
        { id: "reasoningEffort", value: "low" },
        { id: "serviceTier", value: "priority" },
      ],
    });
  });

  it("clears effort without restoring the previous saved value", () => {
    expect(scheduledTaskModelWithOptions(saved, undefined)).toEqual({
      instanceId: "codex",
      model: "gpt-5.4",
    });
  });
});
