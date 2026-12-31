// oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
/**
 * Fork shadow of upstream's ModelPickerContent — see
 * `.fork/customizations.yaml#fork-model-picker`.
 *
 * Same export, same props as upstream, so ProviderModelPicker's import is
 * untouched; the four helpers are upstream's verbatim. The render
 * is the fork's, hosted by ProviderModelPicker's shadow in a Base UI Menu: a
 * vertical rail of provider icon tabs (Pinned, then one per provider
 * instance) beside the search field and the chosen scope's models, legacy
 * ones behind an inline toggle. It opens on Pinned when models are pinned, else on the current
 * model's provider. Typing anywhere lands in the search field, and a query
 * swaps the list for one flat, provider-agnostic list of matching models.
 * Picking a model never closes the menu from here; the host decides, since it
 * may render more below the list. Upstream's multi-model draft (Shift-click
 * or Shift+Enter toggles a model into `selectedModels`) works the same way,
 * and its provider-cycling shortcuts step the provider tabs. `checklist` (a
 * project's models for new threads) leads each row with a checkbox for the
 * same toggle. `cascade` (the composer's menu) lists settings instead: Provider and Model from
 * here, then the host's, each opening its choices in a submenu (custom/modelMenuCascade).
 */
import { useOwnerWindow } from "../../lib/ownerWindow";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { ANTIGRAVITY_DEFAULT_MODEL } from "@t3tools/contracts/model";
import type { ProviderInstanceId, ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { resolveSelectableModel } from "@t3tools/shared/model";
import { useAtomValue } from "@effect/atom-react";
import {
  formatProviderUpdateRequiredNotice,
  providerUpdateChannelLags,
} from "@t3tools/client-runtime/providerUpdateRequiredModels";
import { groupModelsBySubProvider } from "@t3tools/client-runtime/providerSubProviders";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, PinIcon, SearchIcon } from "lucide-react";
import { getProviderStatusMessage, hasProviderSetup } from "./ProviderStatusBanner";
import { useProviderWorkspaceSnapshotRefresh } from "./useProviderWorkspaceSnapshotRefresh";
import { rankModelPickerSearch } from "@t3tools/client-runtime/model-search";
import { getDisplayModelName, ModelEsque } from "./providerIconUtils";
import {
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
  MenuSeparator,
} from "../ui/menu";
import { AnthropicIcon, OllamaIcon, OpenAI, OpenRouterIcon, type Icon } from "../Icons";
import { Badge } from "../ui/badge";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { registerModelPickerContent } from "../../modelPickerVisibility";
import { primaryServerKeybindingsAtom } from "../../state/server";
import {
  modelPickerJumpCommandForIndex,
  modelPickerJumpIndexFromCommand,
  resolveShortcutCommand,
} from "../../keybindings";
import {
  useEnvironmentModelPreferences,
  useToggleEnvironmentModelFavorite,
} from "~/hooks/useSettings";
import { announce } from "~/lib/announce";
import { cn } from "~/lib/utils";
import {
  CascadeBackItem,
  CascadeSubmenu,
  type MenuCascade,
  type MenuCascadeOpen,
  type MenuCascadeSection,
  ModelMenuCascade,
  useIsCascadeNarrow,
} from "~/custom/modelMenuCascade";
import { stripProviderName } from "~/custom/modelPickerDisplayName";
import {
  ModelRowCheckbox,
  openRowControl,
  type RenderRowControl,
  ROW_CLASS,
  ROW_LIT_WHILE_OPEN_CLASS,
  RowControlSlot,
} from "~/custom/modelRowControl";
import { orderClaudeFamilies } from "~/custom/claudeFamilyOrder";
import { ModelPickerProviderGlyph } from "~/custom/icons/ModelPickerProviderGlyph";
import { MenuIconTab, MenuTabs } from "~/custom/Tabs";
import {
  isProviderInstancePickerReady,
  isProviderInstancePickerVisible,
  resolveProviderInstanceInitials,
  shouldShowInstanceBadge,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { providerModelKey, sortProviderModelItems } from "@t3tools/client-runtime/model-ordering";
import { textDirection } from "~/textDirection";
import { hasRuntimeModelCatalog } from "../../providerModels";
import { modelPickerSubProviderSectionKey } from "./modelPickerKeys";

/** Where the list must start for the legacy menu (w-54) to fit beside it, gap and margins included. */
const LEGACY_ROOM = 230;

type ModelPickerItem = {
  slug: string;
  name: string;
  shortName?: string;
  subProvider?: string;
  instanceId: ProviderInstanceId;
  driverKind: ProviderDriverKind;
  instanceDisplayName: string;
  instanceAccentColor?: string | undefined;
  acpRegistryAgentId?: string | undefined;
  acpRegistryIconUrl?: string | undefined;
  continuationGroupKey?: string | undefined;
  isLegacy?: boolean | undefined;
  notice?: string;
  isUnavailable?: boolean | undefined;
};

export function resolveModelPickerSelectedModel(input: {
  driverKind: ProviderDriverKind | undefined;
  model: string;
  options: ReadonlyArray<ModelEsque>;
}) {
  if (input.driverKind === "antigravity" && input.model === ANTIGRAVITY_DEFAULT_MODEL) {
    const availableModels = input.options.filter(
      (option) => option.slug !== ANTIGRAVITY_DEFAULT_MODEL && !option.isUnavailable,
    );
    return (
      availableModels.find((option) => option.aliases?.includes(ANTIGRAVITY_DEFAULT_MODEL)) ??
      availableModels.find((option) => option.isDefault)
    );
  }
  return input.options.find((option) => option.slug === input.model);
}

function shouldIncludeModelPickerOption(input: {
  readonly entry: ProviderInstanceEntry;
  readonly option: ModelEsque;
  readonly activeInstanceId: ProviderInstanceId;
  readonly activeModel: string;
}): boolean {
  if (input.entry.driverKind === "antigravity" && input.option.slug === ANTIGRAVITY_DEFAULT_MODEL) {
    return false;
  }
  if (isProviderInstancePickerReady(input.entry)) return true;
  return (
    input.entry.enabled &&
    hasRuntimeModelCatalog(input.entry.driverKind) &&
    input.entry.instanceId === input.activeInstanceId &&
    input.option.slug === input.activeModel &&
    input.option.isUnavailable === true
  );
}

function shouldOfferModelPickerSetup(
  entry: ProviderInstanceEntry,
  options: ReadonlyArray<ModelEsque>,
): boolean {
  return (
    entry.enabled &&
    entry.status !== "disabled" &&
    hasProviderSetup(entry.snapshot) &&
    (!isProviderInstancePickerReady(entry) ||
      !entry.installed ||
      entry.snapshot.auth.status === "unauthenticated" ||
      !options.some((option) => !option.isUnavailable))
  );
}

function adjacentModelPickerProvider(input: {
  entries: ReadonlyArray<ProviderInstanceEntry>;
  selectedInstanceId: ProviderInstanceId | "favorites";
  direction: 1 | -1;
  disabledInstanceIds: ReadonlySet<ProviderInstanceId> | undefined;
  selectableUnavailableInstanceIds: ReadonlySet<ProviderInstanceId> | undefined;
}) {
  const providers: Array<ProviderInstanceId | "favorites"> = [
    "favorites",
    ...input.entries
      .filter(
        (entry) =>
          !input.disabledInstanceIds?.has(entry.instanceId) &&
          (isProviderInstancePickerReady(entry) ||
            input.selectableUnavailableInstanceIds?.has(entry.instanceId)),
      )
      .map((entry) => entry.instanceId),
  ];
  const index = providers.indexOf(input.selectedInstanceId);
  return providers[
    index < 0
      ? input.direction === 1
        ? 0
        : providers.length - 1
      : (index + input.direction + providers.length) % providers.length
  ]!;
}

/** Why a provider cannot be opened, in a word or two. */
function unavailableKind(entry: ProviderInstanceEntry): string {
  if (!entry.enabled || entry.status === "disabled") return "Disabled";
  if (entry.status === "error") return "Unavailable";
  return entry.status === "warning" ? "Limited" : "Not ready";
}

/**
 * Build the hover tooltip for a provider row that cannot be opened, using
 * the entry's configured `displayName` so custom instances read as authored.
 */
function describeUnavailableInstance(entry: ProviderInstanceEntry): string {
  const label = entry.displayName;
  if (!entry.enabled || entry.status === "disabled") {
    return `${label} — Disabled in settings.`;
  }
  if (entry.status === "ready" && entry.isAvailable) {
    return label;
  }
  const kind = unavailableKind(entry);
  const msg = entry.snapshot.message?.trim();
  return msg ? `${label} — ${kind}. ${msg}` : `${label} — ${kind}.`;
}

/** Keys the search field must see itself rather than the menu's navigation. */
/** A key press as both React and the popup's native listener see it. */
type TypedKeyEvent = Pick<
  globalThis.KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "target" | "preventDefault" | "stopPropagation"
>;

function isTypedCharacter(event: TypedKeyEvent): boolean {
  return event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey;
}

/** Logos for the sub-providers a reseller (OpenCode, fx) routes through, keyed by lowercased name. */
const SUB_PROVIDER_ICONS: Readonly<Record<string, Icon>> = {
  anthropic: AnthropicIcon,
  ollama: OllamaIcon,
  openai: OpenAI,
  openrouter: OpenRouterIcon,
};

/** Hidden at rest, shown while the row is hovered or keyboard-highlighted. */
const HOVER_REVEAL_CLASS =
  "opacity-0 transition-opacity group-hover:opacity-100 group-data-highlighted:opacity-100";

/** Whose models the list shows when no query is typed: the selected tab. */
type ModelPickerScope = ProviderInstanceId | "favorites";

/** The cascade stays on Pinned between opens when it was left there. */
const BROWSE_PINNED_KEY = "t3code:fork:model-menu-pinned:v1";

const TOOLTIP_CLASS = "max-w-64";
/** The tooltips' explanations: balanced lines at regular weight. */
const TOOLTIP_TEXT_CLASS = "block text-balance font-normal";

export const ModelPickerContent = memo(function ModelPickerContent(props: {
  environmentId: EnvironmentId | null;
  /** Keeps the open provider tab's catalog fresh for this directory. */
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
  terminalOpen: boolean;
  onRequestClose?: () => void;
  onOpenProviderSetup?: (instanceId: ProviderInstanceId) => void;
  getModelDisabledReason?: (instanceId: ProviderInstanceId, model: string) => string | null;
  onInstanceModelChange: (instanceId: ProviderInstanceId, model: string) => void;
  /**
   * A row's control before its pin (the composer's effort). The current model's row always gets
   * one; other rows only outside search and when they can be picked. `pick` chooses the row.
   */
  renderRowControl?: RenderRowControl;
  /**
   * Leads each row with a checkbox that toggles it in `selectedModels` (Space does too), in place
   * of the check at its end, and opens on the current model's provider.
   */
  checklist?: boolean;
  /** Lists settings, each with its choices in a submenu, in place of the tabs and the models. */
  cascade?: MenuCascade;
  /** The search field; a Menu has no `initialFocus`, so this content focuses it itself. */
  searchInputRef: RefObject<HTMLInputElement | null>;
}) {
  const gt = useGT();
  const messages = useMessages();
  const locale = useLocale();
  const {
    searchInputRef,
    keybindings: providedKeybindings,
    modelOptionsByInstance,
    instanceEntries,
    getModelDisabledReason,
    onInstanceModelChange,
    onToggleModel,
    cascade,
  } = props;
  const [searchQuery, setSearchQuery] = useState("");
  const [browsePinned, setBrowsePinned] = useLocalStorage(BROWSE_PINNED_KEY, false, Schema.Boolean);
  const isCascadeNarrow = useIsCascadeNarrow();
  const contentRef = useRef<HTMLDivElement>(null);
  const view = useOwnerWindow();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes this picker's mount to global keydown handlers
  useLayoutEffect(() => registerModelPickerContent(view.document), [view]);
  const { favorites } = useEnvironmentModelPreferences(props.environmentId);
  const serverKeybindings = useAtomValue(primaryServerKeybindingsAtom);
  const keybindings = providedKeybindings ?? serverKeybindings;
  const toggleFavorite = useToggleEnvironmentModelFavorite(props.environmentId);
  const navigate = useNavigate();

  const activeEntry = instanceEntries.find((entry) => entry.instanceId === props.activeInstanceId);
  const activeModel = resolveModelPickerSelectedModel({
    driverKind: activeEntry?.driverKind,
    model: props.model,
    options: modelOptionsByInstance.get(props.activeInstanceId) ?? [],
  });
  const activeModelSlug =
    activeModel?.slug ?? (props.model === ANTIGRAVITY_DEFAULT_MODEL ? "" : props.model);
  // A multi-model draft checks every selected row; otherwise just the active one.
  const activeModelKey = activeModelSlug
    ? providerModelKey(props.activeInstanceId, activeModelSlug)
    : null;
  const selectedModelKeys = props.selectedModels?.map((selection) => {
    const entry = instanceEntries.find((entry) => entry.instanceId === selection.instanceId);
    const model = resolveModelPickerSelectedModel({
      driverKind: entry?.driverKind,
      model: selection.model,
      options: modelOptionsByInstance.get(selection.instanceId) ?? [],
    });
    return providerModelKey(selection.instanceId, model?.slug ?? selection.model);
  });
  const selectedModelKeySet = new Set(
    selectedModelKeys ?? (activeModelKey ? [activeModelKey] : []),
  );
  const activeInstanceHasSelectableUnavailableModel =
    activeEntry !== undefined &&
    (modelOptionsByInstance.get(props.activeInstanceId) ?? []).some((option) =>
      shouldIncludeModelPickerOption({
        entry: activeEntry,
        option,
        activeInstanceId: props.activeInstanceId,
        activeModel: activeModelSlug,
      }),
    ) &&
    !isProviderInstancePickerReady(activeEntry);

  const coarsePointer = useMediaQuery({ pointer: "coarse" });
  const focusSearchInput = () => {
    searchInputRef.current?.focus({ preventScroll: true });
  };

  // The menu focuses its own popup as it opens; land on the search field
  // after it does, so typing searches straight away.
  const isCascade = cascade !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves DOM focus to the search field after the menu focuses its popup on open
  useLayoutEffect(() => {
    // A cascade opens on its settings; its search waits in the Model submenu.
    if (isCascade) return;
    // Touch opens on the popup itself so the on-screen keyboard stays down until the search
    // is tapped.
    if (view.matchMedia("(pointer: coarse)").matches) return;
    focusSearchInput();
    const frame = view.requestAnimationFrame(focusSearchInput);
    const timeout = view.setTimeout(focusSearchInput, 0);
    return () => {
      view.cancelAnimationFrame(frame);
      view.clearTimeout(timeout);
    };
  }, [focusSearchInput, isCascade, view]);

  // Favorites are keyed by `${instanceId}:${slug}`; pre-migration favorites
  // keyed by driver slugs still resolve — the default instance id equals it.
  const favoritesSet = new Set(favorites.map((fav) => providerModelKey(fav.provider, fav.model)));
  // Where a row sits in a provider's list or search (a pinned legacy model among the current ones,
  // search ties) reads the pins as they stood at the first pin toggle of this open, so pinning
  // never moves a row under the pointer; it shows on the next open. The pin and the Pinned tab,
  // which is the list of pins, are live.
  const [placementPins, setPlacementPins] = useState<ReadonlySet<string> | null>(null);
  const placementSet = placementPins ?? favoritesSet;
  const entryByInstanceId = new Map(instanceEntries.map((entry) => [entry.instanceId, entry]));
  const instanceOrder = instanceEntries.map((entry) => entry.instanceId);
  const matchesLockedProvider = (
    entry: Pick<ProviderInstanceEntry, "driverKind" | "continuationGroupKey">,
  ): boolean => {
    if (props.lockedProvider === null) return true;
    if (entry.driverKind !== props.lockedProvider) return false;
    if (!props.lockedContinuationGroupKey) return true;
    return entry.continuationGroupKey === props.lockedContinuationGroupKey;
  };

  // One pass over the instance-keyed map; each model carries its instance id
  // and driver kind so a row renders its glyph without another lookup.
  const flatModels = (() => {
    const out: ModelPickerItem[] = [];
    const seenKeys = new Set<string>();
    for (const [instanceId, models] of modelOptionsByInstance) {
      const entry = entryByInstanceId.get(instanceId);
      if (!entry) continue;
      for (const model of models) {
        const key = providerModelKey(instanceId, model.slug);
        if (
          seenKeys.has(key) ||
          !shouldIncludeModelPickerOption({
            entry,
            option: model,
            activeInstanceId: props.activeInstanceId,
            activeModel: activeModelSlug,
          })
        ) {
          continue;
        }
        seenKeys.add(key);
        out.push({
          slug: model.slug,
          name: model.name,
          ...(model.shortName ? { shortName: model.shortName } : {}),
          ...(model.subProvider ? { subProvider: model.subProvider } : {}),
          ...(model.isLegacy ? { isLegacy: true } : {}),
          ...(model.notice ? { notice: model.notice } : {}),
          ...(model.isUnavailable ? { isUnavailable: true } : {}),
          instanceId,
          driverKind: entry.driverKind,
          instanceDisplayName: entry.displayName,
          ...(entry.accentColor ? { instanceAccentColor: entry.accentColor } : {}),
          ...(entry.acpRegistryAgentId ? { acpRegistryAgentId: entry.acpRegistryAgentId } : {}),
          ...(entry.acpRegistryIconUrl ? { acpRegistryIconUrl: entry.acpRegistryIconUrl } : {}),
          ...(entry.continuationGroupKey
            ? { continuationGroupKey: entry.continuationGroupKey }
            : {}),
        });
      }
    }
    return out;
  })();

  const isSearching =
    searchQuery.trim().length > 0 && (cascade === undefined || cascade.open?.id === "model");

  // A query searches every provider's models (locked provider still
  // respected), ranked by match, favorites first on a tie.
  const searchResults = isSearching
    ? rankModelPickerSearch(
        flatModels.filter((model) => matchesLockedProvider(model)),
        searchQuery,
        (model) => ({
          name: model.name,
          slug: model.slug,
          ...(model.shortName ? { shortName: model.shortName } : {}),
          ...(model.subProvider ? { subProvider: model.subProvider } : {}),
          driverKind: model.driverKind,
          providerDisplayName: model.instanceDisplayName,
          isFavorite: placementSet.has(providerModelKey(model.instanceId, model.slug)),
        }),
      )
    : [];

  const favoriteModels = orderClaudeFamilies(
    sortProviderModelItems(
      flatModels.filter(
        (model) =>
          matchesLockedProvider(model) &&
          favoritesSet.has(providerModelKey(model.instanceId, model.slug)),
      ),
      { favoriteModelKeys: favoritesSet, groupFavorites: false, instanceOrder },
    ),
  );

  // The menu remounts on every open and picks its scope once: Favorites when
  // one can be picked, else the current model's provider. Favorites that load
  // after the open join the rail rather than swapping the list.
  // A cascade follows the current model's provider unless it was left on Pinned.
  const [storedScope, setStoredScope] = useState<ModelPickerScope>(() =>
    isCascade
      ? browsePinned
        ? "favorites"
        : props.activeInstanceId
      : !(props.checklist && activeEntry && isProviderInstancePickerReady(activeEntry)) &&
          favoriteModels.some((model) => !getModelDisabledReason?.(model.instanceId, model.slug))
        ? "favorites"
        : props.activeInstanceId,
  );
  const [showLegacy, setShowLegacy] = useState(false);
  // Leaving Model, by a row, a shortcut or Escape, drops its search and closes its legacy models.
  if (isCascade && cascade.open?.id !== "model" && (searchQuery !== "" || showLegacy)) {
    setSearchQuery("");
    setShowLegacy(false);
  }
  const [legacyFits, setLegacyFits] = useState(true);
  /** Legacy models replace the list, under a Back row, where a third menu has no room beside it. */
  const legacyDrillsIn = isCascade && (isCascadeNarrow || !legacyFits);
  const onLegacyPage = legacyDrillsIn && showLegacy && !isSearching;
  const measureLegacyRoom = (list: HTMLDivElement | null) => {
    if (!list || !cascade) return;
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
  // Favorites always has a tab, so it stays chosen even when empty. A stored
  // instance that has since been removed (a thread still on it) falls back to
  // Favorites if any, else the current model's provider, else the first listed.
  const scopeEntry = (() => {
    if (storedScope === "favorites") return "favorites";
    const stored = entryByInstanceId.get(storedScope);
    if (stored) return stored;
    if (favoriteModels.length > 0) return "favorites";
    return (
      entryByInstanceId.get(props.activeInstanceId) ??
      instanceEntries.find(isProviderInstancePickerVisible) ??
      instanceEntries[0] ??
      "favorites"
    );
  })();
  const scope = scopeEntry === "favorites" ? "favorites" : scopeEntry.instanceId;
  const { scanning: workspaceModelsScanning } = useProviderWorkspaceSnapshotRefresh({
    environmentId: props.environmentId,
    gitCwd: props.workspaceCwd ?? null,
    instanceId: scope === "favorites" ? undefined : scope,
  });

  const isLegacyModel = (model: ModelPickerItem) =>
    model.isLegacy === true && !placementSet.has(providerModelKey(model.instanceId, model.slug));
  const modelsForInstance = (instanceId: ProviderInstanceId) => {
    // The provider's own order (Claude's by family): pinned models gather on the Pinned tab,
    // not atop this list.
    const models = orderClaudeFamilies(
      sortProviderModelItems(
        flatModels.filter((model) => model.instanceId === instanceId),
        {
          favoriteModelKeys: placementSet,
          groupFavorites: false,
          instanceOrder: [],
        },
      ),
    );
    return {
      all: models,
      current: models.filter((model) => !isLegacyModel(model)),
      legacy: models.filter(isLegacyModel),
    };
  };

  // The thread's backend opens expanded, so its models show without a click.
  const [expandedSubProviderKeys, setExpandedSubProviderKeys] = useState(
    () =>
      new Set<string>(
        activeModel?.subProvider
          ? [modelPickerSubProviderSectionKey(props.activeInstanceId, activeModel.subProvider)]
          : [],
      ),
  );
  const toggleSubProviderSection = (key: string) => {
    setExpandedSubProviderKeys((expanded) => {
      const next = new Set(expanded);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };
  // A provider whose models run on several backends, such as fx, lists each
  // backend as a collapsible heading. Search and Favorites stay flat.
  const subProviderSectionsFor = (instanceId: ProviderInstanceId) => {
    const subProviders = entryByInstanceId.get(instanceId)?.snapshot.subProviders;
    if (!subProviders?.length) return null;
    const { ungrouped, groups } = groupModelsBySubProvider(
      modelsForInstance(instanceId).all,
      subProviders,
      (model) => model.subProvider,
    );
    const sections = groups.map(({ subProvider, models }) => {
      const key = modelPickerSubProviderSectionKey(instanceId, subProvider.name);
      return {
        key,
        name: subProvider.name,
        unavailableReason: subProvider.unavailableReason,
        models,
        isExpanded: expandedSubProviderKeys.has(key),
      };
    });
    return {
      ungrouped,
      sections,
      visible: [
        ...ungrouped,
        ...sections.flatMap((section) => (section.isExpanded ? section.models : [])),
      ],
    };
  };

  const providerEntries = (() => {
    const visible = instanceEntries.filter(isProviderInstancePickerVisible);
    if (props.lockedProvider === null) return visible;
    // Locked: the thread's own providers first, the rest listed but disabled.
    return [
      ...visible.filter((entry) => matchesLockedProvider(entry)),
      ...visible.filter((entry) => !matchesLockedProvider(entry)),
    ];
  })();

  // The providers the cycling shortcuts may land on: locked-out instances
  // never, unready ones only while they hold the selected model or can offer
  // setup — the same tabs the rail leaves enabled.
  const lockedDisabledInstanceIds = (() => {
    if (props.lockedProvider === null) return undefined;
    const disabled = new Set<ProviderInstanceId>();
    for (const entry of instanceEntries) {
      if (!matchesLockedProvider(entry)) disabled.add(entry.instanceId);
    }
    return disabled;
  })();
  const selectableUnavailableInstanceIds = (() => {
    const instanceIds = new Set<ProviderInstanceId>();
    if (activeInstanceHasSelectableUnavailableModel) {
      instanceIds.add(props.activeInstanceId);
    }
    if (props.onOpenProviderSetup) {
      for (const entry of instanceEntries) {
        if (
          shouldOfferModelPickerSetup(entry, modelOptionsByInstance.get(entry.instanceId) ?? [])
        ) {
          instanceIds.add(entry.instanceId);
        }
      }
    }
    return instanceIds.size > 0 ? instanceIds : undefined;
  })();

  const handleModelSelect = (
    modelSlug: string,
    instanceId: ProviderInstanceId,
    additive = false,
  ): string | null => {
    if (getModelDisabledReason?.(instanceId, modelSlug)) return null;
    const options = modelOptionsByInstance.get(instanceId);
    const entry = entryByInstanceId.get(instanceId);
    if (!options || !entry) return null;
    // `resolveSelectableModel` normalizes by driver kind; custom instances
    // share their driver's rules.
    const resolvedModel = resolveSelectableModel(entry.driverKind, modelSlug, options);
    if (!resolvedModel) return null;
    if (additive && onToggleModel) {
      onToggleModel(instanceId, resolvedModel);
    } else {
      onInstanceModelChange(instanceId, resolvedModel);
    }
    return resolvedModel;
  };

  // Swap first, focus later. Focusing the search field from the row's click
  // closes the menu: the row re-takes focus on click, and the field's focusout
  // is checked a microtask later against a row the swap already removed,
  // which the menu reads as focus leaving. A frame and a tick later, the swap
  // and that check have both run.
  // A query hides the scope behind the flat results, so choosing a scope
  // clears it.
  const selectScope = (next: ModelPickerScope, options?: { showLegacy?: boolean }) => {
    setSearchQuery("");
    setStoredScope(next);
    if (isCascade) {
      setBrowsePinned(next === "favorites");
      setShowLegacy(false);
      return;
    }
    setShowLegacy(options?.showLegacy ?? false);
    // Focusing the search on touch raises the on-screen keyboard on every provider tap.
    if (view.matchMedia("(pointer: coarse)").matches) return;
    view.requestAnimationFrame(focusSearchInput);
    view.setTimeout(focusSearchInput, 0);
  };

  const openSection = (next: MenuCascadeOpen) => cascade?.onOpenChange(next);

  // A pick from search results clears the query onto the model's own
  // provider, so the menu (if the host keeps it open) shows the check on the
  // new pick. Shift (`additive`) toggles the model into a multi-model draft
  // and keeps the query, so one search can collect several models, as
  // upstream's does. So does any pick once a checklist has several ticked.
  const chooseModel = (model: ModelPickerItem, shift = false) => {
    const additive = shift || (props.checklist === true && (selectedModelKeys?.length ?? 0) > 1);
    const selectedSlug = handleModelSelect(model.slug, model.instanceId, additive);
    if (isCascade) {
      if (selectedSlug === null || additive) return selectedSlug;
      const staysPinned =
        scope === "favorites" && favoritesSet.has(providerModelKey(model.instanceId, model.slug));
      selectScope(staysPinned ? "favorites" : model.instanceId);
      openSection(null);
      return selectedSlug;
    }
    if (isSearching && !additive) {
      selectScope(model.instanceId, { showLegacy: isLegacyModel(model) });
    }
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

  // The cycling shortcuts step the provider tabs, Favorites included.
  const cycleProvider = (direction: 1 | -1) => {
    const next = adjacentModelPickerProvider({
      entries: providerEntries,
      selectedInstanceId: scope,
      direction,
      disabledInstanceIds: isCascade
        ? new Set([
            ...(lockedDisabledInstanceIds ?? []),
            ...providerEntries
              .map((entry) => entry.instanceId)
              .filter((instanceId) => blockedModelsReason(instanceId) !== null),
          ])
        : lockedDisabledInstanceIds,
      selectableUnavailableInstanceIds,
    });
    selectScope(next);
    if (isCascade) openSection({ id: "model" });
    announce(
      next === "favorites" ? gt`Pinned` : (entryByInstanceId.get(next)?.displayName ?? next),
      "model-picker",
    );
  };

  // ⌘1–9 jump through the list on screen: the search results while
  // searching, else the scope's models in the order they are listed.
  const jumpModels = (() => {
    if (isSearching) return searchResults;
    if (scope === "favorites") return favoriteModels;
    const subProviderSections = subProviderSectionsFor(scope);
    if (subProviderSections) return subProviderSections.visible;
    const { current, legacy } = modelsForInstance(scope);
    if (onLegacyPage) return legacy;
    return showLegacy ? [...current, ...legacy] : current;
  })();
  const jumpTargets = (() => {
    const targets: ModelPickerItem[] = [];
    for (const model of jumpModels) {
      if (getModelDisabledReason?.(model.instanceId, model.slug)) continue;
      if (!modelPickerJumpCommandForIndex(targets.length)) break;
      targets.push(model);
    }
    return targets;
  })();
  const modelJumpShortcutContext = {
    terminalFocus: false,
    terminalOpen: props.terminalOpen,
    modelPickerOpen: true,
  } as const;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes a capture-phase window keydown listener for the picker's lifetime
  useEffect(() => {
    const onWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      // Upstream: keys that compose IME text never trigger picker shortcuts.
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.keyCode === 229 ||
        isCommandPaletteOpen(view)
      )
        return;
      const command = resolveShortcutCommand(event, keybindings, {
        platform: navigator.platform,
        context: modelJumpShortcutContext,
      });
      if (command === "modelPicker.previousProvider" || command === "modelPicker.nextProvider") {
        event.preventDefault();
        event.stopPropagation();
        cycleProvider(command === "modelPicker.nextProvider" ? 1 : -1);
        return;
      }
      const jumpIndex = modelPickerJumpIndexFromCommand(command ?? "");
      if (jumpIndex === null) return;
      event.preventDefault();
      event.stopPropagation();
      const target = jumpTargets[jumpIndex];
      if (!target) return;
      const selectedSlug = chooseModel(target);
      if (selectedSlug === null) return;
      const name = flatModels.find(
        (item) => item.slug === selectedSlug && item.instanceId === target.instanceId,
      )?.name;
      announce(gt`Model: ${{ name: name ?? selectedSlug }}`, "model-picker");
    };
    view.addEventListener("keydown", onWindowKeyDown, true);
    return () => view.removeEventListener("keydown", onWindowKeyDown, true);
  }, [chooseModel, cycleProvider, jumpTargets, keybindings, modelJumpShortcutContext, view]);

  // Typing anywhere in the menu — a provider row, a model row — goes to the
  // search field instead of the menu's type-ahead. Capture phase, so it runs
  // before the menu's own key handling on the focused row.
  const redirectTypingToSearch = (event: TypedKeyEvent) => {
    if (event.target === searchInputRef.current || !isTypedCharacter(event)) return;
    if (event.key === " " && !isSearching) return;
    // Space ticks a checklist's row, search results included.
    if (
      event.key === " " &&
      props.checklist &&
      event.target instanceof Element &&
      event.target.closest('[role="menuitemcheckbox"]')
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    setSearchQuery((query) => query + event.key);
    if (isCascade && (cascade.open?.id !== "model" || onLegacyPage)) {
      cascade.onOpenChange({ id: "model" });
      // The field mounts with its submenu, or as the legacy page gives way to the results.
      view.requestAnimationFrame(focusSearchInput);
      view.setTimeout(focusSearchInput, 0);
      return;
    }
    focusSearchInput();
  };

  // When a swap removes the focused row, the menu parks focus on the popup
  // itself, outside this content's own capture; catch typing there too.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes a capture-phase keydown listener on the menu popup element
  useEffect(() => {
    const popup = contentRef.current?.closest<HTMLElement>('[data-slot="menu-popup"]');
    if (!popup) return;
    const onPopupKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.target === popup) redirectTypingToSearch(event);
    };
    popup.addEventListener("keydown", onPopupKeyDown, true);
    return () => popup.removeEventListener("keydown", onPopupKeyDown, true);
  }, [redirectTypingToSearch]);

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      (event as typeof event & { preventBaseUIHandler?: () => void }).preventBaseUIHandler?.();
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape" && searchQuery) {
      event.preventDefault();
      event.stopPropagation();
      setSearchQuery("");
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      const first = searchResults.find(
        (model) => !getModelDisabledReason?.(model.instanceId, model.slug),
      );
      if (first) chooseModel(first, event.shiftKey);
      return;
    }
    // Arrows, Escape (with nothing typed) and Tab drive the menu; everything
    // else edits the query and must not reach the menu's type-ahead.
    if (!["ArrowDown", "ArrowUp", "Escape", "Tab"].includes(event.key)) {
      event.stopPropagation();
    }
  };

  // Models the manifest announces that an instance's installed CLI is too old
  // to run. A search spans every provider, so it explains gated matches from
  // any of them; a provider's list explains its own.
  const renderUpdateRequiredNotices = (entries: ReadonlyArray<ProviderInstanceEntry>) =>
    entries.flatMap((entry) => {
      const notice = formatProviderUpdateRequiredNotice(
        entry.snapshot,
        searchQuery,
        messages,
        locale,
      );
      return notice
        ? [
            <div key={`update:${entry.instanceId}`} className="px-2 py-1.5 text-base leading-snug">
              <p className="text-muted-foreground">{notice}</p>
              {providerUpdateChannelLags(entry.snapshot, searchQuery) ? null : (
                <MenuItem
                  className={cn(ROW_CLASS, "mt-1 -mx-2")}
                  onClick={() => {
                    props.onRequestClose?.();
                    void navigate({ to: "/settings/providers" });
                  }}
                >
                  <T>Provider settings</T>
                </MenuItem>
              )}
            </div>,
          ]
        : [];
    });

  // Not in search results (a pick there refocuses the search field) or on touch, where a control
  // shown only on hover is a hidden target. A checklist sets effort before a tick, so it keeps
  // them in both, at rest on touch.
  const otherRowsOfferControl = props.checklist || (!isSearching && !coarsePointer);

  const renderModelItem = (model: ModelPickerItem, showProvider: boolean) => {
    const modelKey = providerModelKey(model.instanceId, model.slug);
    const disabledReason = getModelDisabledReason?.(model.instanceId, model.slug) ?? null;
    const isFavorite = favoritesSet.has(modelKey);
    const isSelected = selectedModelKeySet.has(modelKey);
    const isActive = modelKey === activeModelKey;
    // The rows whose control shows at rest.
    const holdsControl = props.checklist ? isSelected : isActive;
    const showsRowControl =
      props.renderRowControl !== undefined &&
      (holdsControl || (otherRowsOfferControl && !disabledReason));
    // Upstream retired its driver-keyed glyph table; the instance icon carries
    // the ACP registry art and accent the row's provider actually has.
    const providerEntry = showProvider ? entryByInstanceId.get(model.instanceId) : undefined;
    const providerLabel = model.subProvider
      ? `${model.instanceDisplayName} · ${model.subProvider}`
      : model.instanceDisplayName;
    const SubProviderIcon = model.subProvider
      ? SUB_PROVIDER_ICONS[model.subProvider.toLowerCase()]
      : undefined;
    const displayName = getDisplayModelName(model);
    // The row's provider icon, or the selected provider tab, names the provider already.
    const modelName = stripProviderName(displayName, {
      driverKind: model.driverKind,
      displayName: model.instanceDisplayName,
    });

    const label = (
      <>
        {props.checklist ? (
          <ModelRowCheckbox
            order={(selectedModelKeys?.indexOf(modelKey) ?? -1) + 1}
            count={selectedModelKeys?.length ?? 0}
            disabled={Boolean(disabledReason)}
            onToggle={() => chooseModel(model, true)}
          />
        ) : null}
        {providerEntry ? (
          <span className="flex shrink-0 text-muted-foreground" aria-hidden>
            {renderProviderGlyph(providerEntry)}
          </span>
        ) : null}
        <span className="min-w-0 truncate">{modelName}</span>
        {showProvider ? <span className="sr-only">, {providerLabel}</span> : null}
        {/* The provider icon can't say which sub-provider a reseller routes through. */}
        {showProvider && model.subProvider ? (
          SubProviderIcon ? (
            <SubProviderIcon className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden />
          ) : (
            <span className="min-w-0 truncate font-normal text-muted-foreground/70" aria-hidden>
              {model.subProvider}
            </span>
          )
        ) : null}
        {model.isUnavailable ? (
          <Badge variant="outline" size="sm">
            <T context="badge on a model that cannot be selected">Unavailable</T>
          </Badge>
        ) : null}
      </>
    );
    const labelWithNotice = model.notice ? (
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-1.5">
        <span className="flex min-w-0 items-center gap-2">{label}</span>
        <span
          className="text-xs leading-snug whitespace-normal text-muted-foreground wrap-break-word"
          dir={textDirection(model.notice)}
        >
          {model.notice}
        </span>
      </span>
    ) : (
      label
    );

    return (
      <MenuItem
        key={modelKey}
        disabled={Boolean(disabledReason)}
        // The host closes the menu on a pick, or keeps it open for what it
        // renders below the list.
        closeOnClick={false}
        className={cn(
          ROW_CLASS,
          // relative: contains the sr-only provider label inside the scrolling list.
          "group relative",
          ROW_LIT_WHILE_OPEN_CLASS,
          disabledReason && "data-disabled:pointer-events-auto",
          model.notice && "h-auto sm:h-auto",
        )}
        {...(props.checklist ? { role: "menuitemcheckbox", "aria-checked": isSelected } : {})}
        onClick={(event) => chooseModel(model, event.shiftKey)}
        onKeyDown={(event) => {
          if (event.key === " " && props.checklist) {
            event.preventBaseUIHandler();
            event.preventDefault();
            chooseModel(model, true);
            return;
          }
          openRowControl(event);
        }}
      >
        {disabledReason ? (
          <Tooltip>
            <TooltipTrigger render={<span className="flex min-w-0 flex-1 items-center gap-2" />}>
              {labelWithNotice}
            </TooltipTrigger>
            <TooltipPopup side="left" align="center" className={TOOLTIP_CLASS}>
              <span className={TOOLTIP_TEXT_CLASS}>{disabledReason}</span>
            </TooltipPopup>
          </Tooltip>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-2">{labelWithNotice}</span>
        )}
        <span className="flex shrink-0 items-center gap-1">
          {showsRowControl && props.renderRowControl ? (
            // Hidden when the host renders nothing for this row, so the trailing gap holds.
            <span
              className={cn(
                "flex empty:hidden",
                !holdsControl && HOVER_REVEAL_CLASS,
                "pointer-coarse:opacity-100",
              )}
              data-model-row-control=""
            >
              <RowControlSlot
                render={props.renderRowControl}
                model={model}
                selected={holdsControl}
                onPick={() => chooseModel(model)}
              />
            </span>
          ) : null}
          {/* Pins the model without choosing the row: the item selects on click, so
              the pin's click must not reach it. Pins are the favorites. Not a Button: its
              variants paint an opaque hover fill, a dark square on the lit row; this one takes a
              white wash a step past the row's. It sits between the effort and the check. */}
          <button
            type="button"
            tabIndex={-1}
            aria-label={isFavorite ? gt`Unpin` : gt`Pin`}
            className={cn(
              "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground disabled:cursor-not-allowed",
              // A pinned model shows its filled pin at rest, so the pin reads at a glance and
              // unpins from there; an unpinned one shows the outline on hover.
              !isFavorite && HOVER_REVEAL_CLASS,
              // No hover on touch: the pin stays shown, or tapping a row's
              // right edge would toggle a pin the user cannot see.
              "pointer-coarse:opacity-100",
              isFavorite && "text-foreground",
              // A disabled row's pin stays hidden until the row is hovered, then shows faded.
              "disabled:opacity-0 disabled:group-hover:opacity-64 disabled:group-data-highlighted:opacity-64",
            )}
            disabled={Boolean(disabledReason)}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onMouseUp={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setPlacementPins((current) => current ?? favoritesSet);
              void toggleFavorite(model.instanceId, model.slug);
            }}
          >
            <PinIcon className="size-3.5" weight={isFavorite ? "fill" : "stroke"} />
          </button>
          {props.checklist ? null : isSelected ? (
            <CheckIcon className="size-4 shrink-0 text-foreground" aria-label="Selected" />
          ) : (
            // Holds the check's place at the far right, so every row's pin and effort line up.
            <span className="size-4 shrink-0" aria-hidden />
          )}
        </span>
      </MenuItem>
    );
  };

  const renderProviderGlyph = (entry: ProviderInstanceEntry) => (
    <ModelPickerProviderGlyph
      entry={entry}
      showBadge={shouldShowInstanceBadge(entry, instanceEntries)}
      badgeText={resolveProviderInstanceInitials(entry, instanceEntries)}
    />
  );

  /** One of the top bar's provider tabs. It sets the scope rather than choosing
      a model, so it never closes the menu. */
  const renderScopeTab = (input: {
    target: ModelPickerScope;
    icon: ReactNode;
    /** Accessible name and tooltip: the scope's name, or why it is disabled. */
    title: string;
    disabled?: boolean;
  }) => {
    const isSelected = scope === input.target;
    const holdsCurrentModel = !isSelected && input.target === props.activeInstanceId;
    return (
      <Tooltip key={input.target}>
        <TooltipTrigger
          render={
            <MenuIconTab
              value={input.target}
              disabled={input.disabled}
              aria-label={holdsCurrentModel ? `${input.title} (current model)` : input.title}
              aria-current={isSelected ? "true" : undefined}
              data-model-picker-provider={input.target}
              // A pick goes through onValueChange; clicking the open tab again
              // only lands here, and still clears the search back to its list.
              onClick={() => {
                if (isSelected && !input.disabled) selectScope(input.target);
              }}
              className={cn(
                "relative aspect-auto min-w-7 flex-1",
                input.disabled && "data-disabled:pointer-events-auto",
              )}
            >
              {input.icon}
              {holdsCurrentModel ? (
                // Where the current model lives, when the list shows another scope.
                <span
                  className="pointer-events-none absolute top-1 right-1 size-1.5 rounded-full bg-foreground/60"
                  aria-hidden
                />
              ) : null}
            </MenuIconTab>
          }
        />
        <TooltipPopup side="top" sideOffset={6} align="center" className={TOOLTIP_CLASS}>
          <span className={TOOLTIP_TEXT_CLASS}>{input.title}</span>
        </TooltipPopup>
      </Tooltip>
    );
  };

  /** Whether a provider can be browsed, and why not. */
  const describeProvider = (entry: ProviderInstanceEntry) => {
    const isUnavailable = !isProviderInstancePickerReady(entry);
    const isContextDisabled = !matchesLockedProvider(entry);
    const { current, legacy } = modelsForInstance(entry.instanceId);
    const needsSetup =
      props.onOpenProviderSetup !== undefined &&
      shouldOfferModelPickerSetup(entry, modelOptionsByInstance.get(entry.instanceId) ?? []);
    // An unready instance still opens when it holds the selected model or
    // can offer setup, so neither gets stranded behind a disabled tab.
    const isDisabled =
      isContextDisabled ||
      (isUnavailable && current.length === 0 && legacy.length === 0 && !needsSetup);
    return {
      isContextDisabled,
      isDisabled,
      needsSetup,
      title: isContextDisabled
        ? gt`${{ provider: entry.displayName }} is unavailable in this thread. Start a new thread to switch providers.`
        : describeUnavailableInstance(entry),
    };
  };

  const renderProviderTab = (entry: ProviderInstanceEntry) => {
    const { isDisabled, title } = describeProvider(entry);
    return renderScopeTab({
      target: entry.instanceId,
      icon: renderProviderGlyph(entry),
      title,
      disabled: isDisabled,
    });
  };

  /** Horizontal provider tabs above the search field, using the fork's segmented
      MenuTabs strip so the tabs stay in the menu's keyboard navigation. */
  const renderProviderTabs = () => (
    <div
      className="flex shrink-0 items-center overflow-x-auto overscroll-contain px-2 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      data-fork-model-picker="providers"
    >
      <MenuTabs
        size="md"
        aria-label="Providers"
        value={scope}
        onValueChange={(next) => {
          if (typeof next === "string") selectScope(next as ModelPickerScope);
        }}
        className="min-w-full"
      >
        {renderScopeTab({
          target: "favorites",
          title: gt`Pinned`,
          icon: <PinIcon className="size-4 shrink-0" aria-hidden />,
        })}
        {providerEntries.map(renderProviderTab)}
      </MenuTabs>
    </div>
  );

  const renderSubProviderSection = (section: {
    key: string;
    name: string;
    unavailableReason: string | undefined;
    models: ReadonlyArray<ModelPickerItem>;
    isExpanded: boolean;
  }) => {
    const unavailable = section.unavailableReason !== undefined;
    const label = (
      <>
        <span className="min-w-0 truncate">{section.name}</span>
        {unavailable ? (
          <Badge variant="outline" size="sm">
            {gt({ context: "backend cannot be used right now" })`Unavailable`}
          </Badge>
        ) : null}
      </>
    );
    return (
      <Fragment key={section.key}>
        <MenuItem
          closeOnClick={false}
          disabled={unavailable}
          aria-expanded={unavailable ? undefined : section.isExpanded}
          className={cn(ROW_CLASS, unavailable && "data-disabled:pointer-events-auto")}
          onClick={() => toggleSubProviderSection(section.key)}
        >
          {unavailable ? (
            <Tooltip>
              <TooltipTrigger render={<span className="flex min-w-0 flex-1 items-center gap-2" />}>
                {label}
              </TooltipTrigger>
              <TooltipPopup side="left" align="center" className={TOOLTIP_CLASS}>
                <span className={TOOLTIP_TEXT_CLASS}>{section.unavailableReason}</span>
              </TooltipPopup>
            </Tooltip>
          ) : (
            <>
              <span className="flex min-w-0 flex-1 items-center gap-2">{label}</span>
              <span className="shrink-0 font-normal text-muted-foreground/70">
                {section.models.length}
              </span>
              <ChevronDownIcon
                className={cn(
                  "size-4 shrink-0 transition-transform",
                  section.isExpanded && "rotate-180",
                )}
                aria-hidden
              />
            </>
          )}
        </MenuItem>
        {section.isExpanded ? section.models.map((model) => renderModelItem(model, false)) : null}
      </Fragment>
    );
  };

  const renderInstanceModels = (entry: ProviderInstanceEntry) => {
    const { instanceId } = entry;
    const { current, legacy } = modelsForInstance(instanceId);
    const needsSetup =
      props.onOpenProviderSetup !== undefined &&
      shouldOfferModelPickerSetup(entry, modelOptionsByInstance.get(instanceId) ?? []);
    const subProviderSections = subProviderSectionsFor(instanceId);
    return (
      <>
        {subProviderSections ? (
          <>
            {subProviderSections.ungrouped.map((model) => renderModelItem(model, false))}
            {subProviderSections.sections.map(renderSubProviderSection)}
          </>
        ) : (
          <>
            {current.map((model) => renderModelItem(model, false))}
            {legacy.length > 0 && isCascade && !legacyDrillsIn ? (
              <CascadeSubmenu
                open={showLegacy}
                onOpenChange={setShowLegacy}
                trigger={
                  <>
                    <span className="min-w-0 truncate">Legacy models</span>
                    <span className="flex-1 text-end text-muted-foreground">{legacy.length}</span>
                  </>
                }
                popupClassName="w-54"
                composerOwned={cascade.composerOwned}
              >
                {legacy.map((model) => renderModelItem(model, false))}
              </CascadeSubmenu>
            ) : legacy.length > 0 ? (
              <MenuItem
                closeOnClick={false}
                aria-expanded={showLegacy}
                data-model-picker-legacy-toggle="true"
                tone="muted"
                className={ROW_CLASS}
                onClick={() => setShowLegacy((shown) => !shown)}
              >
                <span className="min-w-0 flex-1 truncate">Legacy models</span>
                <span className="shrink-0 font-normal text-muted-foreground/70">
                  {legacy.length}
                </span>
                {legacyDrillsIn ? (
                  <ChevronRightIcon aria-hidden className="-me-0.5" />
                ) : (
                  <ChevronDownIcon
                    className={cn(
                      "size-4 shrink-0 transition-transform",
                      showLegacy && "rotate-180",
                    )}
                    aria-hidden
                  />
                )}
              </MenuItem>
            ) : null}
            {showLegacy && !isCascade ? legacy.map((model) => renderModelItem(model, false)) : null}
          </>
        )}
        {needsSetup ? (
          <div className="px-2 py-1.5 text-base leading-snug">
            <p className="line-clamp-3 text-muted-foreground">
              {getProviderStatusMessage(entry.snapshot, messages)}
            </p>
            <MenuItem
              className={cn(ROW_CLASS, "mt-1 -mx-2")}
              onClick={() => {
                props.onRequestClose?.();
                props.onOpenProviderSetup?.(instanceId);
              }}
            >
              {gt`Open provider setup`}
            </MenuItem>
          </div>
        ) : null}
        {current.length === 0 &&
        legacy.length === 0 &&
        !subProviderSections?.sections.length &&
        !needsSetup ? (
          <p className="px-2 py-2 text-base text-muted-foreground">
            {workspaceModelsScanning ? gt`Searching project models...` : "No models"}
          </p>
        ) : null}
        {renderUpdateRequiredNotices([entry])}
      </>
    );
  };

  const renderModelList = () => {
    if (isSearching) {
      return (
        <>
          {searchResults.length > 0 ? (
            searchResults.map((model) => renderModelItem(model, true))
          ) : (
            <p className="px-2 py-2 text-base text-muted-foreground">{gt`No models found`}</p>
          )}
          {renderUpdateRequiredNotices(instanceEntries.filter(matchesLockedProvider))}
        </>
      );
    }
    if (scopeEntry === "favorites") {
      return favoriteModels.length > 0 ? (
        favoriteModels.map((model) => renderModelItem(model, true))
      ) : (
        <p className="px-2 py-2 text-base text-muted-foreground">
          {isCascade ? (
            "Pin a model to see it here"
          ) : (
            <T>No pinned models yet. Pin a model to keep it here.</T>
          )}
        </p>
      );
    }
    if (onLegacyPage) {
      return (
        <>
          <CascadeBackItem ref={focusAfterSwap} onClick={() => setShowLegacy(false)} />
          {modelsForInstance(scopeEntry.instanceId).legacy.map((model) =>
            renderModelItem(model, false),
          )}
        </>
      );
    }
    return renderInstanceModels(scopeEntry);
  };

  const searchField = (
    <label className="flex h-9 shrink-0 items-center gap-2 rounded-sm border border-foreground/12 bg-foreground/4 px-2">
      <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <input
        ref={searchInputRef}
        // The menu focuses its first tabbable element as it opens; on touch that would raise
        // the keyboard, so the popup takes focus and a tap still reaches the field.
        tabIndex={coarsePointer ? -1 : undefined}
        aria-label={gt`Search models`}
        placeholder={gt`Search models`}
        className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        value={searchQuery}
        onChange={(event) => {
          setSearchQuery(event.target.value);
        }}
        onKeyDown={handleSearchKeyDown}
      />
    </label>
  );

  /** The model a provider was last used with, else its default, else its first. */
  const lastModelFor = (instanceId: ProviderInstanceId) => {
    const models = modelsForInstance(instanceId).all.filter(
      (model) => !model.isUnavailable && !getModelDisabledReason?.(instanceId, model.slug),
    );
    const last = cascade?.lastUsedModel?.(instanceId);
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

  if (cascade) {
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

  return (
    // One provider, so moving between provider icons does not repeat the hover delay.
    <TooltipProvider>
      <div
        ref={contentRef}
        className="-mx-1 -mt-1 flex min-h-0 flex-col last:-mb-1"
        data-model-picker-content="true"
        data-fork-model-picker="true"
        onKeyDownCapture={redirectTypingToSearch}
      >
        {renderProviderTabs()}
        <div className="flex min-w-0 flex-1 flex-col gap-1 p-2" data-fork-model-picker="list">
          {searchField}
          {/* Scrolls on its own so whatever the host renders below stays put. */}
          <div className="flex max-h-80 min-h-0 flex-col overflow-y-auto">{renderModelList()}</div>
        </div>
      </div>
    </TooltipProvider>
  );
});
