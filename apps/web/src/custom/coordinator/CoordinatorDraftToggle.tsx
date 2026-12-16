/** The new-thread composer's "Coordinator" switch, a bare CheckboxPill beside attach in the prompt
    row (ComposerShell.css) — see `.fork/customizations.yaml#fork-coordinator-threads`. */
import { useGT } from "gt-react";
import { CheckboxPill } from "../CheckboxPill";
import { CoordinatorIcon } from "../icons/lucide-hugeicons";

export function CoordinatorDraftToggle(props: {
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
  readonly disabled: boolean;
}) {
  const gt = useGT();
  return (
    <CheckboxPill
      data-fork-coordinator-toggle
      // Off, its icon and label take the muted ink (ComposerShell.css).
      data-fork-coordinator-on={props.on}
      // The editor keeps focus on a click, as it does for the composer's other controls.
      preserveFocus
      checked={props.on}
      onCheckedChange={props.onChange}
      disabled={props.disabled}
      label={gt`Coordinator`}
      icon={CoordinatorIcon}
      iconClassName="size-3"
      tooltip={gt`Work in this conversation and keep track of its subagents`}
    />
  );
}
