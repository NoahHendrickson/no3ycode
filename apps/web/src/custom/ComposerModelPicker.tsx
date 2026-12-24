/**
 * The composer's single model-and-reasoning menu — see
 * `.fork/customizations.yaml#fork-model-picker`.
 *
 * Wraps ProviderModelPicker and hands it the reasoning half. The selected model's row carries a
 * plain button naming its effort ("⇕ High", led by an icon per toggle that is on); a click opens
 * the effort menu above it with the levels, any other select, and the toggles as checkbox rows.
 * That menu is a submenu of the model menu rendered outside every row (the picker's `layer`) and
 * anchored to the button, so no row has to know about it. Other rows preview the effort a pick
 * would set. Writes go to the same draft-store options, with the same Ultrathink prompt prefix, as
 * upstream's traits picker. Controlled editors supply their own options callback so scheduled
 * tasks can reuse the menu without a conversation draft.
 */
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { getProviderOptionCurrentLabel, getProviderOptionDescriptors } from "@t3tools/shared/model";
import { useMessages } from "gt-react";
import { type ComponentProps, useState } from "react";

// Through the alias: a relative import type-checks against upstream's module,
// not the shadow that adds `traits` and `combined`.
import { ProviderModelPicker } from "~/components/chat/ProviderModelPicker";
import { cn } from "~/lib/utils";
import { useComposerDraftStore } from "../composerDraftStore";
import { getProviderModelCapabilities } from "../providerModels";
import {
  type ComposerModelTraits,
  type ComposerModelTraitsInput,
  findEffortDescriptor,
  resolveComposerModelTraits,
} from "./composerModelTraits";
import { EFFORT_VALUE_CLASS, EffortMenu, EffortValue } from "./effortMenu";
import { ChevronsUpDownIcon } from "./icons/lucide-hugeicons";
import { rowButtonProps } from "./modelRowControl";
import { resolvePickOptions } from "./pickOptions";

type Traits = NonNullable<ComposerModelTraits>;

/** Another row's effort as a pick would set it; a click picks that model and opens its menu. */
function EffortPreview(props: { label: string; onPickAndOpen: () => void }) {
  return (
    <button
      {...rowButtonProps}
      aria-label={`Pick with effort ${props.label}`}
      className={cn(EFFORT_VALUE_CLASS, "text-muted-foreground")}
      onClick={(event) => {
        // A shift-click adds the model to a multi-model draft: the row handles that.
        if (event.shiftKey) return;
        event.stopPropagation();
        props.onPickAndOpen();
      }}
    >
      <ChevronsUpDownIcon aria-hidden className="size-4" />
      <span className="max-w-28 truncate">{props.label}</span>
    </button>
  );
}

/** A saved model that is no longer listed: its options, read-only as they were saved. */
function UnavailableModelTraits(props: { traits: Traits }) {
  return (
    <div className="flex flex-col p-1">
      {props.traits.savedRows.map((descriptor) => {
        const value = getProviderOptionCurrentLabel(descriptor);
        return value ? (
          <div key={descriptor.id} className="flex min-h-8 items-center justify-between gap-3 px-2">
            <span className="shrink-0 text-base text-muted-foreground">{descriptor.label}</span>
            <span className="truncate text-base text-muted-foreground">{value}</span>
          </div>
        ) : null;
      })}
    </div>
  );
}

/**
 * Another model's effort as picking it would set it, by the pick's own rule (resolvePickOptions):
 * the options last used with that model, else the thread's own when it is the thread's model,
 * else the model's default.
 */
function useEffortPreview(
  instanceEntries: ComponentProps<typeof ProviderModelPicker>["instanceEntries"],
  input: ComposerModelTraitsInput,
) {
  const sticky = useComposerDraftStore((store) => store.stickyOptionsByModelByProvider);
  // A controlled editor (scheduled tasks) gives a picked model its defaults, not the composer's
  // remembered options.
  const remembered = input.onModelOptionsChange ? undefined : sticky;
  // Every row asks; one pass builds a slug lookup per provider instead of a scan per row.
  const byInstance = new Map(
    instanceEntries.map((entry) => [
      entry.instanceId,
      { entry, models: new Map(entry.models.map((model) => [model.slug, model])) },
    ]),
  );
  return (instanceId: ProviderInstanceId, model: string): string | null => {
    const known = byInstance.get(instanceId);
    const found = known?.models.get(model);
    if (!known || !found) return null;
    const entry = known.entry;
    const caps = getProviderModelCapabilities(
      [found],
      model,
      entry.driverKind,
      input.includePlanAgent,
    );
    const thread = input.threadModelSelection;
    const selections = resolvePickOptions({
      remembered: remembered?.[instanceId]?.[model],
      threadOptions:
        thread?.instanceId === instanceId && thread.model === model ? thread.options : undefined,
    });
    const effort = findEffortDescriptor(getProviderOptionDescriptors({ caps, selections }));
    return (effort ? getProviderOptionCurrentLabel(effort) : undefined) ?? null;
  };
}

/** The composer's model picker, carrying the reasoning controls the traits picker used to. */
export function ComposerModelPicker({
  traitsInput,
  ...pickerProps
}: Omit<ComponentProps<typeof ProviderModelPicker>, "traits" | "combined" | "renderRowControl"> & {
  traitsInput: ComposerModelTraitsInput;
}) {
  const traits = resolveComposerModelTraits(traitsInput, useMessages());
  const previewEffort = useEffortPreview(pickerProps.instanceEntries, traitsInput);
  // The model whose effort menu is open, so a pick of another model closes it on its own, and a
  // click on another row's preview opens it for the model that click picks.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const currentKey = `${pickerProps.activeInstanceId}:${pickerProps.model}`;
  const menuTraits =
    traits &&
    !traits.modelIsUnavailable &&
    (traits.effort || traits.toggles.length > 0 || traits.selects.length > 0)
      ? traits
      : null;
  const open = menuTraits !== null && openFor === currentKey;

  return (
    <ProviderModelPicker
      {...pickerProps}
      onOpenChange={(pickerOpen) => {
        if (!pickerOpen) setOpenFor(null);
        pickerProps.onOpenChange?.(pickerOpen);
      }}
      combined
      renderRowControl={(model, { selected, pick }) => {
        if (selected) {
          return menuTraits ? (
            <EffortValue
              ref={setAnchor}
              traits={menuTraits}
              open={open}
              onToggle={() => setOpenFor((current) => (current === currentKey ? null : currentKey))}
            />
          ) : null;
        }
        const label = previewEffort(model.instanceId, model.slug);
        return label ? (
          <EffortPreview
            label={label}
            onPickAndOpen={() => {
              pick();
              setOpenFor(`${model.instanceId}:${model.slug}`);
            }}
          />
        ) : null;
      }}
      {...(traits
        ? {
            traits: {
              label: traits.trigger.label,
              ...(traits.modelIsUnavailable
                ? { panel: <UnavailableModelTraits traits={traits} /> }
                : menuTraits
                  ? {
                      layer: (
                        <EffortMenu
                          input={traitsInput}
                          traits={menuTraits}
                          anchor={anchor}
                          open={open}
                          onClose={() => setOpenFor(null)}
                          composerOwned={pickerProps.isComposerOwned === true}
                        />
                      ),
                    }
                  : {}),
            },
          }
        : {})}
    />
  );
}
