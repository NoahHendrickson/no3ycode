import { EnvironmentId, MessageId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { ImageContextRecord } from "@t3tools/contracts/composerContext";
import {
  environmentContextRecord,
  toKindScopedComposerContextId,
} from "@t3tools/shared/composerContextReferences";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  environmentContextReference,
  responseContextRecord,
  responseContextReference,
} from "~/lib/composerContextRecords";
import { formatInlineContextReference } from "@t3tools/client-runtime/composer-editor/inline-context-references";
import {
  MAX_STASH_ENTRIES,
  usePromptStashStore,
  writePromptStashStorageForTest,
} from "~/promptStashStore";
import {
  moveQueuedRunToStash,
  queuedRunStashBlockReason,
  queuedRunStashContent,
} from "./stashQueuedRun";

describe("queuedRunStashContent", () => {
  it("moves the reply chip to a record, keeps image chips on their composer id, and keeps a trailing chip parseable", () => {
    const reply = responseContextRecord({
      citation: {
        version: 1,
        environmentId: EnvironmentId.make("environment-1"),
        threadId: ThreadId.make("thread-1"),
        messageId: MessageId.make("message-1"),
        text: "Done.",
        start: 0,
        end: 5,
        prefix: "",
        suffix: "",
      },
      itemId: TurnItemId.make("item-1"),
      subagents: [],
    });
    const machine = environmentContextRecord(EnvironmentId.make("environment-2"), "Mac");
    const orphan = environmentContextRecord(EnvironmentId.make("environment-3"), "Box");
    const machineChip = formatInlineContextReference(environmentContextReference(machine));
    const image: ImageContextRecord = {
      version: 1,
      kind: "image",
      contextId: toKindScopedComposerContextId("image", "composer-image-1"),
      label: "shot.png",
      attachmentId: "thread-1-attachment-1",
      name: "shot.png",
      mimeType: "image/png",
      sizeBytes: 10,
    };
    const imageChip = formatInlineContextReference({
      kind: "image",
      contextId: image.contextId,
      label: image.label,
    });
    const text = `${formatInlineContextReference(responseContextReference(reply))} See ${imageChip} and run it on ${machineChip}`;

    expect(queuedRunStashContent({ text, records: [reply, machine, orphan, image] })).toEqual({
      prompt: `See ${imageChip} and run it on ${machineChip} `,
      records: [reply, machine],
      imageIdByAttachmentId: new Map([["thread-1-attachment-1", "composer-image-1"]]),
    });
  });
});

describe("queuedRunStashBlockReason", () => {
  it("keeps a message with design changes queued", () => {
    expect(
      queuedRunStashBlockReason({
        text: "Tweak it\n\n<design_change_request>\nMake the button blue\n</design_change_request>",
        attachments: [],
        guest: false,
      }),
    ).toBe("Messages with design changes cannot be stashed");
  });
});

describe("moveQueuedRunToStash", () => {
  const image = {
    type: "image" as const,
    id: "thread-1-image-1",
    name: "shot.png",
    mimeType: "image/png",
    sizeBytes: 10,
  };

  it.each([
    {
      name: "restores the stash when the run cannot be removed",
      stored: MAX_STASH_ENTRIES - 1,
      attachments: [],
      cancelled: false,
      expected: { _tag: "CancelFailed" },
      cancelCalls: 1,
    },
    {
      name: "keeps a full stash and the queued run as they are",
      stored: MAX_STASH_ENTRIES,
      attachments: [],
      cancelled: true,
      expected: { _tag: "StashFull" },
      cancelCalls: 0,
    },
    {
      name: "keeps the run queued when an image cannot be saved",
      stored: MAX_STASH_ENTRIES,
      attachments: [image],
      cancelled: true,
      expected: { _tag: "ImagesFailed", imageNames: ["shot.png"] },
      cancelCalls: 0,
    },
  ])("$name", async ({ stored, attachments, cancelled, expected, cancelCalls }) => {
    const entries = Array.from({ length: stored }, (_, index) => ({
      id: `entry-${index}`,
      createdAt: "2026-11-16T00:00:00.000Z",
      prompt: `prompt ${index}`,
      attachments: [],
      droppedImageNames: [],
    }));
    writePromptStashStorageForTest(JSON.stringify({ version: 2, state: { entries } }));
    const cancel = vi.fn(() => Promise.resolve(cancelled));

    const outcome = await moveQueuedRunToStash({
      text: "queued",
      records: [],
      attachments,
      loadImage: () => Promise.reject(new Error("connection dropped")),
      cancel,
    });

    expect(outcome).toEqual(expected);
    expect(cancel).toHaveBeenCalledTimes(cancelCalls);
    expect(usePromptStashStore.getState().entries.map((entry) => entry.id)).toEqual(
      entries.map((entry) => entry.id),
    );
  });
});
