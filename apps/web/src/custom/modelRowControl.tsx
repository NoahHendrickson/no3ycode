/**
 * The model picker's row slots — see `.fork/customizations.yaml#fork-model-picker`.
 * A host (the composer's ComposerModelPicker) renders one control per row before its pin; a
 * checklist (a project's models for new threads) leads each row with a checkbox.
 */
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";

import { CheckboxMark } from "~/components/ui/checkbox";

export type RenderRowControl = (
  model: { instanceId: ProviderInstanceId; slug: string },
  state: { selected: boolean; pick: () => void },
) => ReactNode;

/** Every row is 32px with a regular label at the interface size, denser than a plain menu item;
 *  shared so rows a host adds above the list line up with it. */
export const ROW_CLASS = "py-0 text-base font-normal sm:text-base h-8 min-h-8 sm:min-h-8";
/** Keeps a row lit while the menu its control opened is open (dark palettes: theme.custom.css). */
export const ROW_LIT_WHILE_OPEN_CLASS = "has-[>*>[data-model-row-control]>[data-open]]:bg-accent";

/** ArrowRight on a row opens its control (the effort menu), as a submenu trigger would. */
export function openRowControl(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowRight") return;
  const control = event.currentTarget.querySelector<HTMLElement>("[data-model-row-control] button");
  if (!control) return;
  event.preventDefault();
  control.click();
}

/**
 * A button inside a model row: its press and click stay off the row (which picks on click, and on
 * release after a drag), and a mousedown never moves focus, so a press on it never reads as
 * focus leaving its open menu.
 */
export const rowButtonProps = {
  type: "button" as const,
  tabIndex: -1,
  onPointerDown: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  onPointerUp: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  onMouseUp: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  onMouseDown: (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  },
};

/** Calls the host's row control as a component, so `pick` travels as a handler prop. */
export function RowControlSlot(props: {
  render: RenderRowControl;
  model: { instanceId: ProviderInstanceId; slug: string };
  selected: boolean;
  onPick: () => void;
}) {
  return props.render(props.model, { selected: props.selected, pick: props.onPick });
}

/** A row's checkbox, as tall as the row to hit. With several ticked it shows its place in their
    order. The row itself carries the checked state for a screen reader. */
export function ModelRowCheckbox(props: {
  /** Its place among the ticked models, from 1; 0 is unticked. */
  order: number;
  count: number;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      {...rowButtonProps}
      aria-hidden
      disabled={props.disabled}
      data-model-row-checkbox=""
      className="-my-2 -ml-2 flex shrink-0 cursor-pointer items-center py-2 pr-1 pl-2 outline-none disabled:cursor-not-allowed"
      onClick={(event) => {
        event.stopPropagation();
        props.onToggle();
      }}
    >
      {props.order > 0 && props.count > 1 ? (
        <span className="flex size-4.5 items-center justify-center rounded-sm bg-primary text-2xs font-semibold text-primary-foreground tabular-nums sm:size-4">
          {props.order}
        </span>
      ) : (
        <CheckboxMark checked={props.order > 0} />
      )}
    </button>
  );
}
