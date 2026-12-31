// oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
/**
 * The composer's model menu — see `.fork/customizations.yaml#fork-model-picker`. It lists
 * settings: Provider and Model from here, then the host's, each opening its choices in a submenu
 * (modelMenuCascade). Its models, search and rows are ModelPickerContent's own.
 */
import { useGT } from "gt-react";
import * as Schema from "effect/Schema";
import { useState } from "react";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { providerModelKey } from "@t3tools/client-runtime/model-ordering";

// Through the alias: a relative import type-checks against upstream's module, not the shadow.
import {
  type ModelPickerItem,
  type ModelPickerListProps,
  type ModelPickerScope,
  TOOLTIP_CLASS,
  TOOLTIP_TEXT_CLASS,
  unavailableKind,
  useModelPickerModels,
  useModelPickerRows,
} from "~/components/chat/ModelPickerContent";
import { getDisplayModelName } from "~/components/chat/providerIconUtils";
import {
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
} from "~/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "~/components/ui/tooltip";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";
import type { ProviderInstanceEntry } from "~/providerInstances";

import { ChevronRightIcon, PinIcon } from "./icons/lucide-hugeicons";
import {
  CascadeBackItem,
  CascadeSubmenu,
  type MenuCascade,
  type MenuCascadeSection,
  ModelMenuCascade,
  useIsCascadeNarrow,
} from "./modelMenuCascade";
import { stripProviderName } from "./modelPickerDisplayName";
import { ROW_CLASS } from "./modelRowControl";

/** Where the list must start for the legacy menu (w-54) to fit beside it, gap and margins included. */
const LEGACY_ROOM = 230;

/** It stays on Pinned between opens when it was left there. */
const BROWSE_PINNED_KEY = "t3code:fork:model-menu-pinned:v1";

export function CascadeModelPicker(props: ModelPickerListProps & { cascade: MenuCascade }) {
  const gt = useGT();
  const { cascade, getModelDisabledReason, modelOptionsByInstance } = props;
  const openSection = cascade.onOpenChange;
  const [browsePinned, setBrowsePinned] = useLocalStorage(BROWSE_PINNED_KEY, false, Schema.Boolean);
  const isCascadeNarrow = useIsCascadeNarrow();
  // It follows the current model's provider unless it was left on Pinned.
  const models = useModelPickerModels(props, browsePinned);
  const {
    activeEntry,
    activeModel,
    activeModelSlug,
    contentRef,
    describeProvider,
    favoriteModels,
    favoritesSet,
    focusSearchInput,
    handleModelSelect,
    isLegacyModel,
    isSearching,
    lockedDisabledInstanceIds,
    modelsForInstance,
    providerEntries,
    renderProviderGlyph,
    scope,
    scopeEntry,
    searchQuery,
    selectedModelKeys,
    setSearchQuery,
    setShowLegacy,
    setStoredScope,
    showLegacy,
    view,
  } = models;

  // Leaving Model, by a row, a shortcut or Escape, drops its search and closes its legacy models.
  if (cascade.open?.id !== "model" && (searchQuery !== "" || showLegacy)) {
    setSearchQuery("");
    setShowLegacy(false);
  }
  const [legacyFits, setLegacyFits] = useState(true);
  /** Legacy models replace the list, under a Back row, where a third menu has no room beside it. */
  const legacyDrillsIn = isCascadeNarrow || !legacyFits;
  const onLegacyPage = legacyDrillsIn && showLegacy && !isSearching;
  const measureLegacyRoom = (list: HTMLDivElement | null) => {
    if (!list) return;
    const opensLeft = cascade.composerOwned;
    // The popup is placed a frame after it mounts.
    const frame = view.requestAnimationFrame(() => {
      const { left, right } = list.getBoundingClientRect();
      setLegacyFits((opensLeft ? left : view.innerWidth - right) >= LEGACY_ROOM);
    });
    return () => view.cancelAnimationFrame(frame);
  };
  /** The row that opened the list is gone, so its keys would miss the list; see selectScope for the frame. */
  const focusAfterSwap = (row: HTMLElement | null) => {
    if (row) view.requestAnimationFrame(() => row.focus({ preventScroll: true }));
  };
  const selectScope = (next: ModelPickerScope) => {
    setSearchQuery("");
    setStoredScope(next);
    setBrowsePinned(next === "favorites");
    setShowLegacy(false);
  };

  // A pick closes the models and leaves the menu open, on Pinned if it was picked there.
  const chooseModel = (model: ModelPickerItem, shift = false) => {
    const selectedSlug = handleModelSelect(model.slug, model.instanceId, shift);
    if (selectedSlug === null || shift) return selectedSlug;
    const staysPinned =
      scope === "favorites" && favoritesSet.has(providerModelKey(model.instanceId, model.slug));
    selectScope(staysPinned ? "favorites" : model.instanceId);
    openSection(null);
    return selectedSlug;
  };

  /** Why none of a provider's models can be picked in this thread, as for another account's. */
  const blockedModelsReason = (instanceId: ProviderInstanceId) => {
    if (instanceId === props.activeInstanceId) return null;
    const reasons = modelsForInstance(instanceId).all.map(
      (model) => getModelDisabledReason?.(instanceId, model.slug) ?? null,
    );
    return reasons.every((reason) => reason !== null) ? (reasons[0] ?? null) : null;
  };

  const cycleProvider = (direction: 1 | -1) => {
    const blocked = providerEntries
      .map((entry) => entry.instanceId)
      .filter((instanceId) => blockedModelsReason(instanceId) !== null);
    const next = models.adjacentScope(
      direction,
      new Set([...(lockedDisabledInstanceIds ?? []), ...blocked]),
    );
    selectScope(next);
    openSection({ id: "model" });
    models.announceScope(next);
  };

  const {
    redirectTypingToSearch,
    renderInstanceModels,
    renderModelItem,
    renderSearchResults,
    searchField,
  } = useModelPickerRows(props, models, {
    chooseModel,
    cycleProvider,
    jumpModels:
      onLegacyPage && scope !== "favorites" ? modelsForInstance(scope).legacy : models.listedModels,
    onTyped: () => {
      if (cascade.open?.id === "model" && !onLegacyPage) {
        focusSearchInput();
        return;
      }
      openSection({ id: "model" });
      // The field mounts with its submenu, or as the legacy page gives way to the results.
      view.requestAnimationFrame(focusSearchInput);
      view.setTimeout(focusSearchInput, 0);
    },
  });

  const renderLegacy = (legacy: ReadonlyArray<ModelPickerItem>) => {
    const label = (
      <>
        <span className="min-w-0 truncate">Legacy models</span>
        <span className="flex-1 text-end text-muted-foreground">{legacy.length}</span>
      </>
    );
    return legacyDrillsIn ? (
      <MenuItem
        closeOnClick={false}
        tone="muted"
        className={ROW_CLASS}
        onClick={() => setShowLegacy(true)}
      >
        {label}
        <ChevronRightIcon aria-hidden className="-me-0.5" />
      </MenuItem>
    ) : (
      <CascadeSubmenu
        open={showLegacy}
        onOpenChange={setShowLegacy}
        trigger={label}
        popupClassName="w-54"
        composerOwned={cascade.composerOwned}
      >
        {legacy.map((model) => renderModelItem(model, false))}
      </CascadeSubmenu>
    );
  };

  const renderModelList = () => {
    if (isSearching) return renderSearchResults();
    if (scopeEntry === "favorites") {
      return favoriteModels.length > 0 ? (
        favoriteModels.map((model) => renderModelItem(model, true))
      ) : (
        <p className="px-2 py-2 text-base text-muted-foreground">Pin a model to see it here</p>
      );
    }
    if (!onLegacyPage) return renderInstanceModels(scopeEntry, renderLegacy);
    return (
      <>
        <CascadeBackItem ref={focusAfterSwap} onClick={() => setShowLegacy(false)} />
        {modelsForInstance(scopeEntry.instanceId).legacy.map((model) =>
          renderModelItem(model, false),
        )}
      </>
    );
  };

  /** The model a provider was last used with, else its default, else its first. */
  const lastModelFor = (instanceId: ProviderInstanceId) => {
    const models = modelsForInstance(instanceId).all.filter(
      (model) => !model.isUnavailable && !getModelDisabledReason?.(instanceId, model.slug),
    );
    const last = cascade.lastUsedModel?.(instanceId);
    const fallback = modelOptionsByInstance.get(instanceId)?.find((option) => option.isDefault);
    return (
      models.find((model) => model.slug === last) ??
      models.find((model) => model.slug === fallback?.slug) ??
      models.find((model) => !isLegacyModel(model)) ??
      models[0]
    );
  };

  /** A provider switches to its last model, except in a multi-model draft, where it only browses. */
  const chooseProvider = (entry: ProviderInstanceEntry) => {
    const { instanceId } = entry;
    if (describeProvider(entry).needsSetup) {
      props.onRequestClose?.();
      props.onOpenProviderSetup?.(instanceId);
      return;
    }
    if (instanceId !== props.activeInstanceId && props.selectedModels === undefined) {
      const model = lastModelFor(instanceId);
      if (model) handleModelSelect(model.slug, instanceId);
    }
    selectScope(instanceId);
    openSection(null);
  };

  const renderProviderRow = (entry: ProviderInstanceEntry) => {
    const { isContextDisabled, needsSetup, title: status, ...described } = describeProvider(entry);
    const blockedReason = blockedModelsReason(entry.instanceId);
    const isDisabled = described.isDisabled || blockedReason !== null;
    const title = blockedReason ?? status;
    const note =
      isContextDisabled || blockedReason !== null
        ? "New thread only"
        : needsSetup
          ? "Set up"
          : isDisabled
            ? unavailableKind(entry)
            : null;
    const label = (
      <>
        <span className="flex shrink-0" aria-hidden>
          {renderProviderGlyph(entry)}
        </span>
        <span className="min-w-0 flex-1 truncate">{entry.displayName}</span>
        {note ? <span className="shrink-0 text-sm text-muted-foreground">{note}</span> : null}
      </>
    );
    return (
      <MenuRadioItem
        key={entry.instanceId}
        value={entry.instanceId}
        disabled={isDisabled}
        closeOnClick={false}
        className={cn(isDisabled && "data-disabled:pointer-events-auto")}
        onClick={() => chooseProvider(entry)}
      >
        <span className="flex items-center gap-2 text-base">
          {note ? (
            <Tooltip>
              <TooltipTrigger render={<span className="flex min-w-0 flex-1 items-center gap-2" />}>
                {label}
              </TooltipTrigger>
              <TooltipPopup side="left" align="center" className={TOOLTIP_CLASS}>
                <span className={TOOLTIP_TEXT_CLASS}>{title}</span>
              </TooltipPopup>
            </Tooltip>
          ) : (
            label
          )}
          <MenuRadioItemIndicator />
        </span>
      </MenuRadioItem>
    );
  };

  const providerSection: MenuCascadeSection = {
    id: "provider",
    label: "Provider",
    popupClassName: "w-59",
    value: (
      <>
        <span className="flex shrink-0" aria-hidden>
          {scopeEntry === "favorites" ? (
            <PinIcon className="size-4" />
          ) : (
            renderProviderGlyph(scopeEntry)
          )}
        </span>
        <span className="truncate">
          {scopeEntry === "favorites" ? gt`Pinned` : scopeEntry.displayName}
        </span>
      </>
    ),
    render: (done) => (
      <MenuRadioGroup aria-label="Provider" value={scope}>
        <MenuRadioItem
          value="favorites"
          closeOnClick={false}
          onClick={() => {
            selectScope("favorites");
            done();
          }}
        >
          <span className="flex items-center gap-2 text-base">
            <span className="flex w-4 shrink-0 justify-center text-muted-foreground" aria-hidden>
              <PinIcon className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate">{gt`Pinned`}</span>
            <MenuRadioItemIndicator />
          </span>
        </MenuRadioItem>
        <MenuSeparator className="-mx-1" />
        {providerEntries.map(renderProviderRow)}
      </MenuRadioGroup>
    ),
  };

  const activeModelName =
    activeModel && activeEntry
      ? stripProviderName(getDisplayModelName(activeModel), {
          driverKind: activeEntry.driverKind,
          displayName: activeEntry.displayName,
        })
      : activeModelSlug || gt`Choose model`;
  const modelSection: MenuCascadeSection = {
    id: "model",
    label: "Model",
    popupClassName: "w-62",
    ownsBack: onLegacyPage,
    value:
      selectedModelKeys && selectedModelKeys.length > 1
        ? `${selectedModelKeys.length} models`
        : activeModelName,
    render: () => (
      <div
        ref={measureLegacyRoom}
        className="flex flex-col gap-1"
        data-fork-model-picker="list"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !onLegacyPage) return;
          event.preventDefault();
          event.stopPropagation();
          setShowLegacy(false);
        }}
      >
        {onLegacyPage ? null : searchField}
        <div className="flex max-h-80 min-h-0 flex-col overflow-y-auto">{renderModelList()}</div>
      </div>
    ),
  };

  return (
    <TooltipProvider>
      <div
        ref={contentRef}
        data-model-picker-content="true"
        data-fork-model-picker="true"
        onKeyDownCapture={redirectTypingToSearch}
      >
        <ModelMenuCascade
          {...cascade}
          sections={[providerSection, modelSection, ...cascade.sections]}
        />
      </div>
    </TooltipProvider>
  );
}
