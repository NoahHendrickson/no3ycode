/**
 * What waits on the owner above the composer, as drawn — see
 * `.fork/customizations.yaml#fork-next-steps`. Plain props only, so Storybook draws it on its own.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import type { ReactNode } from "react";

import { ComposerBanner } from "~/components/chat/ComposerBanner";
import { ComposerControl } from "~/components/chat/ComposerControl";

import { ComposerCardIconButton } from "../ComposerCardParts";
import { ChevronDownIcon, XIcon } from "../icons/lucide-hugeicons";
import { toggleFromButton, WAITING } from "../minimizedQuestion";
import { SidebarV2StatusMark } from "../SidebarV2StatusIndicator";

/** The next steps card without its frame, ruled as the card above the composer is. */
export const FORK_WAITING_STEPS_CLASS =
  "rounded-none border-0 [&>li]:border-(--fork-composer-border)";

const TOGGLE = "[data-fork-waiting-toggle]";

const WaitingMark = () => (
  <span aria-hidden className="contents">
    <SidebarV2StatusMark status={WAITING} seed="waiting" />
  </span>
);

/** The pill in the composer's chip row; clicking it opens the card. */
export function ForkWaitingChipView(props: {
  readonly label: string;
  readonly onOpen: () => void;
}) {
  return (
    <ComposerControl
      size="xs"
      data-fork-composer-status-chip="waiting"
      data-fork-waiting-toggle
      aria-expanded={false}
      // Keeps the caret in the composer.
      onPointerDown={(event) => event.preventDefault()}
      onClick={(event) => toggleFromButton(event.currentTarget, props.onOpen, TOGGLE)}
    >
      <WaitingMark />
      {props.label}
    </ComposerControl>
  );
}

function MinimizeButton(props: { readonly onMinimize: () => void }) {
  return (
    <ComposerCardIconButton
      aria-label="Minimize"
      title="Minimize"
      aria-expanded
      data-fork-waiting-toggle
      // Keeps the caret in the composer.
      onPointerDown={(event) => event.preventDefault()}
      onClick={(event) => toggleFromButton(event.currentTarget, props.onMinimize, TOGGLE)}
    >
      <ChevronDownIcon />
    </ComposerCardIconButton>
  );
}

/** One thing that waits: a header over its card, which brings no frame of its own. */
export function ForkWaitingSectionView(props: {
  readonly title: string;
  /** Opens the thread that asks; absent in its own conversation. */
  readonly onOpenThread?: (() => void) | undefined;
  /** Absent where only an answer closes it. */
  readonly onDismiss?: (() => void) | undefined;
  /** Set when it is the only section, whose header is then the whole card's. */
  readonly onMinimize?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const body = <div className="border-t border-(--fork-composer-border)">{props.children}</div>;
  return (
    <div className="not-first:border-t not-first:border-(--fork-composer-border)">
      <ComposerBanner.Row>
        <ComposerBanner.Content className="gap-2 text-sm/5 text-muted-foreground">
          <WaitingMark />
          {props.onOpenThread === undefined ? (
            <span className="truncate">{props.title}</span>
          ) : (
            <button
              type="button"
              className="cursor-pointer truncate rounded-sm outline-none hover:text-foreground focus-visible:text-foreground focus-visible:underline"
              onClick={props.onOpenThread}
            >
              {props.title}
            </button>
          )}
        </ComposerBanner.Content>
        <ComposerBanner.Actions>
          {props.onMinimize === undefined ? null : <MinimizeButton onMinimize={props.onMinimize} />}
          {props.onDismiss === undefined ? null : (
            <ComposerCardIconButton
              aria-label="Dismiss next steps"
              title="Dismiss next steps"
              onClick={props.onDismiss}
            >
              <XIcon />
            </ComposerCardIconButton>
          )}
        </ComposerBanner.Actions>
      </ComposerBanner.Row>
      {props.onMinimize === undefined ? (
        body
      ) : (
        <ComposerBanner.Scroll>{body}</ComposerBanner.Scroll>
      )}
    </div>
  );
}

/** The card above the composer; several sections sit under a count. */
export function ForkWaitingCardView(props: {
  readonly several: { readonly label: string; readonly onMinimize: () => void } | null;
  readonly children: ReactNode;
}) {
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root data-fork-waiting="" variant="info">
        {props.several === null ? (
          props.children
        ) : (
          <>
            <ComposerBanner.Row>
              <ComposerBanner.Content className="text-sm/5 font-medium text-muted-foreground">
                {props.several.label}
              </ComposerBanner.Content>
              <ComposerBanner.Actions>
                <MinimizeButton onMinimize={props.several.onMinimize} />
              </ComposerBanner.Actions>
            </ComposerBanner.Row>
            <ComposerBanner.Scroll className="border-t border-(--fork-composer-border)">
              {props.children}
            </ComposerBanner.Scroll>
          </>
        )}
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}
