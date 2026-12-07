/**
 * Minimizing the question card above the composer into a chip — see
 * `.fork/customizations.yaml#fork-pending-user-input`. Nothing is answered or dismissed: the
 * request stays pending, and its answers and step live in the draft stores, not in the card.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import type { RefObject } from "react";
import { flushSync } from "react-dom";
import { create } from "zustand";

import { ComposerControl } from "~/components/chat/ComposerControl";

import { ComposerCardIconButton } from "./ComposerCardParts";
import { ChevronDownIcon, MessageCircleQuestionIcon } from "./icons/lucide-hugeicons";

/** By request, so leaving the thread keeps it and a new question opens in full. */
const useMinimizedQuestions = create<Readonly<Record<string, boolean>>>(() => ({}));

/**
 * The card's Submit lands where the chip was, so the rest of the press that toggled it (a
 * double-click's second click, a held Enter's repeats) must not reach what is there now.
 */
function swallowRestOfPress() {
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  const onInput = (event: MouseEvent | KeyboardEvent) => {
    if (event instanceof KeyboardEvent ? !event.repeat : event.detail <= 1) {
      listening.abort();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("keydown", onInput, options);
  window.addEventListener("mousedown", onInput, options);
  window.addEventListener("click", onInput, options);
}

export function useMinimizedQuestion(
  requestId: string | null,
  formRef: RefObject<HTMLFormElement | null>,
) {
  const minimized = useMinimizedQuestions((state) => requestId !== null && !!state[requestId]);
  const setMinimized = (next: boolean) => {
    if (requestId === null) return;
    const update = () => useMinimizedQuestions.setState({ [requestId]: next });
    swallowRestOfPress();
    // Focus in the card or on the chip moves to the other's toggle; in the editor it stays.
    const form = formRef.current;
    const focused = document.activeElement?.closest(
      "[data-chat-composer-top-drawer], [data-fork-question-toggle]",
    );
    if (!form || !focused || !form.contains(focused)) {
      update();
      return;
    }
    flushSync(update);
    form.querySelector<HTMLElement>("[data-fork-question-toggle]")?.focus();
  };
  return [minimized, setMinimized] as const;
}

/** The card's minimize button, beside the question. */
export function MinimizeQuestionButton(props: { readonly onMinimize: () => void }) {
  return (
    <ComposerCardIconButton
      aria-label="Minimize question"
      title="Minimize question"
      aria-expanded
      data-fork-question-toggle
      // Keeps the caret in the composer.
      onPointerDown={(event) => event.preventDefault()}
      onClick={props.onMinimize}
    >
      <ChevronDownIcon />
    </ComposerCardIconButton>
  );
}

/** The minimized card, as a pill in the composer's chip row; clicking it opens the card. */
export function ComposerQuestionChip(props: {
  /** The editor is off (a choice-only question), so composer focus lands here. */
  readonly focusDefault: boolean;
  readonly onOpen: () => void;
}) {
  return (
    <ComposerControl
      size="xs"
      data-fork-composer-status-chip="question"
      data-fork-question-toggle
      data-workspace-focus-default={props.focusDefault ? "" : undefined}
      aria-expanded={false}
      onPointerDown={(event) => event.preventDefault()}
      onClick={props.onOpen}
    >
      <MessageCircleQuestionIcon aria-hidden className="text-(--fork-question-accent)" />
      Answer question
    </ComposerControl>
  );
}
