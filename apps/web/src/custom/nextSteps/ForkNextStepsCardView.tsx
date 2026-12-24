/**
 * The next steps an agent offers, as drawn — see `.fork/customizations.yaml#fork-next-steps`. Plain
 * props only, so Storybook draws it on its own.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import {
  type ForkPickedStep,
  forkConfirmLabel,
  forkPickedLabel,
} from "@t3tools/client-runtime/fork-next-steps";
import type { ForkNextStepsOffer } from "@t3tools/contracts/orchestrationV2";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

import { FORK_THREAD_CARD_SURFACE } from "../threadLaunchCards/cardSurface";

/** A held Enter clicks again and again, which must not confirm a step or repeat a dismissal. */
const ignoreHeldKey = (event: KeyboardEvent) => {
  if (event.repeat) event.preventDefault();
};

/** One row per step, its button on the right; a risky step's button asks once more first. */
export function ForkNextStepsCardView(props: {
  readonly steps: ForkNextStepsOffer["steps"];
  /** The step picked already; undefined while the offer is open. */
  readonly picked: ForkPickedStep | undefined;
  readonly disabled: boolean;
  readonly onPick: (index: number) => void;
  /** Puts the whole card away, from a quiet last line. */
  readonly onDismiss?: (() => void) | undefined;
  /** The risky step first shown as asking to confirm, for Storybook. */
  readonly defaultConfirming?: number;
  readonly className?: string;
}) {
  const [confirming, setConfirming] = useState<number | null>(props.defaultConfirming ?? null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens on the document for a press elsewhere, which disarms: Safari focuses no clicked button, so its blur never comes
  useEffect(() => {
    if (confirming === null) return;
    const disarm = (event: PointerEvent) => {
      if (!confirmRef.current?.contains(event.target as Node)) setConfirming(null);
    };
    document.addEventListener("pointerdown", disarm, true);
    return () => document.removeEventListener("pointerdown", disarm, true);
  }, [confirming]);
  return (
    <ul
      className={cn(FORK_THREAD_CARD_SURFACE, "@container", props.className)}
      data-fork-next-steps=""
    >
      {props.steps.map((step, index) => {
        const confirms = confirming === index && props.picked === undefined;
        const label =
          props.picked?.index === index
            ? forkPickedLabel(props.picked)
            : confirms
              ? forkConfirmLabel(step.button)
              : step.button;
        return (
          <li
            key={step.label}
            className="flex min-w-0 items-center gap-4 border-t border-border px-4 py-2.5 first:border-t-0 @max-sm:flex-col @max-sm:items-stretch @max-sm:gap-2"
          >
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm text-foreground wrap-anywhere">{step.label}</span>
              {step.detail === undefined ? null : (
                <span className="text-sidebar-label/5 text-muted-foreground wrap-anywhere">
                  {step.detail}
                </span>
              )}
            </div>
            <Button
              ref={confirming === index ? confirmRef : undefined}
              size="sm"
              variant={confirms ? "destructive" : index === 0 ? "default" : "outline"}
              className="min-w-20 @max-sm:self-end"
              data-fork-composer-notice-action={index === 0 ? "primary" : "secondary"}
              aria-label={`${label}: ${step.label}`}
              disabled={props.disabled || props.picked !== undefined}
              onBlur={() => setConfirming(null)}
              onKeyDown={ignoreHeldKey}
              onClick={(event) => {
                // Nor may the second click of a double-click.
                if (event.detail > 1) return;
                const arms = step.risky === true && !confirms;
                setConfirming(arms ? index : null);
                if (!arms) props.onPick(index);
              }}
            >
              {label}
            </Button>
          </li>
        );
      })}
      {props.onDismiss === undefined ? null : (
        <li className="flex justify-end border-t border-border px-4 py-1">
          <Button
            size="sm"
            variant="ghost-muted"
            className="min-w-20"
            data-fork-composer-notice-action="secondary"
            aria-label="Dismiss next steps"
            disabled={props.disabled || props.picked !== undefined}
            onKeyDown={ignoreHeldKey}
            // An older offer can take this one's place under the second click of a double-click.
            onClick={(event) => {
              if (event.detail <= 1) props.onDismiss?.();
            }}
          >
            Dismiss
          </Button>
        </li>
      )}
    </ul>
  );
}
