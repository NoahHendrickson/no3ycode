/**
 * Shared pending-user-input card logic for the fork Questions chrome.
 * See `.fork/customizations.yaml#fork-pending-user-input`.
 *
 * Owns the selection guards and number-key selection so the override can stay presentational.
 * Picking an option never submits or advances: a mis-click stays correctable, and the card's
 * own Submit moves on. The selection rule itself is togglePendingUserInputOptionSelection's.
 * Port upstream effect fixes here first.
 */

import { useOwnerWindow, isElementOfAnyWindow } from "~/lib/ownerWindow";
import { useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";

import type { PendingUserInputDraftAnswer } from "@t3tools/client-runtime/state/pending-user-input";
import { derivePendingUserInputProgress } from "~/pendingUserInput";
import { isInSideChatPane } from "~/lib/sideChatPane";
import { isEditableFocused } from "~/lib/editableFocus";
import { isMacPlatform } from "~/lib/utils";
import { type PendingUserInput } from "~/session-logic";
import { useOwnsGlobalInput } from "./splitThreads/splitPaneContext";

/** The digit a modifier picks with while the composer, where a bare digit types, has focus, by
    upstream's rule: Option+digit, plus Control+digit on macOS, never the numpad; a macOS layout where
    Option+digit types printable ASCII keeps typing. */
function answerBoxShortcutDigit(event: globalThis.KeyboardEvent): number {
  if (event.metaKey || event.shiftKey) return Number.NaN;
  const isMac = isMacPlatform(navigator.platform);
  const optionDigit = event.altKey && !event.ctrlKey;
  const controlDigit = event.ctrlKey && !event.altKey && isMac;
  if (!optionDigit && !controlDigit) return Number.NaN;
  if (optionDigit && isMac && /^[!-/:-~]$/.test(event.key)) return Number.NaN;
  const match = /^Digit([1-9])$/.exec(event.code);
  return match ? Number(match[1]) : Number.NaN;
}

export function useComposerPendingUserInputCard({
  prompt,
  disabled = false,
  isResponding,
  answers,
  questionIndex,
  onToggleOption,
  numberKeys = true,
}: {
  prompt: PendingUserInput;
  /** Upstream #9786: the client lacks the operate scope, so the card is read-only. */
  disabled?: boolean;
  isResponding: boolean;
  answers: Record<string, PendingUserInputDraftAnswer>;
  questionIndex: number;
  onToggleOption: (questionId: string, optionValue: string) => void;
  /** Off for a second card on screen (an inline copy of a thread's question). */
  numberKeys?: boolean;
}) {
  const progress = derivePendingUserInputProgress(prompt.questions, answers, questionIndex);
  const activeQuestion = progress.activeQuestion;
  // Message-mode requests remain answerable after their provider turn ends.
  const canRespond = prompt.responseCapability !== "not_resumable";
  const responseDisabled = disabled || isResponding || !canRespond;

  // ComposerPendingUserInputCard is `memo(fn)`, and react-dom applies
  // useEffectEvent impls only for FunctionComponent fibers — memo and
  // forwardRef hosts are skipped outright (`case 11: case 15: break;` in
  // commitBeforeMutationEffects, react-dom 19.2.6). The card is keyed by
  // requestId, so it stays mounted while questionIndex advances, and an effect
  // event here would answer every later question with question 1's closure.
  // A layout-phase mirror instead, the same shape and reasoning as
  // useForkDictationHotkeyTarget. Audit on a React bump: grep useEffectEvent,
  // check whether the host component is memoized or a forwardRef.
  const latestRef = useRef({ onToggleOption, responseDisabled });
  useLayoutEffect(() => {
    latestRef.current = { onToggleOption, responseDisabled };
  });

  // Everything this reads comes from the mirror, so the compiler keeps it stable
  // and the number-key listener below is not rebuilt per render.
  const handleOptionSelection = (questionId: string, optionValue: string) => {
    if (latestRef.current.responseDisabled) return;
    latestRef.current.onToggleOption(questionId, optionValue);
  };

  // Number keys 1-9 pick options when focus is outside editable fields, and with a modifier in the
  // composer: multi-select toggles in place, single-select selects. Only the pane that owns window input takes them
  // (focused in a split, not behind Settings or Usage: fork-split-threads).
  const ownerDocument = useOwnerWindow().document;
  const ownsInput = useOwnsGlobalInput();
  const shortcutOptionCount =
    numberKeys && activeQuestion && !responseDisabled && ownsInput
      ? Math.min(activeQuestion.options.length, 9)
      : 0;
  useEffect(() => {
    if (!activeQuestion || shortcutOptionCount === 0) return;
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (isInSideChatPane(target)) return;
      let digit: number;
      if (
        isElementOfAnyWindow(target) &&
        target.closest('[data-testid="composer-editor"]') !== null
      ) {
        digit = answerBoxShortcutDigit(event);
      } else {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        // Editable focus includes shadow-root inputs and role="textbox", as in upstream's panel.
        if (isEditableFocused(target)) return;
        // A digit typed into a menu, dialog or popup stays there, as upstream's panel does.
        if (
          isElementOfAnyWindow(target) &&
          target.closest(
            '[role="dialog"], [aria-modal="true"], [role="menu"], [role="combobox"], [data-slot$="popup"]',
          )
        ) {
          return;
        }
        digit = Number.parseInt(event.key, 10);
      }
      if (Number.isNaN(digit) || digit < 1 || digit > 9) return;
      const optionIndex = digit - 1;
      if (optionIndex >= activeQuestion.options.length) return;
      const option = activeQuestion.options[optionIndex];
      if (!option) return;
      event.preventDefault();
      if (event.repeat) return;
      handleOptionSelection(activeQuestion.id, option.value ?? option.label);
    };
    ownerDocument.addEventListener("keydown", handler);
    return () => ownerDocument.removeEventListener("keydown", handler);
  }, [ownerDocument, activeQuestion, shortcutOptionCount, handleOptionSelection]);

  // Upstream starts a new question at the top and keeps a keyboard user on its options. The fork
  // moves on from its own Next and Previous, which the next question disables or removes.
  const cardRef = useRef<HTMLDivElement>(null);
  const keyboardMoveRef = useRef(false);
  const activeQuestionId = activeQuestion?.id;
  const shownQuestionIdRef = useRef(activeQuestionId);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || shownQuestionIdRef.current === activeQuestionId) return;
    shownQuestionIdRef.current = activeQuestionId;
    for (const scroller of card.querySelectorAll(
      '[data-fork-question-scroll], [data-slot="scroll-area-viewport"]',
    )) {
      scroller.scrollTop = 0;
    }
    if (!keyboardMoveRef.current) return;
    keyboardMoveRef.current = false;
    const active = ownerDocument.activeElement;
    if (active !== null && active !== ownerDocument.body && !card.contains(active)) return;
    const option =
      card.querySelector<HTMLElement>('[data-fork-question-option][aria-checked="true"]') ??
      card.querySelector<HTMLElement>("[data-fork-question-option]");
    option?.focus();
  }, [activeQuestionId, ownerDocument]);
  /** Wraps Next and Previous: a click from the keyboard carries focus to the new question. */
  const moveQuestion = (event: MouseEvent, move: () => void) => {
    keyboardMoveRef.current = event.detail === 0;
    move();
  };

  return {
    cardRef,
    moveQuestion,
    progress,
    activeQuestion,
    responseDisabled,
    shortcutOptionCount,
    handleOptionSelection,
  } as const;
}
