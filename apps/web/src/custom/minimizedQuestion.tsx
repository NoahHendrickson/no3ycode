/**
 * The two buttons that minimize the question card above the composer into a chip and open it
 * again — see `.fork/customizations.yaml#fork-pending-user-input`.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import { flushSync } from "react-dom";

import { ComposerControl } from "~/components/chat/ComposerControl";
import { suppressHeldKey } from "~/components/chat/ComposerStashMenu";

import { ComposerCardIconButton } from "./ComposerCardParts";
import { ChevronDownIcon } from "./icons/lucide-hugeicons";
import { SidebarV2StatusMark } from "./SidebarV2StatusIndicator";

/** The thread's own sidebar mark while it waits on you. */
export const WAITING = { mark: "dot", tone: "input", label: "Needs input" } as const;

/** Each button unmounts the other, its twin by `selector`; focus lost with it moves across, and a
    caret stays put. */
export function toggleFromButton(
  { form }: HTMLButtonElement,
  toggle: () => void,
  selector = "[data-fork-question-toggle]",
) {
  const hadFocus = document.activeElement !== document.body;
  suppressHeldKey("Enter", form);
  flushSync(toggle);
  if (!hadFocus || document.activeElement !== document.body) return;
  form?.querySelector<HTMLElement>(selector)?.focus();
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
      onClick={(event) => toggleFromButton(event.currentTarget, props.onMinimize)}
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
      onClick={(event) => toggleFromButton(event.currentTarget, props.onOpen)}
    >
      <span aria-hidden className="contents">
        <SidebarV2StatusMark status={WAITING} seed="question" />
      </span>
      Answer question
    </ComposerControl>
  );
}
