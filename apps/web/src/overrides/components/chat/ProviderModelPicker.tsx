/**
 * Fork shadow of upstream's ProviderModelPicker — see
 * `.fork/customizations.yaml#fork-model-picker`.
 *
 * Upstream's file with three changes. The Popover shell becomes a Base UI
 * Menu whose content ModelPickerContent's shadow renders. Non-modal like the popover
 * it replaces; upstream's own wheel/touch lock still guards the page.
 * The trigger shows the same ModelPickerProviderGlyph used in the menu and
 * drops the provider name ("Opus 5.5", not "Claude Opus 5.5"). And an
 * optional `cascade` (the composer's ComposerModelPicker fills it) turns the
 * menu into a list of settings with a submenu each, Provider and Model first,
 * and keeps it open on a pick; `traitsLabel` adds the reasoning to the trigger.
 *
 * The `compact` prop (dropped upstream in #11002, since restored) caps the
 * trigger's width from the fork's footer (custom/composerModelSlotCompact.ts)
 * instead of letting the composer's controls layout size it; the fork keeps
 * the max width on the composer's trigger too, where upstream lifts it.
 */
import { ANTIGRAVITY_DEFAULT_MODEL } from "@t3tools/contracts/model";
import type { ProviderInstanceId, ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { T, useGT, plural, part } from "gt-react";
import { createContext, memo, useEffect, useEffectEvent, useRef, useState } from "react";
import { Badge } from "../ui/badge";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";
import { isElementOfAnyWindow } from "~/lib/ownerWindow";
import { cn } from "~/lib/utils";
import { ModelPickerProviderGlyph } from "~/custom/icons/ModelPickerProviderGlyph";
import { useIsInletActive } from "~/custom/forkActivePalette";
import { isPermissionsChipPress } from "~/custom/PermissionsModelMenuChip";
import {
  type MenuCascade,
  type MenuCascadeOpen,
  type MenuCascadeSection,
  useIsCascadeNarrow,
  takeOpenToModel,
} from "~/custom/modelMenuCascade";
import { composerTriggerModelName, pickerTriggerModelName } from "~/custom/modelPickerDisplayName";
import { useRefreshModelCatalog } from "~/custom/useRefreshModelCatalog";
import { ModelPickerContent, resolveModelPickerSelectedModel } from "./ModelPickerContent";
import { retainedModelWhileProviderLocked } from "./ProviderModelPicker.logic";
import { ChatGptSharingControl } from "./ChatGptSharingControl";
import { ModelEsque, getDisplayModelName } from "./providerIconUtils";
import {
  resolveProviderInstanceInitials,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { takeOpenTarget, useComposerMenuProps } from "./composerEventScope";
import { shortcutLabelForCommand } from "../../keybindings";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

/** Holds the page still behind the open picker; its lifetime is the popup element's. */
export function lockBackgroundScroll(popup: HTMLElement | null) {
  if (!popup) return;
  const ownerDocument = popup.ownerDocument;
  const ownerWindow = ownerDocument.defaultView ?? window;
  const { documentElement, body } = ownerDocument;
  const previousDocumentOverscrollBehavior = documentElement.style.overscrollBehavior;
  const previousBodyOverflow = body.style.overflow;
  const previousBodyPaddingRight = body.style.paddingRight;
  const scrollbarWidth = ownerWindow.innerWidth - documentElement.clientWidth;

  documentElement.style.overscrollBehavior = "contain";
  body.style.overflow = "hidden";
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${scrollbarWidth}px`;
  }

  const shouldAllowOverlayScroll = (target: EventTarget | null) => {
    return isElementOfAnyWindow(target) && target.closest("[data-model-picker-content]");
  };
  const preventBackgroundWheel = (event: WheelEvent) => {
    if (shouldAllowOverlayScroll(event.target)) {
      return;
    }
    event.preventDefault();
  };
  const preventBackgroundTouchMove = (event: TouchEvent) => {
    if (shouldAllowOverlayScroll(event.target)) {
      return;
    }
    event.preventDefault();
  };

  ownerDocument.addEventListener("wheel", preventBackgroundWheel, {
    capture: true,
    passive: false,
  });
  ownerDocument.addEventListener("touchmove", preventBackgroundTouchMove, {
    capture: true,
    passive: false,
  });

  return () => {
    ownerDocument.removeEventListener("wheel", preventBackgroundWheel, { capture: true });
    ownerDocument.removeEventListener("touchmove", preventBackgroundTouchMove, { capture: true });
    documentElement.style.overscrollBehavior = previousDocumentOverscrollBehavior;
    body.style.overflow = previousBodyOverflow;
    body.style.paddingRight = previousBodyPaddingRight;
  };
}

/* fork:begin fork-model-picker — see .fork/customizations.yaml#fork-model-picker
   Upstream's docked effort column (ComposerModelEffort) imports this; the fork never docks
   one, so nothing provides it and the column reads the default. */
export const DockedPickerContext = createContext<{ modelLabel: string }>({ modelLabel: "" });
/* fork:end fork-model-picker */

export const ProviderModelPicker = memo(function ProviderModelPicker(props: {
  environmentId: EnvironmentId | null;
  workspaceCwd?: string | null;
  activeInstanceId: ProviderInstanceId;
  model: string;
  selectedModels?: ReadonlyArray<{ instanceId: ProviderInstanceId; model: string }>;
  onToggleModel?: (instanceId: ProviderInstanceId, model: string) => void;
  lockedProvider: ProviderDriverKind | null;
  lockedContinuationGroupKey?: string | null;
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  keybindings?: ResolvedKeybindingsConfig;
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  activeProviderIconClassName?: string;
  instanceIndicatorBackground?: string;
  size?: ComposerControlSize;
  /** Fork-only (see the header): the composer's narrow-footer width cap. */
  compact?: boolean;
  isComposerOwned?: boolean;
  disabled?: boolean;
  terminalOpen?: boolean;
  open?: boolean;
  triggerClassName?: string;
  triggerLabel?: string;
  triggerAriaLabel?: string;
  onOpenChange?: (open: boolean) => void;
  onOpenProviderSetup?: (instanceId: ProviderInstanceId) => void;
  getModelDisabledReason?: (instanceId: ProviderInstanceId, model: string) => string | null;
  onInstanceModelChange: (instanceId: ProviderInstanceId, model: string) => void;
  /** The selected model's reasoning, after its name on the trigger. */
  traitsLabel?: string;
  /**
   * Lists settings in place of the models, each with its choices in a submenu: Provider, Model,
   * then these. A pick keeps the menu open, since effort usually follows a new model.
   */
  cascade?: ReadonlyArray<MenuCascadeSection>;
  /** The model last picked on a provider, which choosing it in the cascade brings back. */
  lastUsedModel?: MenuCascade["lastUsedModel"];
}) {
  const composerFloatingLayerProps = useComposerMenuProps();
  const [uncontrolledIsMenuOpen, setUncontrolledIsMenuOpen] = useState(false);
  const isMenuOpen = props.open ?? uncontrolledIsMenuOpen;
  const refreshModelCatalog = useEffectEvent(useRefreshModelCatalog(props.environmentId));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the server for newly released models on every open; a parent, a keybinding or the palette can open the picker, so no one handler sees them all
  useEffect(() => {
    if (isMenuOpen) refreshModelCatalog();
  }, [isMenuOpen]);
  const gt = useGT();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isCascadeNarrow = useIsCascadeNarrow();
  const [openSection, setOpenSection] = useState<MenuCascadeOpen>(null);
  if (!isMenuOpen && openSection !== null) setOpenSection(null);
  /** The setting a shortcut or the permission chip asked for, when this model has it to change. */
  const takeOpenSection = (): MenuCascadeOpen => {
    const trigger = triggerRef.current;
    if (takeOpenToModel(trigger)) return { id: "model", takesFocus: true };
    const id = takeOpenTarget(trigger);
    return id && props.cascade?.some((section) => section.id === id && !section.disabled)
      ? { id, takesFocus: true }
      : null;
  };
  const size = props.size ?? "sm";

  const activeEntry =
    props.instanceEntries.find((entry) => entry.instanceId === props.activeInstanceId) ?? null;

  const activeInstanceId = props.activeInstanceId;
  const selectedInstanceOptions = props.modelOptionsByInstance.get(activeInstanceId) ?? [];
  const selectedModel =
    resolveModelPickerSelectedModel({
      driverKind: activeEntry?.driverKind,
      model: props.model,
      options: selectedInstanceOptions,
    }) ??
    retainedModelWhileProviderLocked(activeEntry, props.model) ??
    (activeEntry?.driverKind === "opencode" || activeEntry?.driverKind === "antigravity"
      ? undefined
      : selectedInstanceOptions[0]);
  // The composer's trigger shows no provider icon, so its label names the provider when it must.
  const labelModel = (model: ModelEsque, entry: ProviderInstanceEntry | null | undefined) =>
    props.isComposerOwned
      ? composerTriggerModelName(model, entry, props.instanceEntries, props.modelOptionsByInstance)
      : pickerTriggerModelName(model, entry);
  const triggerTitle = selectedModel
    ? labelModel(selectedModel, activeEntry)
    : props.model === ANTIGRAVITY_DEFAULT_MODEL
      ? gt`Choose model`
      : props.model || gt`Choose model`;
  const withUnavailable = (model: string, isUnavailable: boolean | undefined) =>
    isUnavailable ? gt`${{ model }} (Unavailable)` : model;
  const triggerLabel = selectedModel
    ? withUnavailable(getDisplayModelName(selectedModel), selectedModel.isUnavailable)
    : triggerTitle;
  const showInstanceBadge =
    activeEntry !== null && shouldShowInstanceBadge(activeEntry, props.instanceEntries);
  const instanceBadgeText =
    activeEntry !== null && showInstanceBadge
      ? resolveProviderInstanceInitials(activeEntry, props.instanceEntries)
      : undefined;

  const floatingLayerProps = props.isComposerOwned ? composerFloatingLayerProps : {};

  const setIsMenuOpen = (open: boolean) => {
    props.onOpenChange?.(open);
    if (props.open === undefined) {
      setUncontrolledIsMenuOpen(open);
    }
  };

  const handleInstanceModelChange = (instanceId: ProviderInstanceId, model: string) => {
    if (props.disabled) return;
    props.onInstanceModelChange(instanceId, model);
    if (!props.cascade) setIsMenuOpen(false);
  };

  const shortcutLabel = props.keybindings
    ? shortcutLabelForCommand(props.keybindings, "modelPicker.toggle")
    : null;
  const selectedEntries = props.selectedModels?.map((selection) => {
    const entry = props.instanceEntries.find(
      (candidate) => candidate.instanceId === selection.instanceId,
    );
    const model = resolveModelPickerSelectedModel({
      driverKind: entry?.driverKind,
      model: selection.model,
      options: props.modelOptionsByInstance.get(selection.instanceId) ?? [],
    });
    // Same name as the single trigger title; the tooltip keeps the full names.
    const modelName = model ? labelModel(model, entry) : selection.model;
    return {
      ...selection,
      entry,
      label: model ? withUnavailable(modelName, model.isUnavailable) : modelName,
      fullLabel: model
        ? withUnavailable(getDisplayModelName(model), model.isUnavailable)
        : selection.model,
    };
  });
  const multipleLabel = selectedEntries
    ? selectedEntries.length === 0
      ? gt`Choose models`
      : selectedEntries.length > 2
        ? gt`${plural(
            { count: selectedEntries.length - 2 },
            {
              one: part`${{
                models: selectedEntries
                  .slice(0, 2)
                  .map((selection) => selection.label)
                  .join(", "),
              }}, ${{ count: selectedEntries.length - 2 }} more`,
              other: part`${{
                models: selectedEntries
                  .slice(0, 2)
                  .map((selection) => selection.label)
                  .join(", "),
              }}, ${{ count: selectedEntries.length - 2 }} more`,
            },
          )}`
        : selectedEntries.map((selection) => selection.label).join(", ")
    : undefined;
  const allModelNames = selectedEntries
    ? selectedEntries.map((selection) => selection.fullLabel).join(", ") || gt`Choose models`
    : undefined;
  const triggerTooltipContent = shortcutLabel
    ? `${props.triggerLabel ?? allModelNames ?? triggerLabel} · ${shortcutLabel}`
    : (props.triggerLabel ?? allModelNames ?? triggerLabel);
  // Inlet's open composer menu hangs from this button as a tab, so effort holds
  // its label until close rather than resize the button and the tab with it.
  // The hold is keyed by model: a new pick is deliberate and re-takes it at once.
  const modelLabel = props.triggerLabel ?? multipleLabel ?? triggerTitle;
  const holdKey =
    useIsInletActive() && props.isComposerOwned === true && isMenuOpen ? modelLabel : null;
  const [heldTraits, setHeldTraits] = useState<{
    key: string;
    label: string | undefined;
  } | null>(null);
  if ((heldTraits?.key ?? null) !== holdKey) {
    setHeldTraits(holdKey === null ? null : { key: holdKey, label: props.traitsLabel });
  }
  const traitsLabel = heldTraits ? heldTraits.label : props.traitsLabel;

  return (
    <Menu
      modal={false}
      open={isMenuOpen}
      onOpenChange={(open, details) => {
        if (props.disabled) {
          setIsMenuOpen(false);
          return;
        }
        // A narrow screen's choices replace the list, so Escape steps back to it first.
        if (!open && details.reason === "escape-key" && isCascadeNarrow && openSection) {
          setOpenSection(null);
          return;
        }
        if (!open && isPermissionsChipPress(details.event, triggerRef.current)) return;
        setIsMenuOpen(open);
      }}
    >
      <MenuTrigger
        render={
          <ComposerControl
            ref={triggerRef}
            aria-label={
              props.triggerAriaLabel ?? props.triggerLabel ?? allModelNames ?? triggerLabel
            }
            size={size}
            data-chat-provider-model-picker="true"
            // Inlet hangs the composer's menu from this button (theme.custom.inlet-menus.css).
            data-fork-tab-trigger={props.isComposerOwned ? "" : undefined}
            // The settings whose shortcuts open this menu, each at its own submenu.
            data-composer-shortcut={
              props.isComposerOwned
                ? [
                    "modelPicker.toggle",
                    ...(props.cascade ?? []).flatMap(({ command, disabled }) =>
                      command && !disabled ? command : [],
                    ),
                  ].join(" ")
                : undefined
            }
            onClick={(event) => {
              const target = takeOpenSection();
              // Its own shortcut closes the menu; another setting's moves within it.
              if (!target || target.id === openSection?.id) return;
              // Not the menu's own handler, which would also light the first row.
              (
                event as typeof event & { preventBaseUIHandler?: () => void }
              ).preventBaseUIHandler?.();
              setOpenSection(target);
              if (!isMenuOpen) setIsMenuOpen(true);
            }}
            className={cn(
              "min-w-0 justify-between whitespace-nowrap",
              props.compact ? "max-w-42 shrink-0" : "max-w-48 shrink sm:max-w-56",
              props.triggerClassName,
            )}
            disabled={props.disabled}
          />
        }
      >
        <span
          className={cn("flex min-w-0 flex-1 items-center", size === "xs" ? "gap-1" : "gap-1.5")}
        >
          {/* An aggregate label claims no provider; several selected models
              stack their glyphs. The composer's trigger is words alone: two accounts on one
              provider keep their initials. */}
          {props.triggerLabel !== undefined ? null : props.isComposerOwned ? (
            instanceBadgeText && !selectedEntries ? (
              <span
                aria-hidden="true"
                className="shrink-0 text-muted-foreground"
                data-fork-model-account=""
              >
                {instanceBadgeText}
              </span>
            ) : null
          ) : selectedEntries ? (
            <span className="flex shrink-0 items-center -space-x-1" aria-hidden="true">
              {selectedEntries
                .slice(0, 3)
                .map((selection) =>
                  selection.entry ? (
                    <ModelPickerProviderGlyph
                      key={`${selection.instanceId}:${selection.model}`}
                      entry={selection.entry}
                      showBadge={false}
                      className="size-4 rounded-full bg-(--chat-composer-glass-surface,var(--background)) ring-2 ring-(--chat-composer-glass-surface,var(--background))"
                      iconClassName="size-4"
                    />
                  ) : null,
                )}
              {selectedEntries.length > 3 ? (
                <span className="relative z-30 flex size-4 items-center justify-center rounded-full bg-(--chat-composer-glass-surface,var(--background)) text-3xs ring-2 ring-(--chat-composer-glass-surface,var(--background))">
                  +{selectedEntries.length - 3}
                </span>
              ) : null}
            </span>
          ) : (
            <>
              {activeEntry ? (
                <ModelPickerProviderGlyph
                  entry={activeEntry}
                  showBadge={showInstanceBadge}
                  badgeText={instanceBadgeText}
                  className="size-4"
                  iconClassName={cn("size-4", props.activeProviderIconClassName)}
                  indicatorBackground={props.instanceIndicatorBackground ?? "var(--contrast-input)"}
                />
              ) : null}
            </>
          )}
          <SharedTooltipTrigger
            render={
              <span
                className="min-w-0 flex-1 overflow-hidden truncate"
                data-chat-provider-model-picker-label="true"
              />
            }
            label={
              <>
                {triggerTooltipContent}
                {/* The composer hides the provider icon, so the tooltip names
                    the instance serving the model. */}
                {activeEntry ? (
                  <span className="block text-muted-foreground">{activeEntry.displayName}</span>
                ) : null}
              </>
            }
          >
            {modelLabel}
          </SharedTooltipTrigger>
          {selectedModel?.isUnavailable && !selectedEntries && props.triggerLabel === undefined ? (
            <Badge variant="outline" size="sm">
              <T context="badge on a model that cannot be selected">Unavailable</T>
            </Badge>
          ) : null}
          {/* The resting strip (size xs) sizes this trigger down to its icon
              below 640px, so the traits label collapses there with the model
              name. Elsewhere it truncates rather than spill past the trigger's
              max width. Fast mode is part of the label text (upstream #16069). */}
          {traitsLabel ? (
            <span
              className={cn(
                "min-w-0 truncate text-muted-foreground [text-box:trim-both_cap_alphabetic] supports-[text-box:trim-both_cap_alphabetic]:py-1.5",
                size === "xs" && "@max-[640px]/composer-surface:hidden",
              )}
              data-chat-provider-model-picker-traits="true"
            >
              {traitsLabel}
            </span>
          ) : null}
        </span>
      </MenuTrigger>
      {/* The composer's trigger ends the row, so its right edge holds still
          while the label's length changes; anchor the menu there. It always
          opens above and never flips: paging to a taller provider would
          otherwise move it to the other side mid-pick (the draft composer
          sits mid-screen), so a short space scrolls the menu instead. */}
      <MenuPopup
        {...floatingLayerProps}
        aria-label={gt`Choose model`}
        ref={lockBackgroundScroll}
        align={props.isComposerOwned ? "end" : "start"}
        {...(props.isComposerOwned
          ? { side: "top" as const, collisionAvoidance: { side: "none" as const } }
          : {})}
        className={props.cascade ? "w-63 max-sm:w-75" : "w-64"}
        data-fork-tab-menu={props.isComposerOwned ? "composer" : undefined}
      >
        <ModelPickerContent
          searchInputRef={searchInputRef}
          environmentId={props.environmentId}
          workspaceCwd={props.workspaceCwd ?? null}
          activeInstanceId={activeInstanceId}
          model={props.model}
          {...(props.selectedModels !== undefined ? { selectedModels: props.selectedModels } : {})}
          {...(props.onToggleModel
            ? {
                onToggleModel: (instanceId: ProviderInstanceId, model: string) => {
                  if (!props.disabled) props.onToggleModel?.(instanceId, model);
                },
              }
            : {})}
          lockedProvider={props.lockedProvider}
          lockedContinuationGroupKey={props.lockedContinuationGroupKey ?? null}
          instanceEntries={props.instanceEntries}
          {...(props.keybindings ? { keybindings: props.keybindings } : {})}
          modelOptionsByInstance={props.modelOptionsByInstance}
          terminalOpen={props.terminalOpen ?? false}
          onRequestClose={() => setIsMenuOpen(false)}
          {...(props.onOpenProviderSetup ? { onOpenProviderSetup: props.onOpenProviderSetup } : {})}
          getModelDisabledReason={(instanceId, model) =>
            props.disabled
              ? gt`Model picker is disabled`
              : (props.getModelDisabledReason?.(instanceId, model) ?? null)
          }
          onInstanceModelChange={handleInstanceModelChange}
          {...(props.cascade
            ? {
                cascade: {
                  sections: props.cascade,
                  open: openSection,
                  onOpenChange: (next, event) => {
                    if (event && isPermissionsChipPress(event, triggerRef.current)) return;
                    setOpenSection(next);
                  },
                  composerOwned: props.isComposerOwned === true,
                  lastUsedModel: props.lastUsedModel,
                },
              }
            : {})}
        />
        {props.selectedModels === undefined ? (
          <ChatGptSharingControl provider={activeEntry?.snapshot ?? null} />
        ) : null}
      </MenuPopup>
    </Menu>
  );
});
