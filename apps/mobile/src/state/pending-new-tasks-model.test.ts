import {
  CommandId,
  EnvironmentId,
  MessageId,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { describe, expect, it } from "vite-plus/test";

import {
  buildPendingNewTasks,
  type PendingDraftProjectDefaults,
  pendingDraftBranchNeedsRefs,
  resolvePendingDraftBranch,
} from "./pending-new-tasks-model";
import type { QueuedThreadMessage } from "./thread-outbox-model";
import type { ComposerDraft, ComposerDraftWorkspaceSelection } from "./use-composer-drafts";
/* fork:begin no3y-media-attachment-no-chip — see .fork/customizations.yaml#no3y-media-attachment-no-chip */
import type { DraftComposerFileAttachment } from "../lib/composerImages";
/* fork:end no3y-media-attachment-no-chip */

const projectCwd = "/repo";
const localDefault: PendingDraftProjectDefaults = {
  canChooseWorkspace: true,
  defaultMode: "local",
  defaultModeSettled: true,
};
const worktreeDefault: PendingDraftProjectDefaults = { ...localDefault, defaultMode: "worktree" };
const resolve = (
  input: Omit<Parameters<typeof resolvePendingDraftBranch>[0], "defaults" | "isGitRepo"> & {
    readonly defaults?: PendingDraftProjectDefaults;
  },
) => resolvePendingDraftBranch({ defaults: localDefault, isGitRepo: true, ...input });
const branches = [
  { name: "feature", current: true, isDefault: false },
  { name: "origin/main", current: false, isDefault: true, isRemote: true },
];

function draft(workspaceSelection?: ComposerDraftWorkspaceSelection): ComposerDraft {
  return {
    text: "unsent",
    attachments: [],
    project: {
      environmentId: EnvironmentId.make("env-1"),
      projectId: ProjectId.make("project-1"),
      createdAt: "2026-10-26T00:00:00.000Z",
    },
    ...(workspaceSelection ? { workspaceSelection } : {}),
  };
}

describe("resolvePendingDraftBranch", () => {
  it("shows the project's default for a draft that never picked a mode", () => {
    const untouched = draft();
    expect(pendingDraftBranchNeedsRefs(untouched, worktreeDefault)).toBe(true);
    expect(resolve({ draft: untouched, defaults: worktreeDefault, branches, projectCwd })).toBe(
      "origin/main",
    );
    // Until t3.json settles, the environment default may still be replaced.
    expect(
      resolve({
        draft: untouched,
        defaults: { ...worktreeDefault, defaultModeSettled: false },
        branches,
        projectCwd,
      }),
    ).toBeNull();
    // A local default starts on the checkout without naming a branch, as on main.
    expect(pendingDraftBranchNeedsRefs(untouched, localDefault)).toBe(false);
    expect(resolve({ draft: untouched, branches, projectCwd })).toBeNull();
  });
});

function queuedCreation(environmentId: string): QueuedThreadMessage {
  return {
    environmentId: EnvironmentId.make(environmentId),
    threadId: ThreadId.make(`thread-${environmentId}`),
    messageId: MessageId.make(`message-${environmentId}`),
    commandId: CommandId.make(`command-${environmentId}`),
    text: "Test",
    attachments: [],
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.6-sol" },
    creation: {
      projectId: ProjectId.make("project-1"),
      workspaceMode: "local",
      branch: null,
      worktreePath: null,
    },
    createdAt: "2026-11-10T01:10:00.000Z",
  };
}

describe("buildPendingNewTasks", () => {
  it("lists only creations the outbox is not sending yet", () => {
    const sending = EnvironmentId.make("sending");
    const syncing = EnvironmentId.make("syncing");
    const readOnly = EnvironmentId.make("read-only");
    const retrying = EnvironmentId.make("retrying");
    const held = EnvironmentId.make("held");
    const { modelSelection: _model, ...modelless } = queuedCreation("sending");
    const tasks = buildPendingNewTasks({
      queuedMessages: [
        ...["sending", "syncing", "read-only", "retrying", "held", "offline"].map(queuedCreation),
        { ...modelless, messageId: MessageId.make("message-modelless") },
      ],
      drafts: {},
      sendGate: {
        connectedEnvironmentIds: new Set([sending, syncing, readOnly, retrying, held]),
        operableEnvironmentIds: new Set([sending, syncing, retrying, held]),
        shellStatuses: new Map([
          [sending, "live"],
          [syncing, "synchronizing"],
          [readOnly, "live"],
          [retrying, "live"],
          [held, "live"],
        ]),
        retryingMessageIds: { [MessageId.make("message-retrying")]: true },
        heldMessageIds: { [MessageId.make("message-held")]: true },
      },
    });

    expect(tasks).toHaveLength(6);
    expect(new Set(tasks.map((task) => task.environmentId))).toEqual(
      new Set(["syncing", "read-only", "retrying", "held", "offline", "sending"]),
    );
  });

  // fork:begin no3y-media-attachment-no-chip — see .fork/customizations.yaml#no3y-media-attachment-no-chip
  // The fork titles an unsent attachment-only task as the server will, not by its count.
  it("titles an offline attachment-only creation as the server will", () => {
    const file = (id: string): DraftComposerFileAttachment => ({
      id,
      type: "file",
      name: `${id}.txt`,
      mimeType: "text/plain",
      sizeBytes: 1,
      fileUri: `file:///${id}.txt`,
    });
    const offline = (id: string, text: string, attachments: DraftComposerFileAttachment[]) => ({
      ...queuedCreation("offline"),
      messageId: MessageId.make(id),
      text,
      attachments,
    });
    const tasks = buildPendingNewTasks({
      queuedMessages: [
        offline("one", "", [file("a")]),
        offline("two", "", [file("a"), file("b")]),
        offline("text", "Fix the build", [file("a"), file("b")]),
      ],
      drafts: {},
      sendGate: {
        connectedEnvironmentIds: new Set(),
        operableEnvironmentIds: new Set(),
        shellStatuses: new Map(),
        retryingMessageIds: {},
        heldMessageIds: {},
      },
    });

    expect(new Map(tasks.map((task) => [task.key, task.title]))).toEqual(
      new Map([
        ["pending-task:one", "File: a.txt"],
        ["pending-task:two", "File: a.txt"],
        ["pending-task:text", "Fix the build"],
      ]),
    );
  });
  // fork:end no3y-media-attachment-no-chip
});
