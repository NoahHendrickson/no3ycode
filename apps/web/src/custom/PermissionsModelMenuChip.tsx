/**
 * The composer row's permission chip, a shortcut into the model menu — see
 * `.fork/customizations.yaml#fork-model-picker`.
 */
import type { ComponentProps } from "react";

import { markOpenToPermissions } from "~/components/chat/composerEventScope";
import { isElementOfAnyWindow } from "~/lib/ownerWindow";

import { ComposerRuntimeModeTrigger } from "./ComposerShell";

const COMPOSER = '[data-slot="composer-shell"]';

/** A press on the chip would close the open menu just before its click opens it again, so the menu
    leaves that press, and the focus it moves, to the click. */
export function isPermissionsChipPress(event: Event, trigger: HTMLElement | null): boolean {
  const target = event.type === "focusout" ? (event as FocusEvent).relatedTarget : event.target;
  if (!isElementOfAnyWindow(target)) return false;
  const chip = target.closest("[data-fork-composer-mode-chip]");
  return chip !== null && chip.closest(COMPOSER) === trigger?.closest(COMPOSER);
}

export function PermissionsModelMenuChip(props: ComponentProps<typeof ComposerRuntimeModeTrigger>) {
  return (
    <ComposerRuntimeModeTrigger
      {...props}
      aria-haspopup="menu"
      onClick={(event) => {
        props.onClick?.(event);
        const trigger = event.currentTarget
          .closest(COMPOSER)
          ?.querySelector<HTMLButtonElement>("[data-chat-provider-model-picker]:not(:disabled)");
        if (!trigger) return;
        markOpenToPermissions(trigger);
        trigger.click();
      }}
    />
  );
}
