import { msg, useMessages } from "gt-react";
import { composerFileLinksToPlainText } from "@t3tools/shared/composerInlineTokens";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { forkQueuedRunCanSend } from "@t3tools/client-runtime/fork-queued-run-send";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { deriveThreadQueueWorkflowState } from "@t3tools/client-runtime/state/thread-workflows";
import { messageSenderReference } from "@t3tools/client-runtime/thread-origin";
import { resolveUserMessagePresentation } from "@t3tools/client-runtime/user-message";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import type { ChatAttachment as ContractChatAttachment } from "@t3tools/contracts/chatAttachment";
import type { EnvironmentId, RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2ThreadReference } from "@t3tools/contracts/orchestrationV2";
import type { KeybindingShortcut } from "@t3tools/contracts/keybindings";
import { trimMessageText } from "@t3tools/shared/model";
import {
  ArrowUpIcon,
  ChevronDownIcon,
  Clock3Icon,
  GripVerticalIcon,
} from "./icons/lucide-hugeicons";
import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";

import { forkUnacknowledgedQueuedMessages } from "./forkQueuedItems";
import {
  ComposerCardIconButton,
  ComposerCardRemoveButton,
  ComposerCardTitle,
} from "./ComposerCardParts";
import { InboxDownloadIcon, PencilEditIcon, QueueIcon } from "./icons/lucide-hugeicons";

import { useAssetUrls } from "~/assets/assetUrls";
import { formatShortcutLabel } from "~/keybindings";
import { MAX_STASH_ENTRIES } from "~/promptStashStore";
import { assetEnvironment } from "~/state/assets";
import { useAtomQueryRunner } from "~/state/use-atom-query-runner";
import { threadEnvironment } from "~/state/threads";
import { useQuietThreadProjection } from "~/state/entities";
import { useAtomCommand } from "~/state/use-atom-command";
import { isImageAttachment, type ChatMessage } from "~/types";
import { cn } from "~/lib/utils";
import { ComposerBanner } from "~/components/chat/ComposerBanner";
import { ThreadNameLink } from "~/components/chat/ThreadNameLink";
import {
  queuedMessageParts,
  type EditQueuedRunRequest,
  type QueuedRunsControlHandle,
} from "~/components/chat/QueuedRunsControl";
import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { toastManager } from "~/components/ui/toast";
import { extractTrailingDesignChanges } from "~/custom/designMode/designChangeTranscript";
import {
  loadQueuedImage,
  moveQueuedRunToStash,
  queuedRunStashBlockReason,
} from "~/custom/stashQueuedRun";

interface QueuedRowThumbnail {
  readonly key: string;
  readonly name: string;
  readonly url: string | null;
}

const QUEUED_RUN_DRAG_TYPE = "application/x-t3code-queued-run";

const SENDER_LABEL = { agent: "Agent", automation: "Automation", t3code: "T3 Code" } as const;

/** Who queued it, when it was not the owner typing: the guest's name, or the agent or automation. */
function queuedSender(
  message:
    | (Parameters<typeof resolveUserMessagePresentation>[0] &
        Parameters<typeof messageSenderReference>[0])
    | undefined,
): {
  readonly label: string;
  readonly guest: boolean;
  /** The sending agent's thread, here or in a linked environment. */
  readonly thread: OrchestrationV2ThreadReference | null;
} | null {
  if (!message) return null;
  const presentation = resolveUserMessagePresentation(message);
  if (presentation.attribution === "guest" && presentation.guestName !== undefined) {
    return { label: presentation.guestName, guest: true, thread: null };
  }
  if (presentation.attribution === null || presentation.attribution === "guest") return null;
  return {
    label: SENDER_LABEL[presentation.attribution],
    guest: false,
    thread: presentation.attribution === "agent" ? messageSenderReference(message) : null,
  };
}

type ThreadQueueProjection = Parameters<typeof deriveThreadQueueWorkflowState>[0];

function queuedImageResources(projection: ThreadQueueProjection | undefined) {
  if (!projection) return [];
  return deriveThreadQueueWorkflowState(projection).queuedRuns.flatMap(({ attachments }) =>
    attachments.flatMap((attachment) =>
      attachment.type === "image"
        ? [{ _tag: "attachment" as const, attachmentId: attachment.id }]
        : [],
    ),
  );
}

export interface ForkQueuedRunsHandle extends QueuedRunsControlHandle {
  steerRun: (queuedRunId: RunId, targetRunId: RunId) => void;
}

/** The collapsible "Queued" banner attached above the composer, with drag-to-reorder. */
export function ForkQueuedRunsBanner({
  ref,
  ...props
}: {
  readonly ref?: Ref<ForkQueuedRunsHandle>;
  readonly canOperateThread: boolean;
  readonly steerShortcut?: KeybindingShortcut | null;
  readonly editShortcutLabel?: string | null;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly optimisticMessages: ReadonlyArray<
    Pick<ChatMessage, "id" | "inputIntent" | "text" | "attachments">
  >;
  readonly editingRunId: RunId | null;
  /** A save is on its way, so no edit starts or stops until it lands. */
  readonly isSavingEdit?: boolean;
  readonly workspaceMissing?: boolean;
  /** Set while something else holds the composer, such as an open question. */
  readonly editBlockedReason: string | null;
  readonly onEditQueuedRun: (request: EditQueuedRunRequest) => void;
  readonly onCancelEdit: () => void;
  readonly onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
  /** Collapsed, the card leaves the dock and ChatView shows it as a pill in the chip row. */
  readonly expanded: boolean;
  readonly onExpandedChange: (expanded: boolean) => void;
}) {
  const messages = useMessages();
  const projection = useQuietThreadProjection(
    scopeThreadRef(props.environmentId, props.threadId),
  )?.projection;
  const reorder = useAtomCommand(threadEnvironment.reorderQueuedRun);
  const promote = useAtomCommand(threadEnvironment.promoteQueuedRun);
  const resume = useAtomCommand(threadEnvironment.resumeThreadQueue);
  const cancel = useAtomCommand(threadEnvironment.cancelQueuedRun);
  const createAssetUrl = useAtomQueryRunner(assetEnvironment.createUrl, {
    reportFailure: false,
    refresh: true,
  });
  const queueListId = useId();
  const [busyRunId, setBusyRunId] = useState<RunId | null>(null);
  // The hovered or focused row, which offers its expand chevron.
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{
    readonly runId: RunId;
    readonly insertIndex: number | null;
  } | null>(null);
  // Drags start from the grip only, never from a text-drag on the row.
  const dragArmedRunIdRef = useRef<RunId | null>(null);
  const steerInFlightRef = useRef(false);
  const queuedImageAttachmentResources = queuedImageResources(projection);
  const queuedImageAttachmentUrls = useAssetUrls(
    props.environmentId,
    queuedImageAttachmentResources,
  );
  const workflow = projection ? deriveThreadQueueWorkflowState(projection, messages) : null;
  const queued = workflow?.queuedRuns ?? [];
  const activeRun = workflow?.activeRun ?? null;
  const canSendRun = (startsOwnTurn: boolean, stopBlocksPromotion = false) =>
    forkQueuedRunCanSend(
      workflow,
      { startsOwnTurn, stopBlocksPromotion },
      props.workspaceMissing === true,
    );
  const canReorder = props.canOperateThread && queued.length > 1;
  const queuedImageUrlById = new Map(
    queuedImageAttachmentUrls.flatMap((url, index) => {
      const resource = queuedImageAttachmentResources[index];
      return url && resource ? [[resource.attachmentId, url] as const] : [];
    }),
  );
  const optimisticQueued = forkUnacknowledgedQueuedMessages(projection, props.optimisticMessages);
  const items = [
    ...queued.map(
      (
        { run, text, attachments, context, message, startsOwnTurn, stopBlocksPromotion },
        serverIndex,
      ) => ({
        key: run.id,
        stopBlocksPromotion,
        sender: queuedSender(message),
        runId: run.id,
        messageId: run.userMessageId,
        startsOwnTurn,
        serverIndex,
        text,
        // A guest's message keeps the guest's words; the owner can cancel it, not rewrite it.
        editable: context?.guest === undefined,
        attachments,
        records: context?.records ?? [],
        // Without its message the row shows a placeholder, and stashing it would lose the real one.
        stashBlockedReason:
          message === undefined
            ? "This message is still loading"
            : queuedRunStashBlockReason({ text, attachments, guest: context?.guest !== undefined }),
        thumbnails: attachments
          .filter((attachment) => attachment.type === "image")
          .map<QueuedRowThumbnail>((attachment) => ({
            key: attachment.id,
            name: attachment.name,
            url: queuedImageUrlById.get(attachment.id) ?? null,
          })),
        pending: false,
      }),
    ),
    ...optimisticQueued.map((message) => ({
      key: message.id,
      sender: null,
      runId: null,
      messageId: null,
      startsOwnTurn: false,
      stopBlocksPromotion: false,
      serverIndex: null,
      text: message.text,
      editable: true,
      attachments: [] as ReadonlyArray<ContractChatAttachment>,
      records: [],
      stashBlockedReason: null,
      thumbnails: (message.attachments ?? [])
        .filter(isImageAttachment)
        .map<QueuedRowThumbnail>((attachment) => ({
          key: attachment.id,
          name: attachment.name,
          url: attachment.previewUrl ?? null,
        })),
      pending: true,
    })),
  ];

  const move = async (runId: RunId, beforeRunId: RunId | null) => {
    setBusyRunId(runId);
    await reorder({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, runId, beforeRunId },
    });
    setBusyRunId(null);
  };

  const completeDrag = (runId: RunId, insertIndex: number | null) => {
    setDragState(null);
    dragArmedRunIdRef.current = null;
    if (!canReorder || insertIndex === null || busyRunId !== null) return;
    const draggedIndex = queued.findIndex(({ run }) => run.id === runId);
    if (draggedIndex === -1) return;
    if (insertIndex === draggedIndex || insertIndex === draggedIndex + 1) return;
    void move(runId, queued[insertIndex]?.run.id ?? null);
  };

  // Steers into the running turn, or starts a held queue with this message when idle.
  const sendQueuedMessage = async (queuedRunId: RunId) => {
    const entry = queued.find(({ run }) => run.id === queuedRunId);
    if (
      !entry ||
      !canSendRun(entry.startsOwnTurn, entry.stopBlocksPromotion) ||
      steerInFlightRef.current
    )
      return;
    steerInFlightRef.current = true;
    setBusyRunId(queuedRunId);
    const result = workflow?.canSendNow
      ? await resume({
          environmentId: props.environmentId,
          input: { threadId: props.threadId, runId: queuedRunId },
        })
      : activeRun !== null
        ? await promote({
            environmentId: props.environmentId,
            input: { threadId: props.threadId, queuedRunId, targetRunId: activeRun.id },
          })
        : null;
    steerInFlightRef.current = false;
    setBusyRunId(null);
    if (result?._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: messages(msg("Could not send queued message")),
        description:
          error instanceof Error
            ? (thrownErrorMessage(error, messages) ?? error.message)
            : messages(msg("An error occurred.")),
      });
    }
  };

  useImperativeHandle(ref, () => ({
    steerRun(queuedRunId, targetRunId) {
      const item = queued.find(({ run }) => run.id === queuedRunId);
      if (
        activeRun?.id !== targetRunId ||
        activeRun.status !== "running" ||
        !item ||
        item.run.id === props.editingRunId ||
        busyRunId !== null ||
        !canSendRun(item.startsOwnTurn, item.stopBlocksPromotion)
      )
        return;
      void sendQueuedMessage(item.run.id);
    },
    steerNext(repeat) {
      const next = queued[0];
      if (!next) return optimisticQueued.length > 0;
      // Keep the chord whenever a queued head exists, even if blocked or being edited,
      // so it cannot fall through to submit the composer draft or insert a line break.
      if (
        next.run.id === props.editingRunId ||
        !canSendRun(next.startsOwnTurn, next.stopBlocksPromotion)
      ) {
        return true;
      }
      if (!repeat && busyRunId === null) void sendQueuedMessage(next.run.id);
      return true;
    },
    // Leave the key to caret navigation while editing.
    editLatest(repeat) {
      const latest = queued.at(-1);
      if (
        !latest ||
        latest.context?.guest !== undefined ||
        props.editingRunId !== null ||
        props.isSavingEdit === true ||
        props.editBlockedReason !== null ||
        busyRunId !== null
      ) {
        return false;
      }
      if (!repeat) {
        props.onExpandedChange(true);
        props.onEditQueuedRun({
          runId: latest.run.id,
          messageId: latest.run.userMessageId,
          text: latest.text,
          attachments: latest.attachments,
        });
      }
      return true;
    },
  }));

  if (items.length === 0 || !props.expanded) return null;

  const remove = async (runId: RunId) => {
    setBusyRunId(runId);
    await cancel({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, runId },
    });
    setBusyRunId(null);
  };

  const stash = async (item: (typeof items)[number]) => {
    const runId = item.runId;
    if (runId === null) return;
    setBusyRunId(runId);
    const outcome = await moveQueuedRunToStash({
      text: item.text,
      records: item.records,
      attachments: item.attachments,
      loadImage: (image) =>
        loadQueuedImage({ image, environmentId: props.environmentId, createAssetUrl }),
      cancel: async () =>
        (
          await cancel({
            environmentId: props.environmentId,
            input: { threadId: props.threadId, runId },
          })
        )._tag === "Success",
    });
    setBusyRunId(null);
    if (outcome._tag === "ImagesFailed") {
      toastManager.add({
        type: "error",
        title: "Could not stash this message",
        description: `${outcome.imageNames.join(", ")} could not be saved to the stash, so the message stays queued.`,
        data: { hideCopyButton: true },
      });
    }
    if (outcome._tag === "StashFull") {
      toastManager.add({
        type: "error",
        title: "Stash is full",
        description: `The stash holds ${MAX_STASH_ENTRIES} prompts. Restore or delete one to make room; the message stays queued.`,
        data: { hideCopyButton: true },
      });
    }
    if (outcome._tag === "WriteFailed") {
      toastManager.add({
        type: "error",
        title: "Could not stash this message",
        description: "Browser storage rejected the write, so the message stays queued.",
        data: { hideCopyButton: true },
      });
    }
    if (outcome._tag !== "Moved") return;
    if (!outcome.durable) {
      toastManager.add({
        type: "warning",
        title: "Stashed message will not survive a reload",
        description:
          "Browser storage is unavailable, so this stash is kept in memory only for this session.",
        data: { hideCopyButton: true },
      });
    }
  };

  const sendLabel = workflow?.canSendNow ? "Send now" : "Steer";

  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root
        role="region"
        aria-label={`${items.length} queued message${items.length === 1 ? "" : "s"}`}
        aria-live="polite"
        data-chat-composer-collapsed-controls="true"
        data-fork-queued-runs-banner="true"
        className="relative z-0"
      >
        <ComposerBanner.Row
          render={<button type="button" />}
          aria-label="Collapse queued messages"
          aria-expanded
          aria-controls={queueListId}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => props.onExpandedChange(false)}
        >
          <ComposerBanner.Icon className="[&>svg]:size-4">
            <QueueIcon />
          </ComposerBanner.Icon>
          <ComposerCardTitle count={items.length}>Queued</ComposerCardTitle>
          <ComposerBanner.Actions>
            <ComposerBanner.ToggleIcon expanded />
          </ComposerBanner.Actions>
        </ComposerBanner.Row>
        <ComposerBanner.Scroll>
          <ComposerBanner.Children render={<ol />} id={queueListId}>
            {items.map((item) => {
              // Design-change blocks ride the queued text; the row names them instead of showing markup.
              const designChanges = extractTrailingDesignChanges(item.text);
              const designChangeLabel =
                designChanges.blocks.length > 0
                  ? `${designChanges.blocks.length} design change${designChanges.blocks.length === 1 ? "" : "s"}`
                  : null;
              const previewText = trimMessageText(
                composerFileLinksToPlainText(
                  replaceComposerContextReferences(
                    designChanges.promptText,
                    (reference) => reference.label,
                  ),
                ),
              );
              const rowRunId = item.runId;
              const rowServerIndex = item.serverIndex;
              const isEditing = rowRunId !== null && rowRunId === props.editingRunId;
              const rowDraggable =
                rowRunId !== null && rowServerIndex !== null && canReorder && busyRunId === null;
              return (
                <ComposerBanner.Row
                  render={<li />}
                  key={item.key}
                  aria-current={isEditing ? "true" : undefined}
                  onPointerEnter={() => setActiveKey(item.key)}
                  onPointerLeave={() => setActiveKey(null)}
                  onFocus={() => setActiveKey(item.key)}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setActiveKey(null);
                  }}
                  className={cn(
                    "relative rounded-sm",
                    isEditing ? "bg-accent text-accent-foreground" : "hover:bg-foreground/5",
                    dragState !== null && dragState.runId === item.runId && "opacity-50",
                  )}
                  draggable={rowDraggable}
                  onDragStart={(event) => {
                    if (item.runId === null || dragArmedRunIdRef.current !== item.runId) {
                      event.preventDefault();
                      return;
                    }
                    event.dataTransfer.setData(QUEUED_RUN_DRAG_TYPE, item.runId);
                    event.dataTransfer.effectAllowed = "move";
                    setDragState({ runId: item.runId, insertIndex: null });
                  }}
                  onDragEnd={() => {
                    dragArmedRunIdRef.current = null;
                    setDragState(null);
                  }}
                  onDragOver={(event) => {
                    if (dragState === null || item.serverIndex === null) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    const rect = event.currentTarget.getBoundingClientRect();
                    const insertIndex =
                      event.clientY < rect.top + rect.height / 2
                        ? item.serverIndex
                        : item.serverIndex + 1;
                    if (dragState.insertIndex !== insertIndex) {
                      setDragState({ runId: dragState.runId, insertIndex });
                    }
                  }}
                  onDrop={(event) => {
                    if (dragState === null) return;
                    event.preventDefault();
                    completeDrag(dragState.runId, dragState.insertIndex);
                  }}
                >
                  {item.serverIndex !== null && dragState?.insertIndex === item.serverIndex ? (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 top-0 h-0.5 rounded bg-primary/70"
                    />
                  ) : null}
                  {item.serverIndex === queued.length - 1 &&
                  dragState?.insertIndex === queued.length ? (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 rounded bg-primary/70"
                    />
                  ) : null}
                  <ComposerBanner.Icon aria-hidden={false}>
                    {canReorder && rowRunId !== null && rowServerIndex !== null ? (
                      <Button
                        size="icon-xs"
                        variant="ghost-muted"
                        aria-label="Reorder queued message (drag, or press the arrow keys)"
                        className="cursor-grab active:cursor-grabbing disabled:cursor-default"
                        disabled={busyRunId !== null}
                        onPointerDown={() => {
                          dragArmedRunIdRef.current = rowRunId;
                        }}
                        onKeyDown={(event) => {
                          if (busyRunId !== null) return;
                          if (event.key === "ArrowUp" && rowServerIndex > 0) {
                            event.preventDefault();
                            void move(rowRunId, queued[rowServerIndex - 1]?.run.id ?? null);
                          }
                          if (event.key === "ArrowDown" && rowServerIndex < queued.length - 1) {
                            event.preventDefault();
                            void move(rowRunId, queued[rowServerIndex + 2]?.run.id ?? null);
                          }
                        }}
                      >
                        <GripVerticalIcon />
                      </Button>
                    ) : null}
                  </ComposerBanner.Icon>
                  <QueuedRowText
                    environmentId={props.environmentId}
                    rowActive={activeKey === item.key}
                    text={previewText}
                  >
                    {isEditing ? <span className="sr-only">Editing queued message: </span> : null}
                    {item.pending ? (
                      <Clock3Icon
                        aria-label="Saving queued message"
                        className="size-3 shrink-0 text-muted-foreground/60"
                      />
                    ) : null}
                    {item.thumbnails.length > 0 ? (
                      <span className="flex shrink-0 items-center gap-0.5">
                        {item.thumbnails.map((thumbnail) => (
                          <span
                            key={thumbnail.key}
                            className="size-4 overflow-hidden rounded border border-border/70 bg-background"
                          >
                            {thumbnail.url ? (
                              <img
                                src={thumbnail.url}
                                alt={thumbnail.name}
                                className="size-full object-cover"
                              />
                            ) : (
                              <span
                                aria-label={thumbnail.name}
                                className="block size-full bg-muted/60"
                              />
                            )}
                          </span>
                        ))}
                      </span>
                    ) : null}
                    {item.sender?.thread ? (
                      <span className="flex max-w-40 shrink-0">
                        <ThreadNameLink
                          environmentId={props.environmentId}
                          reference={item.sender.thread}
                          onOpenThread={props.onOpenThread}
                        />
                      </span>
                    ) : item.sender ? (
                      <span
                        className={cn(
                          "shrink-0",
                          item.sender.guest ? "text-guest-foreground" : "text-muted-foreground",
                        )}
                      >
                        {item.sender.label}
                        {item.sender.guest ? <span className="sr-only"> (guest)</span> : null}
                      </span>
                    ) : null}
                    {designChangeLabel !== null ? (
                      <span className="shrink-0 text-muted-foreground">{designChangeLabel}</span>
                    ) : null}
                  </QueuedRowText>
                  <ComposerBanner.Actions>
                    {isEditing ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label="Cancel editing queued message"
                        disabled={props.isSavingEdit === true}
                        onClick={props.onCancelEdit}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <>
                        {/* A /clear message cannot steer the running turn; like upstream, it offers no send. */}
                        {item.startsOwnTurn && !canSendRun(true) ? null : (
                          <Tooltip>
                            <TooltipTrigger render={<span className="flex shrink-0" />}>
                              <ComposerCardIconButton
                                aria-label={sendLabel}
                                disabled={
                                  item.runId === null ||
                                  busyRunId !== null ||
                                  !canSendRun(item.startsOwnTurn, item.stopBlocksPromotion)
                                }
                                onClick={() => {
                                  if (item.runId !== null) void sendQueuedMessage(item.runId);
                                }}
                              >
                                <ArrowUpIcon />
                              </ComposerCardIconButton>
                            </TooltipTrigger>
                            <TooltipPopup>
                              {!canSendRun(item.startsOwnTurn)
                                ? "There is no active run to steer"
                                : `${workflow?.canSendNow ? "Start a turn with this message" : workflow?.promoteSkipsCompaction ? "Skip compaction and send this message" : "Send as a steer instead"}${item.serverIndex === 0 && props.steerShortcut ? ` (${formatShortcutLabel(props.steerShortcut)})` : ""}`}
                            </TooltipPopup>
                          </Tooltip>
                        )}
                        <Tooltip>
                          {/* The span keeps the tooltip, and its reason, on a disabled button. */}
                          <TooltipTrigger render={<span className="flex shrink-0" />}>
                            <ComposerCardIconButton
                              aria-label="Edit queued message"
                              disabled={
                                item.runId === null ||
                                !item.editable ||
                                busyRunId !== null ||
                                props.isSavingEdit === true ||
                                props.editBlockedReason !== null
                              }
                              onClick={() => {
                                if (item.runId !== null && item.messageId !== null) {
                                  props.onEditQueuedRun({
                                    runId: item.runId,
                                    messageId: item.messageId,
                                    text: item.text,
                                    attachments: item.attachments,
                                  });
                                }
                              }}
                            >
                              <PencilEditIcon />
                            </ComposerCardIconButton>
                          </TooltipTrigger>
                          <TooltipPopup>
                            {props.editBlockedReason ??
                              `Edit in the composer${item.serverIndex === queued.length - 1 && props.editShortcutLabel ? ` (${props.editShortcutLabel})` : ""}`}
                          </TooltipPopup>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger render={<span className="flex shrink-0" />}>
                            <ComposerCardIconButton
                              aria-label="Move queued message to stash"
                              disabled={
                                item.runId === null ||
                                busyRunId !== null ||
                                item.stashBlockedReason !== null
                              }
                              onClick={() => void stash(item)}
                            >
                              <InboxDownloadIcon />
                            </ComposerCardIconButton>
                          </TooltipTrigger>
                          <TooltipPopup>{item.stashBlockedReason ?? "Move to stash"}</TooltipPopup>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <ComposerCardRemoveButton
                                aria-label="Remove queued message"
                                disabled={item.runId === null || busyRunId !== null}
                                onClick={() => {
                                  if (item.runId !== null) void remove(item.runId);
                                }}
                              />
                            }
                          />
                          <TooltipPopup>Remove from queue</TooltipPopup>
                        </Tooltip>
                      </>
                    )}
                  </ComposerBanner.Actions>
                </ComposerBanner.Row>
              );
            })}
          </ComposerBanner.Children>
        </ComposerBanner.Scroll>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}

const isCutOff = (text: HTMLElement | null) => text !== null && text.scrollWidth > text.clientWidth;

/** A queued row's text cell: cut-off text offers a chevron while its row is hovered or focused,
    and a click anywhere in the cell (the chevron's included) toggles the full text. */
function QueuedRowText(props: {
  readonly environmentId: EnvironmentId;
  readonly rowActive: boolean;
  readonly text: string;
  readonly children: ReactNode;
}) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [cutOff, setCutOff] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads whether the text is cut off at the row's current width
  useLayoutEffect(() => {
    if (props.rowActive && !expanded) setCutOff(isCutOff(textRef.current));
  }, [props.rowActive, expanded]);
  const showChevron = expanded || (props.rowActive && cutOff);
  const { parts, direction } = queuedMessageParts(props.text, props.environmentId);
  return (
    <ComposerBanner.Content
      className={cn("text-sm text-foreground", showChevron && "cursor-pointer")}
      onClick={(event) => {
        // A citation chip (or its portaled popover, whose clicks bubble here) acts on its own.
        const target = event.target as Element;
        if (!event.currentTarget.contains(target)) return;
        const chip = target.closest("a, button");
        if (chip !== null && textRef.current?.contains(chip)) return;
        // A text selection is not a click. Measured now: a touch tap ends the hover before its click.
        if (!(window.getSelection()?.isCollapsed ?? true)) return;
        if (!expanded && !isCutOff(textRef.current)) return;
        setExpanded(!expanded);
      }}
    >
      {props.children}
      <span
        ref={textRef}
        dir={direction}
        className={cn(
          "min-w-0 flex-1",
          expanded ? "py-2 break-words whitespace-pre-wrap" : "truncate",
        )}
      >
        {parts}
      </span>
      {showChevron ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse queued message" : "Expand queued message"}
          className="flex size-4 shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
        >
          <ChevronDownIcon className={cn("size-3.5", expanded && "rotate-180")} />
        </button>
      ) : null}
    </ComposerBanner.Content>
  );
}
