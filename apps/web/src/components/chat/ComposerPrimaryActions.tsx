import {
  memo,
  useEffect,
  useState,
  type MouseEventHandler,
  type PointerEventHandler,
  type ReactNode,
} from "react";
import { msg, useGT, useMessages } from "gt-react";
/* fork:begin fork-composer-shell — see .fork/customizations.yaml#fork-composer-shell */
import {
  ArrowRightIcon,
  CheckIcon,
  Minimize2Icon,
  PlayIcon,
  CornerUpRightIcon,
} from "lucide-react";
import { ListEndIcon } from "~/custom/icons/lucide-hugeicons";
import { StopSquareIcon } from "~/custom/StopSquareIcon";
import { FORK_SEND_GLYPH_STROKE, ForkReturnGlyph } from "~/custom/ForkReturnGlyph";
/* fork:end fork-composer-shell */
/* fork:begin fork-local-dictation — see .fork/customizations.yaml#fork-local-dictation */
import { ForkDictationCancelButton } from "~/custom/voice/ForkDictationControl";
import type { ForkDictation } from "~/custom/voice/forkDictation";
/* fork:end fork-local-dictation */
import { useEnvironmentIdentificationMode } from "~/hooks/useSettings";
import { useFormattingLocale } from "~/i18n/I18nProvider";
import type { MessageResolver } from "~/i18n/messages";
import { formatContextWindowTokens } from "~/lib/contextWindow";
import { cn, isMacPlatform } from "~/lib/utils";
import { useShortcutModifierState } from "../../shortcutModifierState";
import { StageBackdropButtonArt, useSidebarStageBackdropVariant } from "../SidebarStageBackdrop";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  alternateComposerDispatchAction,
  resolveComposerDispatchMode,
} from "@t3tools/client-runtime/state/composer-dispatch";

interface PendingActionState {
  questionIndex: number;
  isLastQuestion: boolean;
  canAdvance: boolean;
  isResponding: boolean;
  isComplete: boolean;
  /* fork:begin fork-pending-user-input — see .fork/customizations.yaml#fork-pending-user-input
     The card is minimized, so the arrow opens it, answered or not. */
  opensQuestion?: boolean;
  /* fork:end fork-pending-user-input */
}

interface ComposerPrimaryActionsProps {
  /** Footer controls (dictation) that always sit right before the primary button. */
  children?: ReactNode;
  compact: boolean;
  canOperateThread: boolean;
  pendingAction: PendingActionState | null;
  isRunning: boolean;
  canInterrupt: boolean;
  runId?: string | null;
  followUpBehavior?: "queue" | "steer";
  canSteer?: boolean;
  alternateShortcutLabel?: string | null;
  stopShortcutLabel?: string | null;
  /** Dictation is running; Send finishes it and submits once the transcript lands. */
  voiceInputActive?: boolean;
  isSendBusy: boolean;
  /** A send is armed and waiting for its attachments to finish preparing or uploading. */
  isSendHeld?: boolean;
  sendDisabledReason: string | null;
  isEnvironmentUnavailable: boolean;
  isPreparingWorktree: boolean;
  hasSendableContent: boolean;
  canResume?: boolean;
  preserveComposerFocusOnPointerDown?: boolean;
  /* fork:begin fork-local-dictation — see .fork/customizations.yaml#fork-local-dictation */
  /** Set while a dictation session is live: its cancel X takes the send slot. */
  forkDictation?: ForkDictation | null;
  /* fork:end fork-local-dictation */
  isEditingQueuedMessage?: boolean;
  onSubmitMessage?: MouseEventHandler<HTMLButtonElement>;
  onResume?: () => void;
  /* fork:begin fork-pending-user-input — see .fork/customizations.yaml#fork-pending-user-input
     Previous lives in the question card, so upstream's onPreviousPendingQuestion is gone. */
  /* fork:end fork-pending-user-input */
  onInterrupt: () => void;
  compactBeforeSendTokens?: number | null;
  hideCompactToggle?: boolean;
  keepFullHistory?: boolean;
  onToggleKeepFullHistory?: () => void;
}

const formatPendingPrimaryActionLabel = (
  input: {
    compact: boolean;
    isLastQuestion: boolean;
    isResponding: boolean;
    questionIndex: number;
  },
  resolve: MessageResolver,
) => {
  if (input.isResponding) {
    return resolve(msg("Submitting..."));
  }
  if (input.compact) {
    return input.isLastQuestion
      ? resolve(msg({ context: "verb, submits answers" })`Submit`)
      : resolve(msg({ context: "button that goes to the next question" })`Next`);
  }
  if (!input.isLastQuestion) {
    return resolve(msg("Next question"));
  }
  return input.questionIndex > 0 ? resolve(msg("Submit answers")) : resolve(msg("Submit answer"));
};

const STOP_PENDING_MAX_MS = 10_000;
// The action that takes Stop's place ignores clicks this long, so repeat Stop clicks can't resume.
const STOP_LANDED_CLICK_GUARD_MS = 500;

const messageActionPillClassName =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-message-action font-medium text-base text-message-action-foreground shadow-xs shadow-message-action/24 outline-none hover:bg-message-action-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 disabled:shadow-none sm:text-sm";

const preventPointerFocus: PointerEventHandler<HTMLElement> = (event) => {
  event.preventDefault();
};

type StopPhase = "pending" | "timedOut" | "landed" | null;

function useStopPhase(input: {
  runId: string | null;
  canInterrupt: boolean;
  canOperateThread: boolean;
}) {
  const { runId, canInterrupt, canOperateThread } = input;
  const [stopPhase, setStopPhase] = useState<StopPhase>(null);
  const [stopRunId, setStopRunId] = useState(runId);
  if (runId !== null && stopRunId !== runId) {
    setStopRunId(runId);
    setStopPhase(null);
  } else if (canOperateThread) {
    // Losing permission also clears canInterrupt; it does not acknowledge the stop.
    if ((stopPhase === "pending" || stopPhase === "timedOut") && !canInterrupt)
      setStopPhase("landed");
    else if (stopPhase === "landed" && canInterrupt) setStopPhase(null);
  }
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- timers that re-enable an unsettled Stop and end the landed click guard
  useEffect(() => {
    if (stopPhase === "pending") {
      const timeout = setTimeout(() => setStopPhase("timedOut"), STOP_PENDING_MAX_MS);
      return () => clearTimeout(timeout);
    }
    if (stopPhase === "landed") {
      const timeout = setTimeout(() => setStopPhase(null), STOP_LANDED_CLICK_GUARD_MS);
      return () => clearTimeout(timeout);
    }
  }, [stopPhase]);
  return [stopPhase, setStopPhase] as const;
}

function StopGenerationButton({
  stopPhase,
  canOperateThread,
  insidePendingAction,
  stopShortcutLabel,
  preserveComposerFocusOnPointerDown,
  onStopRequested,
  onInterrupt,
}: {
  stopPhase: StopPhase;
  canOperateThread: boolean;
  insidePendingAction: boolean;
  stopShortcutLabel: string | null;
  preserveComposerFocusOnPointerDown: boolean;
  onStopRequested: () => void;
  onInterrupt: () => void;
}) {
  const gt = useGT();
  const isStopDisabled = stopPhase === "pending";
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          /* fork:begin fork-composer-shell — see .fork/customizations.yaml#fork-composer-shell */
          data-fork-composer-action="stop"
          /* fork:end fork-composer-shell */
          className={cn(
            "flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-destructive/90 text-white shadow-xs shadow-destructive/24 inset-shadow-control-highlight transition-colors duration-150 hover:bg-destructive active:inset-shadow-control-pressed active:shadow-none disabled:cursor-default disabled:opacity-64 disabled:hover:bg-destructive/90 [&_svg]:pointer-events-none",
            insidePendingAction ? "size-8 sm:size-7" : "size-8 sm:h-8 sm:w-8",
          )}
          onPointerDown={preserveComposerFocusOnPointerDown ? preventPointerFocus : undefined}
          disabled={!canOperateThread || isStopDisabled}
          onClick={() => {
            if (!canOperateThread || isStopDisabled) return;
            onStopRequested();
            onInterrupt();
          }}
          aria-label={stopPhase === "pending" ? gt`Stopping` : gt`Stop generation`}
        />
      }
      label={
        stopPhase === "pending"
          ? gt`Stopping…`
          : stopShortcutLabel
            ? gt`Interrupt (${{ shortcut: stopShortcutLabel }})`
            : gt({ context: "verb, stops the running agent" })`Interrupt`
      }
    >
      {/* fork:begin fork-composer-shell — see .fork/customizations.yaml#fork-composer-shell */}
      <StopSquareIcon />
      {/* fork:end fork-composer-shell */}
    </SharedTooltipTrigger>
  );
}

/** The collapsed mobile composer's Stop, shown in place of `children` while a turn can be stopped. */
export function CollapsedComposerStopAction({
  children,
  stopShortcutLabel = null,
  canOperateThread,
  canInterrupt,
  runId,
  hasSendableContent,
  isEditingQueuedMessage,
  onInterrupt,
}: {
  children: ReactNode;
  stopShortcutLabel?: string | null;
  canOperateThread: boolean;
  canInterrupt: boolean;
  runId: string | null;
  hasSendableContent: boolean;
  isEditingQueuedMessage: boolean;
  onInterrupt: () => void;
}) {
  const [stopPhase, setStopPhase] = useStopPhase({ runId, canInterrupt, canOperateThread });
  const guardLandedClick: MouseEventHandler = (event) => {
    if (stopPhase === "landed") event.stopPropagation();
  };
  if (
    !(canInterrupt || stopPhase === "pending" || stopPhase === "timedOut") ||
    hasSendableContent ||
    isEditingQueuedMessage
  ) {
    return (
      <span className="contents" onClickCapture={guardLandedClick}>
        {children}
      </span>
    );
  }
  return (
    <span
      data-chat-composer-transition-actions="true"
      data-chat-composer-collapsed-controls="true"
      className="flex shrink-0"
    >
      <StopGenerationButton
        stopPhase={stopPhase}
        canOperateThread={canOperateThread}
        insidePendingAction={false}
        stopShortcutLabel={stopShortcutLabel}
        preserveComposerFocusOnPointerDown
        onStopRequested={() => setStopPhase("pending")}
        onInterrupt={onInterrupt}
      />
    </span>
  );
}

export const ComposerPrimaryActions = memo(function ComposerPrimaryActions({
  children,
  compact,
  canOperateThread,
  pendingAction,
  isRunning,
  canInterrupt,
  runId = null,
  followUpBehavior = "steer",
  canSteer = true,
  alternateShortcutLabel = null,
  stopShortcutLabel = null,
  voiceInputActive = false,
  isSendBusy,
  isSendHeld = false,
  sendDisabledReason,
  isEnvironmentUnavailable,
  isPreparingWorktree,
  hasSendableContent,
  canResume = false,
  preserveComposerFocusOnPointerDown = false,
  /* fork:begin fork-local-dictation — see .fork/customizations.yaml#fork-local-dictation */
  forkDictation = null,
  /* fork:end fork-local-dictation */
  isEditingQueuedMessage = false,
  onSubmitMessage,
  onResume,
  onInterrupt,
  compactBeforeSendTokens = null,
  hideCompactToggle = false,
  keepFullHistory = false,
  onToggleKeepFullHistory,
}: ComposerPrimaryActionsProps) {
  const gt = useGT();
  const m = useMessages();
  const formattingLocale = useFormattingLocale();
  const [stopPhase, setStopPhase] = useStopPhase({ runId, canInterrupt, canOperateThread });
  const pointerFocusProps = preserveComposerFocusOnPointerDown
    ? { onPointerDown: preventPointerFocus }
    : undefined;
  const environmentIdentificationMode = useEnvironmentIdentificationMode();
  const shortcutModifiers = useShortcutModifierState();
  const isQueuing =
    !isEditingQueuedMessage &&
    resolveComposerDispatchMode({
      running: isRunning,
      activeTurnDefault: followUpBehavior,
      canSteer,
      alternateModifier: isMacPlatform(navigator.platform)
        ? shortcutModifiers.metaKey
        : shortcutModifiers.ctrlKey,
    }) === "queue";
  const alternateAction = alternateComposerDispatchAction(followUpBehavior);
  const isSendDisabled = !canOperateThread || sendDisabledReason !== null;
  const stageBackdropVariant = useSidebarStageBackdropVariant(environmentIdentificationMode);

  const renderStopGenerationButton = (insidePendingAction: boolean) => (
    <StopGenerationButton
      key="interrupt"
      stopPhase={stopPhase}
      canOperateThread={canOperateThread}
      insidePendingAction={insidePendingAction}
      stopShortcutLabel={stopShortcutLabel}
      preserveComposerFocusOnPointerDown={preserveComposerFocusOnPointerDown}
      onStopRequested={() => setStopPhase("pending")}
      onInterrupt={onInterrupt}
    />
  );

  // Keep the clicked target at the right edge even if typing changes the primary action.
  const withStopButton = (action: ReactNode) => (
    <>
      {action}
      {stopPhase === "pending" || stopPhase === "timedOut"
        ? renderStopGenerationButton(false)
        : null}
    </>
  );

  if (pendingAction) {
    /* fork:begin fork-pending-user-input — see .fork/customizations.yaml#fork-pending-user-input
       Previous and Submit live in the question card; the composer keeps a round arrow that
       sends a typed answer (or the picked option), labelled for screen readers. */
    return (
      <div className={cn("flex items-center justify-end", compact ? "gap-1.5" : "gap-2")}>
        {children}
        <button
          type="submit"
          className={cn(messageActionPillClassName, "size-8 px-0 sm:size-7")}
          data-fork-pending-user-input-action="advance"
          {...pointerFocusProps}
          onClick={(event) => {
            if (stopPhase === "landed") event.preventDefault();
          }}
          disabled={
            !canOperateThread ||
            isEnvironmentUnavailable ||
            isSendDisabled ||
            pendingAction.isResponding ||
            (!voiceInputActive &&
              !pendingAction.opensQuestion &&
              (pendingAction.isLastQuestion
                ? !pendingAction.isComplete
                : !pendingAction.canAdvance))
          }
          aria-label={
            pendingAction.opensQuestion
              ? // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
                "Open question"
              : formatPendingPrimaryActionLabel(
                  {
                    compact,
                    isLastQuestion: pendingAction.isLastQuestion,
                    isResponding: pendingAction.isResponding,
                    questionIndex: pendingAction.questionIndex,
                  },
                  m,
                )
          }
        >
          <ArrowRightIcon className="size-3.5" strokeWidth={2.4} />
        </button>
        {canInterrupt || stopPhase === "pending" || stopPhase === "timedOut"
          ? renderStopGenerationButton(true)
          : null}
      </div>
    );
    /* fork:end fork-pending-user-input */
  }

  /* fork:begin fork-local-dictation — see .fork/customizations.yaml#fork-local-dictation
     The send button's look. Always filled: the transparent art variant would leave a white
     glyph on nothing. ChatComposer hands the slot to the cancel X only for a live session. */
  const sendButtonClassName =
    "relative isolate flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-message-action text-message-action-foreground shadow-xs transition-all duration-150 enabled:cursor-pointer enabled:inset-shadow-control-highlight enabled:shadow-message-action/24 hover:scale-105 hover:bg-message-action-hover active:inset-shadow-control-pressed active:shadow-none disabled:pointer-events-none disabled:opacity-64 disabled:shadow-none disabled:hover:scale-100 sm:h-8 sm:w-8 [&_svg]:pointer-events-none";
  const forkDictationButton = forkDictation ? (
    <ForkDictationCancelButton dictation={forkDictation} />
  ) : null;
  /* fork:end fork-local-dictation */

  if (
    (canInterrupt || stopPhase === "pending" || stopPhase === "timedOut") &&
    !hasSendableContent &&
    !isEditingQueuedMessage &&
    !isSendHeld
  ) {
    /* fork:begin fork-local-dictation — see .fork/customizations.yaml#fork-local-dictation
       Stop was the only idle action, so it keeps the right edge and the X leads the
       capsule: the check stays where the mic was. */
    if (forkDictation) {
      return (
        <>
          <ForkDictationCancelButton dictation={forkDictation} leading />
          {renderStopGenerationButton(false)}
        </>
      );
    }
    /* fork:end fork-local-dictation */
    return (
      <>
        {children}
        {renderStopGenerationButton(false)}
      </>
    );
  }

  const showResume = canResume && !hasSendableContent && !isEditingQueuedMessage;

  const compactTokens =
    compactBeforeSendTokens !== null && !showResume && !isEditingQueuedMessage
      ? formatContextWindowTokens(compactBeforeSendTokens, formattingLocale)
      : null;
  const compactsBeforeSend = compactTokens !== null && !keepFullHistory;

  const submitLabel = showResume
    ? gt`Resume thread`
    : isEditingQueuedMessage
      ? gt`Update queued message`
      : compactsBeforeSend
        ? gt`Compact and send`
        : isQueuing
          ? gt`Queue message`
          : isRunning
            ? gt`Steer message`
            : gt`Submit message`;
  const submitStatus = isEnvironmentUnavailable
    ? gt`Environment disconnected`
    : isSendHeld
      ? gt`Sending when ready`
      : (sendDisabledReason ??
        (isPreparingWorktree
          ? gt`Preparing worktree`
          : isSendBusy
            ? isEditingQueuedMessage
              ? gt`Updating queued message`
              : gt`Submitting message`
            : null));
  const modifier = isMacPlatform(navigator.platform) ? "⌘" : "Ctrl";
  const dispatchTooltip =
    alternateAction === "queue"
      ? alternateShortcutLabel
        ? gt`Click to steer, ${{ modifier }}-click or ${{ shortcut: alternateShortcutLabel }} to queue`
        : gt`Click to steer, ${{ modifier }}-click to queue`
      : alternateShortcutLabel
        ? gt`Click to queue, ${{ modifier }}-click or ${{ shortcut: alternateShortcutLabel }} to steer`
        : gt`Click to queue, ${{ modifier }}-click to steer`;
  const submitTooltip =
    submitStatus ??
    (compactsBeforeSend
      ? gt`Summarize ${{ tokens: compactTokens }} tokens of history, then send`
      : isRunning && !isEditingQueuedMessage && canSteer
        ? dispatchTooltip
        : submitLabel);

  const isBusyOrHeld = isSendBusy || isSendHeld;
  const sendButton = (
    <button
      type={showResume ? "button" : "submit"}
      /* fork:begin fork-composer-shell — see .fork/customizations.yaml#fork-composer-shell
         Always "flat": the fork's send is its normal button on every build. */
      data-fork-composer-action="send"
      data-fork-composer-send-tone="flat"
      /* fork:end fork-composer-shell */
      /* fork:begin fork-local-dictation — see .fork/customizations.yaml#fork-local-dictation */
      className={sendButtonClassName}
      /* fork:end fork-local-dictation */
      {...pointerFocusProps}
      onClick={(event) => {
        if (stopPhase === "landed") {
          event.preventDefault();
          return;
        }
        if (showResume) onResume?.();
        else onSubmitMessage?.(event);
      }}
      disabled={
        isBusyOrHeld ||
        isSendDisabled ||
        isEnvironmentUnavailable ||
        (!hasSendableContent && !showResume)
      }
      aria-label={submitStatus ?? submitLabel}
      aria-busy={isBusyOrHeld || undefined}
    >
      {stageBackdropVariant ? (
        <span
          className="pointer-events-none absolute inset-0 -z-10"
          aria-hidden="true"
          /* fork:begin fork-composer-shell — see .fork/customizations.yaml#fork-composer-shell
             theme.custom.css hides the Dev/Nightly stage art off this: the
             fork's send is its normal button on every build. Rendered still,
             so upstream's artwork test and exports stand. */
          data-fork-composer-send-art=""
          /* fork:end fork-composer-shell */
        >
          <StageBackdropButtonArt variant={stageBackdropVariant} />
        </span>
      ) : null}
      {isBusyOrHeld ? (
        <Spinner size="sm" aria-hidden="true" />
      ) : showResume ? (
        <PlayIcon className="size-4 fill-current" aria-hidden="true" />
      ) : /* fork:begin fork-composer-shell — see .fork/customizations.yaml#fork-composer-shell
        Every send state draws at the return glyph's weight. ListEnd packs four strokes into the
        same box, so it takes 1.4 to read as heavy as the one-line glyphs. */
      isEditingQueuedMessage ? (
        <CheckIcon className="size-4" strokeWidth={FORK_SEND_GLYPH_STROKE} aria-hidden="true" />
      ) : isRunning && isQueuing ? (
        <ListEndIcon className="size-4" strokeWidth={1.4} aria-hidden="true" />
      ) : isRunning ? (
        <CornerUpRightIcon
          className="size-4"
          strokeWidth={FORK_SEND_GLYPH_STROKE}
          aria-hidden="true"
        />
      ) : (
        <ForkReturnGlyph />
        /* fork:end fork-composer-shell */
      )}
    </button>
  );

  /* fork:begin fork-local-dictation — see .fork/customizations.yaml#fork-local-dictation
     The dictation button carries its own labels, so it takes the slot bare
     rather than under the send tooltip. */
  if (forkDictationButton) {
    return withStopButton(forkDictationButton);
  }
  /* fork:end fork-local-dictation */
  const submit = (
    <Tooltip key="submit">
      <TooltipTrigger render={<span className="inline-flex" />}>{sendButton}</TooltipTrigger>
      <TooltipPopup>{submitTooltip}</TooltipPopup>
    </Tooltip>
  );
  if (compactTokens === null || hideCompactToggle) {
    return withStopButton(
      <>
        {children}
        {submit}
      </>,
    );
  }

  return withStopButton(
    <div data-chat-composer-compact-send="true" className="flex items-center gap-2">
      <SharedTooltipTrigger
        render={
          <button
            type="button"
            className="flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-(--control-radius) px-2 font-medium text-base text-foreground/80 tabular-nums outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-64 sm:text-sm aria-pressed:bg-accent/60 aria-pressed:text-foreground [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:text-muted-foreground"
            {...pointerFocusProps}
            aria-pressed={!keepFullHistory}
            aria-label={gt`Compact ${{ tokens: compactTokens }} tokens of history before sending`}
            disabled={!canOperateThread}
            onClick={onToggleKeepFullHistory}
          />
        }
        label={
          <>
            <div>
              {keepFullHistory
                ? gt`Next send keeps all ${{ tokens: compactTokens }} tokens.`
                : gt`Next send compacts ${{ tokens: compactTokens }} tokens first.`}
            </div>
            <div>
              {keepFullHistory ? gt`Click to compact first` : gt`Click to keep full history`}
            </div>
          </>
        }
      >
        <Minimize2Icon aria-hidden="true" />
        <span className="@max-[480px]/composer-surface:hidden">
          {keepFullHistory
            ? gt({ context: "keep full history instead of compacting" })`Keep`
            : gt({ context: "verb, compact history before sending" })`Compact`}
        </span>
        <span className="text-muted-foreground">{compactTokens}</span>
      </SharedTooltipTrigger>
      {children}
      {submit}
    </div>,
  );
});
