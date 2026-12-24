/**
 * A model row's effort: the value button and the menu it opens — see
 * `.fork/customizations.yaml#fork-model-picker`. Shared by the composer's picker and a project's
 * models for new threads, which draws it as a dropdown.
 */
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import {
  applyClaudePromptEffortPrefix,
  buildProviderOptionSelectionsFromDescriptors,
  getProviderOptionCurrentValue,
} from "@t3tools/shared/model";
import { Fragment, type ReactNode, type Ref, useRef } from "react";

import { useApplyThreadModelPick } from "~/components/chat/useApplyThreadModelPick";
import { cn } from "~/lib/utils";
import { composerFloatingLayerProps } from "../components/chat/composerEventScope";
import { CheckboxMark } from "../components/ui/checkbox";
import {
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
  MenuSub,
} from "../components/ui/menu";
import { useComposerDraftStore } from "../composerDraftStore";
import type {
  ComposerModelTraits,
  ComposerModelTraitsInput,
  SelectDescriptor,
  TraitToggle,
} from "./composerModelTraits";
import { ChevronDownIcon, ChevronsUpDownIcon } from "./icons/lucide-hugeicons";
import { rowButtonProps } from "./modelRowControl";
import { TRAIT_PRESENTATION } from "./traitPresentation";

const ULTRATHINK_PROMPT_PREFIX = "Ultrathink:\n";

function replaceDescriptorCurrentValue(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
  descriptorId: string,
  currentValue: string | boolean,
): ReadonlyArray<ProviderOptionDescriptor> {
  return descriptors.map((descriptor) =>
    descriptor.id !== descriptorId
      ? descriptor
      : descriptor.type === "boolean"
        ? { ...descriptor, ...(typeof currentValue === "boolean" ? { currentValue } : {}) }
        : { ...descriptor, ...(typeof currentValue === "string" ? { currentValue } : {}) },
  );
}

function TraitIcon(props: { id: string; className: string }) {
  const Icon = TRAIT_PRESENTATION[props.id]?.icon;
  return Icon ? <Icon aria-hidden className={props.className} /> : null;
}

/** A value on a model row, laid out the same on the selected row and in previews. */
export const EFFORT_VALUE_CLASS =
  "flex h-6 shrink-0 cursor-pointer items-center gap-0.5 rounded-sm px-1 text-base outline-none hover:bg-foreground/10";
/** Rules a section off edge to edge, through the popup's and the menu's 4px insets. */
const SECTION_RULE_CLASS = "-mx-2 my-1";

type Traits = NonNullable<ComposerModelTraits>;

/** Writes match upstream's traits menu: same draft-store options, same Ultrathink prefix. */
function useTraitWrites(input: ComposerModelTraitsInput, traits: Traits) {
  const { descriptors, primarySelectId } = traits;
  const setProviderModelOptions = useComposerDraftStore((store) => store.setProviderModelOptions);
  const applyThreadModelPick = useApplyThreadModelPick();

  const updateDescriptors = (next: ReadonlyArray<ProviderOptionDescriptor>) => {
    const options = buildProviderOptionSelectionsFromDescriptors(next);
    if (input.onModelOptionsChange) {
      input.onModelOptionsChange(options);
      return;
    }
    const target = input.threadRef ?? input.draftId;
    if (!target) return;
    setProviderModelOptions(target, input.provider, options, {
      ...(input.instanceId ? { instanceId: input.instanceId } : {}),
      model: input.model,
      persistSticky: true,
    });
    // A thread's pick reaches the server now, as upstream's TraitsPicker does; a draft's waits for send.
    if (input.threadRef) void applyThreadModelPick(input.threadRef);
  };

  // Upstream's select semantics: Ultrathink is a prompt prefix, not a stored
  // option, and leaving it strips the prefix again.
  const selectOption = (descriptor: SelectDescriptor, value: string) => {
    if (descriptor.promptInjectedValues?.includes(value)) {
      input.onPromptEdit((prompt) =>
        prompt.trim().length === 0
          ? ULTRATHINK_PROMPT_PREFIX
          : applyClaudePromptEffortPrefix(prompt, "ultrathink"),
      );
      return;
    }
    const isPrimary = descriptor.id === primarySelectId;
    if (traits.ultrathinkInBodyText && isPrimary) return;
    if (traits.ultrathinkPromptControlled && isPrimary) {
      input.onPromptEdit((prompt) => prompt.replace(/^Ultrathink:\s*/i, ""));
    }
    updateDescriptors(replaceDescriptorCurrentValue(descriptors, descriptor.id, value));
  };

  const setToggle = (toggle: TraitToggle, checked: boolean) => {
    if (toggle.values && toggle.descriptor.type === "select") {
      selectOption(toggle.descriptor, checked ? toggle.values.on : toggle.values.off);
      return;
    }
    updateDescriptors(replaceDescriptorCurrentValue(descriptors, toggle.descriptor.id, checked));
  };

  return { selectOption, setToggle };
}

/** A section of the menu: a header ruled off above a select's values. */
function SelectSection(props: {
  title: string;
  descriptor: SelectDescriptor;
  value: string | undefined;
  disabled?: boolean;
  note?: ReactNode;
  /** Every click, the checked value's too: a click on a value always closes the menu. */
  onChoose: (optionId: string) => void;
}) {
  return (
    <>
      <div data-fork-option-menu-label="" className="px-2 pb-1 text-base text-muted-foreground">
        {props.title}
      </div>
      {props.note}
      {/* oxlint-disable-next-line shadcn/no-restyle -- a 1px gap, so a hovered value never touches the checked one; the group draws nothing else */}
      <MenuRadioGroup className="grid gap-px" aria-label={props.title} value={props.value ?? null}>
        {props.descriptor.options.map((option) => (
          <MenuRadioItem
            key={option.id}
            value={option.id}
            disabled={props.disabled}
            closeOnClick={false}
            onClick={() => props.onChoose(option.id)}
          >
            <span className="flex w-full items-center gap-3 text-base">
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.isDefault ? <span className="text-muted-foreground">Default</span> : null}
              <span className="flex size-4 shrink-0 items-center justify-center">
                <MenuRadioItemIndicator />
              </span>
            </span>
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </>
  );
}

/** The selected row's value: its effort, led by the icon of each toggle that is on. A project's
    models for new threads draw it as a dropdown, `quiet` on a row that is not ticked. */
export function EffortValue({
  ref,
  traits,
  open,
  onToggle,
  dropdown = false,
  quiet = false,
}: {
  traits: Traits;
  open: boolean;
  onToggle: (button: HTMLButtonElement, byKeyboard: boolean) => void;
  ref?: Ref<HTMLButtonElement>;
  dropdown?: boolean;
  quiet?: boolean;
}) {
  const togglesOn = traits.toggles.filter((toggle) => toggle.checked);
  const valueLabel = traits.effort?.level?.label ?? "Options";
  return (
    <button
      {...rowButtonProps}
      ref={ref}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-label={[
        `${traits.effort ? "Effort" : "Options"}: ${valueLabel}`,
        ...togglesOn.map((toggle) => `${toggle.label} on`),
      ].join(", ")}
      {...(open ? { "data-open": "" } : {})}
      // A white wash a step past the lit row's, like the pin's, while hovered or open.
      className={cn(
        EFFORT_VALUE_CLASS,
        "data-open:bg-foreground/10",
        quiet ? "text-muted-foreground" : "text-foreground",
      )}
      onClick={(event) => {
        event.stopPropagation();
        // A row's ArrowRight clicks it from script, which counts no presses.
        onToggle(event.currentTarget, event.detail === 0);
      }}
    >
      {togglesOn.map((toggle) => (
        <TraitIcon
          key={toggle.descriptor.id}
          id={toggle.descriptor.id}
          className="mr-1 size-4 text-muted-foreground"
        />
      ))}
      {dropdown ? null : (
        <ChevronsUpDownIcon aria-hidden className="size-4 text-muted-foreground" />
      )}
      <span className="max-w-28 truncate">{valueLabel}</span>
      {dropdown ? <ChevronDownIcon aria-hidden className="size-3.5 text-muted-foreground" /> : null}
    </button>
  );
}

/**
 * The effort menu, laid out like the permissions menu: the levels under an "Effort" header, any
 * other select as its own section, then the toggles as checkbox rows.
 */
export function EffortMenu(props: {
  input: ComposerModelTraitsInput;
  traits: Traits;
  anchor: HTMLButtonElement | null;
  open: boolean;
  onClose: () => void;
  composerOwned: boolean;
  /** Hangs below its value, rather than sit centred above it. */
  dropdown?: boolean;
  /** Opened from the keyboard: focus starts on the current level and ends back on the row. */
  takesFocus?: boolean;
  /** The model is not picked yet: choosing the level it already shows picks it. */
  writesCurrent?: boolean;
}) {
  const { traits, anchor } = props;
  const { effort, selects, toggles } = traits;
  const { selectOption, setToggle } = useTraitWrites(props.input, traits);
  const options = useRef<HTMLDivElement>(null);
  // A value click closes the menu (and writes when it changes the value); a checkbox keeps it
  // open, so the check is seen to change.
  const choose = (descriptor: SelectDescriptor, current: string | undefined, optionId: string) => {
    props.onClose();
    if (optionId !== current || props.writesCurrent) selectOption(descriptor, optionId);
  };

  return (
    <MenuSub
      open={props.open && anchor !== null}
      onOpenChange={(next, details) => {
        // A press on the value is its own click, which toggles the menu itself.
        const target = details.event?.target;
        if (!next && target instanceof Node && anchor?.contains(target)) return;
        if (!next) props.onClose();
      }}
    >
      {/* Stamped like the model menu: its wheel lock and focus checks count this popup in, and in
          the composer it joins the floating layer (Glass surfaces, resting-composer focus). */}
      <MenuPopup
        anchor={anchor}
        side={props.dropdown ? "bottom" : "top"}
        align={props.dropdown ? "end" : "center"}
        sideOffset={4}
        width="content"
        data-model-picker-content="true"
        {...(props.takesFocus
          ? {
              initialFocus: () =>
                options.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? true,
              finalFocus: () => anchor?.closest<HTMLElement>('[role^="menuitem"]') ?? true,
            }
          : {})}
        {...(props.composerOwned ? composerFloatingLayerProps : {})}
      >
        <div ref={options} data-fork-option-menu="" className="grid min-w-52 gap-0.5 p-1">
          {effort ? (
            <SelectSection
              title="Effort"
              descriptor={effort.descriptor}
              value={effort.level?.id}
              disabled={effort.locked}
              note={
                effort.locked ? (
                  <p className="max-w-52 px-2 pb-1 text-base text-muted-foreground">
                    Remove &quot;ultrathink&quot; from your prompt to change the effort.
                  </p>
                ) : null
              }
              onChoose={(optionId) => choose(effort.descriptor, effort.level?.id, optionId)}
            />
          ) : null}
          {selects.map((descriptor, index) => {
            const current = getProviderOptionCurrentValue(descriptor);
            const value = typeof current === "string" ? current : undefined;
            return (
              <Fragment key={descriptor.id}>
                {effort || index > 0 ? <MenuSeparator className={SECTION_RULE_CLASS} /> : null}
                <SelectSection
                  title={descriptor.label}
                  descriptor={descriptor}
                  value={value}
                  onChoose={(optionId) => choose(descriptor, value, optionId)}
                />
              </Fragment>
            );
          })}
          {toggles.length > 0 ? (
            <>
              {effort || selects.length > 0 ? (
                <MenuSeparator className={SECTION_RULE_CLASS} />
              ) : null}
              <div className="grid gap-px">
                {toggles.map((toggle) => (
                  // The menu's own checkbox row draws its check on the left; this one keeps
                  // the row's slot (so it lights like every row) with a checkbox on the right.
                  <MenuPrimitive.CheckboxItem
                    key={toggle.descriptor.id}
                    data-slot="menu-checkbox-item"
                    checked={toggle.checked}
                    closeOnClick={false}
                    onCheckedChange={(checked) => setToggle(toggle, checked)}
                    className="flex min-h-8 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-base text-foreground outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <TraitIcon
                      id={toggle.descriptor.id}
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="min-w-0 flex-1 truncate">{toggle.label}</span>
                    <CheckboxMark checked={toggle.checked} />
                  </MenuPrimitive.CheckboxItem>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </MenuPopup>
    </MenuSub>
  );
}
