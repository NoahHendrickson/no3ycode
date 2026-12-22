/**
 * "Models for new threads" — see `.fork/customizations.yaml#fork-sprints`. The model picker with a
 * checkbox on each row: ticking adds a model, a name swaps the only one, and each model's effort
 * is a dropdown on its row, ticked or not. Two or three ticked models are listed above the tabs in
 * the order new threads try them.
 */
import { threadModelCopy as copy } from "@t3tools/client-runtime/fork-sprint-threads";
import type { EnvironmentId, ModelSelection, ProviderInstanceId } from "@t3tools/contracts";
import { type choosePoolModel, poolWindowLabel } from "@t3tools/shared/usageLimits";
import { useGT, useMessages } from "gt-react";
import { type ReactElement, type ReactNode, useRef, useState } from "react";

// Through the alias, so it type-checks against the shadow that adds `checklist`.
import {
  ModelPickerContent,
  resolveModelPickerSelectedModel,
} from "~/components/chat/ModelPickerContent";
import { getDisplayModelName, type ModelEsque } from "~/components/chat/providerIconUtils";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import {
  isProviderInstancePickerReady,
  type ProviderInstanceEntry,
  shouldShowInstanceBadge,
} from "~/providerInstances";

import { EffortMenu, EffortValue } from "../ComposerModelPicker";
import { type ComposerModelTraitsInput, resolveComposerModelTraits } from "../composerModelTraits";
import { ModelPickerProviderGlyph } from "../icons/ModelPickerProviderGlyph";
import { ArrowUpIcon, LayersIcon } from "../icons/lucide-hugeicons";
import { stripProviderName } from "../modelPickerDisplayName";
import { ModelRowCheckbox, rowButtonProps } from "../modelRowControl";
import { UsageCircleMeter } from "../UsageMeter";
import {
  chooseThreadModel,
  MAX_THREAD_MODELS,
  moveThreadModelUp,
  type ThreadModelKey,
  threadModelIndex,
  toggleThreadModel,
  withThreadModelOptions,
} from "./threadModelPool";

type PoolChoice = ReturnType<typeof choosePoolModel>;

/** The effort dropdown that is open: whose, and on which of its two rows. */
type OpenEffort = ThreadModelKey & {
  readonly place: "ticked" | "list";
  readonly anchor: HTMLButtonElement;
  readonly byKeyboard: boolean;
  /** False once closed, kept so its popup can hand focus back. */
  readonly open: boolean;
};

export function ThreadModelMenu(props: {
  readonly environmentId: EnvironmentId | null;
  readonly trigger: ReactElement;
  readonly triggerContent: ReactNode;
  /** One to three. */
  readonly models: readonly ModelSelection[];
  /** Each model's usage, in the same order, and the one the next thread would use. */
  readonly choice: PoolChoice;
  readonly instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly disabled: boolean;
  readonly onChange: (models: readonly ModelSelection[]) => void;
  readonly onOpenChange?: (open: boolean) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [effort, setEffort] = useState<OpenEffort | null>(null);
  const closeEffort = () => setEffort((last) => last && { ...last, open: false });
  const { models, instanceEntries, modelOptionsByInstance, disabled } = props;
  const several = models.length > 1;

  const entryOf = (instanceId: ProviderInstanceId) =>
    instanceEntries.find((entry) => entry.instanceId === instanceId);
  const optionOf = ({ instanceId, model }: ThreadModelKey) =>
    resolveModelPickerSelectedModel({
      driverKind: entryOf(instanceId)?.driverKind,
      model,
      options: modelOptionsByInstance.get(instanceId) ?? [],
    });
  /** The list names a model by its slug; one saved under an alias keeps the name it was saved by. */
  const savedKey = (key: ThreadModelKey): ThreadModelKey =>
    models.find(
      (saved) =>
        saved.instanceId === key.instanceId && (optionOf(saved)?.slug ?? saved.model) === key.model,
    ) ?? key;
  const change = (next: readonly ModelSelection[]) => {
    if (!disabled && next !== models) props.onChange(next);
  };

  const traitsOf = (key: ThreadModelKey) => {
    const entry = entryOf(key.instanceId);
    if (!entry) return null;
    const input: ComposerModelTraitsInput = {
      provider: entry.driverKind,
      instanceId: key.instanceId,
      models: entry.models,
      model: key.model,
      modelOptions: models[threadModelIndex(models, key)]?.options,
      // No prompt carries Ultrathink's prefix here; its levels are filtered out.
      promptUltrathink: "none",
      onPromptEdit: () => {},
      onModelOptionsChange: (options) => change(withThreadModelOptions(models, key, options)),
    };
    const traits = resolveComposerModelTraits(input);
    return traits && !traits.modelIsUnavailable ? { input, traits } : null;
  };
  const openTraits = effort && !disabled ? traitsOf(effort) : null;

  const renderEffort = (key: ThreadModelKey, place: OpenEffort["place"]) => {
    const found = traitsOf(key);
    if (!found) return null;
    if (disabled)
      return <span className="px-1 text-base">{found.traits.effort?.level?.label ?? null}</span>;
    const open =
      effort?.open === true &&
      effort.place === place &&
      effort.instanceId === key.instanceId &&
      effort.model === key.model;
    return (
      <EffortValue
        dropdown
        quiet={threadModelIndex(models, key) === -1}
        traits={found.traits}
        open={open}
        onToggle={(anchor, byKeyboard) =>
          open
            ? closeEffort()
            : setEffort({
                instanceId: key.instanceId,
                model: key.model,
                place,
                anchor,
                byKeyboard,
                open: true,
              })
        }
      />
    );
  };

  const first = models[0]!;
  const only = several ? undefined : props.choice.entries[0];
  // The list can't show a tick for a model its provider no longer offers, or while it is not ready.
  const firstEntry = entryOf(first.instanceId);
  const listsTicked =
    several ||
    !firstEntry ||
    !isProviderInstancePickerReady(firstEntry) ||
    only?.usage.status === "unavailable" ||
    !optionOf(first);
  const sharesAccount = models.some(
    (model, index) => models.findIndex((other) => other.instanceId === model.instanceId) < index,
  );

  return (
    <Menu
      modal={false}
      onOpenChange={(open) => {
        if (!open) setEffort(null);
        props.onOpenChange?.(open);
      }}
    >
      <MenuTrigger render={props.trigger}>{props.triggerContent}</MenuTrigger>
      <MenuPopup align="end" className="w-96" aria-label={m(copy.models)}>
        {/* Before the list, as ProviderModelPicker's layer: its focus guards would grow the menu. */}
        {effort && openTraits ? (
          <EffortMenu
            dropdown
            input={openTraits.input}
            traits={openTraits.traits}
            anchor={effort.anchor}
            open={effort.open}
            takesFocus={effort.byKeyboard}
            writesCurrent={threadModelIndex(models, effort) === -1}
            onClose={closeEffort}
            composerOwned={false}
          />
        ) : null}
        <div className="flex min-h-8 items-center gap-3 px-3">
          <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{m(copy.models)}</h3>
          {only && !listsTicked ? (
            <PoolUsage usage={only.usage} provider={entryOf(only.selection.instanceId)} />
          ) : null}
        </div>
        {several ? (
          <p className="px-3 pb-1 text-xs text-muted-foreground">
            {props.choice.next ? (
              <SharedTooltipTrigger label={m(copy.rule)} render={<span />}>
                {gt`New threads use the first one with enough usage left.`}
              </SharedTooltipTrigger>
            ) : (
              m(copy.ask)
            )}{" "}
            {sharesAccount ? gt`Models on the same account share its usage.` : null}
          </p>
        ) : null}
        {listsTicked ? (
          <>
            <div role="group" className="px-1" aria-label={gt`Selected models`}>
              {props.choice.entries.map(({ selection, usage }, index) => (
                <TickedModelRow
                  key={JSON.stringify([selection.instanceId, selection.model])}
                  name={modelName(optionOf(selection), entryOf(selection.instanceId), selection)}
                  entry={entryOf(selection.instanceId)}
                  showBadge={instanceEntries.some(
                    (entry) =>
                      entry.instanceId === selection.instanceId &&
                      shouldShowInstanceBadge(entry, instanceEntries),
                  )}
                  usage={usage}
                  order={index + 1}
                  count={models.length}
                  isNext={several && props.choice.next?.selection === selection}
                  disabled={disabled}
                  effort={renderEffort(selection, "ticked")}
                  onToggle={() => change(toggleThreadModel(models, selection))}
                  onMoveUp={() => change(moveThreadModelUp(models, index))}
                />
              ))}
            </div>
            <MenuSeparator className="-mx-1 my-1" />
          </>
        ) : null}
        <div className="pt-1">
          <ModelPickerContent
            checklist
            searchInputRef={searchInputRef}
            environmentId={props.environmentId}
            activeInstanceId={first.instanceId}
            model={first.model}
            selectedModels={models}
            lockedProvider={null}
            instanceEntries={instanceEntries}
            modelOptionsByInstance={modelOptionsByInstance}
            terminalOpen={false}
            getModelDisabledReason={(instanceId, model) =>
              disabled
                ? gt`These models can't be changed from here.`
                : models.length >= MAX_THREAD_MODELS &&
                    threadModelIndex(models, savedKey({ instanceId, model })) === -1
                  ? gt`Three models at most. Untick one first.`
                  : null
            }
            onInstanceModelChange={(instanceId, model) =>
              change(chooseThreadModel(models, savedKey({ instanceId, model })))
            }
            onToggleModel={(instanceId, model) =>
              change(toggleThreadModel(models, savedKey({ instanceId, model })))
            }
            renderRowControl={({ instanceId, slug }) =>
              renderEffort(savedKey({ instanceId, model: slug }), "list")
            }
          />
        </div>
      </MenuPopup>
    </Menu>
  );
}

function modelName(
  option: ModelEsque | undefined,
  entry: ProviderInstanceEntry | undefined,
  selection: ModelSelection,
): string {
  if (!option) return selection.model;
  const name = getDisplayModelName(option);
  return entry ? stripProviderName(name, entry) : name;
}

function TickedModelRow(props: {
  readonly name: string;
  readonly entry: ProviderInstanceEntry | undefined;
  readonly showBadge: boolean;
  readonly usage: PoolChoice["entries"][number]["usage"];
  readonly order: number;
  readonly count: number;
  readonly isNext: boolean;
  readonly disabled: boolean;
  readonly effort: ReactNode;
  readonly onToggle: () => void;
  readonly onMoveUp: () => void;
}) {
  const m = useMessages();
  return (
    <MenuItem
      role="menuitemcheckbox"
      aria-checked
      {...(props.order > 1 ? { "aria-keyshortcuts": "Alt+ArrowUp" } : {})}
      closeOnClick={false}
      disabled={props.disabled}
      // oxlint-disable-next-line shadcn/no-restyle -- the picker's own row metrics, so these rows line up with the list below
      className="h-8 min-h-8 py-0 text-base font-normal has-[>*>[data-model-row-control]>[data-open]]:bg-accent sm:min-h-8 sm:text-base"
      onClick={props.onToggle}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp" && event.altKey) {
          event.preventBaseUIHandler();
          event.preventDefault();
          event.stopPropagation();
          props.onMoveUp();
        } else if (event.key === "ArrowRight") {
          const control = event.currentTarget.querySelector<HTMLElement>(
            "[data-model-row-control] button",
          );
          if (!control) return;
          event.preventDefault();
          control.click();
        }
      }}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <ModelRowCheckbox
          order={props.order}
          count={props.count}
          disabled={props.disabled}
          onToggle={props.onToggle}
        />
        {props.entry ? (
          <ModelPickerProviderGlyph entry={props.entry} showBadge={props.showBadge} />
        ) : (
          <LayersIcon className="size-4 shrink-0" />
        )}
        <span className="min-w-0 truncate">{props.name}</span>
        {props.isNext ? (
          <span className="shrink-0 text-xs font-medium text-success">{m(copy.next)}</span>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {props.order > 1 ? (
          <SharedTooltipTrigger
            label={m(copy.move)}
            render={
              <Button
                {...rowButtonProps}
                variant="ghost"
                size="icon-xs"
                disabled={props.disabled}
                aria-label={m(copy.move)}
                onClick={(event) => {
                  event.stopPropagation();
                  props.onMoveUp();
                }}
              />
            }
          >
            <ArrowUpIcon />
          </SharedTooltipTrigger>
        ) : null}
        <span className="flex empty:hidden" data-model-row-control="">
          {props.effort}
        </span>
        <PoolUsage usage={props.usage} provider={props.entry} short />
      </span>
    </MenuItem>
  );
}

/** What is left for a model: its lowest window on a ticked row, every window otherwise. */
function PoolUsage(props: {
  readonly usage: PoolChoice["entries"][number]["usage"];
  readonly provider: ProviderInstanceEntry | undefined;
  readonly short?: boolean;
}) {
  const m = useMessages();
  const { usage } = props;
  if (usage.status === "unavailable")
    return (
      <Badge variant="outline" size="sm">
        {m(copy.unavailable)}
      </Badge>
    );
  if (usage.status !== "known")
    return <span className="shrink-0 text-xs text-muted-foreground">{m(copy.unknown)}</span>;
  const windows = usage.windows.map((window) => ({
    id: window.id,
    left: Math.floor(100 - window.usedPercent),
    label: poolWindowLabel(window),
  }));
  const shown = props.short
    ? [{ id: usage.binding.id, left: Math.floor(usage.left), label: `${Math.floor(usage.left)}%` }]
    : windows;
  return (
    <SharedTooltipTrigger
      label={[props.provider?.displayName, ...windows.map((window) => window.label)]
        .filter(Boolean)
        .join(" · ")}
      render={
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums" />
      }
    >
      {shown.map((window) => (
        <span key={window.id} className="flex items-center gap-1.5">
          {window.label}
          {/* On a phone the number alone, so a ticked row keeps room for its name. */}
          <span className={props.short ? "max-sm:hidden" : undefined}>
            <UsageCircleMeter showUsed={false} remaining={window.left} />
          </span>
        </span>
      ))}
    </SharedTooltipTrigger>
  );
}
