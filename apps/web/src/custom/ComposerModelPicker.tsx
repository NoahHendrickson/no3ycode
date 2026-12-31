// oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
/** The composer's model menu: hands ProviderModelPicker the settings after Provider and Model.
    Scheduled tasks reuse it through their own options callback, without a conversation draft.
    See `.fork/customizations.yaml#fork-model-picker`. */
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { getProviderOptionCurrentLabel } from "@t3tools/shared/model";
import { useMessages } from "gt-react";
import type { ComponentProps } from "react";

import {
  ComposerPermissionsSection,
  type RuntimeModeOption,
} from "../components/chat/ComposerFooterControls";
// Through the alias: a relative import type-checks against upstream's module,
// not the shadow that adds `traitsLabel` and `cascade`.
import { ProviderModelPicker } from "~/components/chat/ProviderModelPicker";
import { MenuRadioGroup, MenuRadioItem, MenuRadioItemIndicator } from "~/components/ui/menu";
import {
  type ComposerModelTraits,
  type ComposerModelTraitsInput,
  resolveComposerModelTraits,
  splitServiceTier,
} from "./composerModelTraits";
import { EffortOptions, type EffortTraits, useTraitWrites } from "./effortMenu";
import type { MenuCascadeSection } from "./modelMenuCascade";

type Traits = NonNullable<ComposerModelTraits>;
type ServiceTier = NonNullable<ReturnType<typeof splitServiceTier>["serviceTier"]>;

export type ComposerModelPermission = {
  readonly runtimeMode: RuntimeMode;
  readonly options: ReadonlyArray<RuntimeModeOption>;
  readonly onChange: (mode: RuntimeMode) => void;
};

function ServiceTierOptions(props: {
  input: ComposerModelTraitsInput;
  traits: Traits;
  tier: ServiceTier;
  onChosen: () => void;
}) {
  const { tier } = props;
  const { writeOption } = useTraitWrites(props.input, props.traits);
  return (
    <MenuRadioGroup aria-label="Service tier" value={tier.value}>
      {tier.options.map((option) => (
        <MenuRadioItem
          key={option.label}
          value={option.value}
          closeOnClick={false}
          onClick={() => {
            props.onChosen();
            if (option.value !== tier.value) writeOption(tier.descriptor, option.value);
          }}
        >
          <span className="flex w-full items-center gap-3 py-0.5 text-base">
            <span className="flex min-w-0 flex-1 flex-col">
              <span>{option.label}</span>
              {option.description ? (
                <span className="text-sm leading-5 text-muted-foreground">
                  {option.description}
                </span>
              ) : null}
            </span>
            <MenuRadioItemIndicator />
          </span>
        </MenuRadioItem>
      ))}
    </MenuRadioGroup>
  );
}

/** The Effort row's value: the level, then each switch that is on ("High + Ultracode"). */
function effortValue({ effort, toggles }: EffortTraits) {
  const parts = [
    effort?.level?.label,
    ...toggles.filter((toggle) => toggle.checked).map((toggle) => toggle.label),
  ].filter((part) => part !== undefined);
  return parts.join(" + ") || "Options";
}

const EFFORT_ROW = { id: "effort", label: "Effort", popupClassName: "w-54" } as const;
const TIER_ROW = { id: "serviceTier", label: "Service tier", popupClassName: "w-59" } as const;

function traitSections(input: ComposerModelTraitsInput, traits: ComposerModelTraits) {
  const readOnly = { disabled: true, render: () => null };
  // A saved model that is no longer listed: its options, read-only as they were saved.
  if (traits?.modelIsUnavailable) {
    const saved = splitServiceTier({ selects: traits.savedRows, toggles: [] });
    const labels = saved.effortTraits.selects
      .map((row) => getProviderOptionCurrentLabel(row))
      .filter(Boolean);
    const tier = saved.serviceTier && getProviderOptionCurrentLabel(saved.serviceTier.descriptor);
    return {
      effort: { ...EFFORT_ROW, value: labels.join(", ") || "Not available", ...readOnly },
      serviceTier: { ...TIER_ROW, value: tier || "Standard", ...readOnly },
    };
  }
  const split = traits ? splitServiceTier(traits) : null;
  const shown = split?.effortTraits;
  const tier = split?.serviceTier;
  const offersEffort =
    shown && (shown.effort || shown.selects.length > 0 || shown.toggles.length > 0);
  const effort: MenuCascadeSection =
    traits && offersEffort
      ? {
          ...EFFORT_ROW,
          value: effortValue(shown),
          render: (done) => (
            <EffortOptions inSubmenu input={input} traits={traits} shown={shown} onChosen={done} />
          ),
        }
      : { ...EFFORT_ROW, value: "Not available", ...readOnly };
  const serviceTier: MenuCascadeSection =
    traits && tier
      ? {
          ...TIER_ROW,
          value: tier.options.find((option) => option.value === tier.value)?.label ?? "Standard",
          render: (done) => (
            <ServiceTierOptions input={input} traits={traits} tier={tier} onChosen={done} />
          ),
        }
      : { ...TIER_ROW, value: "Standard", ...readOnly };
  return { effort, serviceTier };
}

export function ComposerModelPicker({
  traitsInput,
  permission,
  ...pickerProps
}: Omit<ComponentProps<typeof ProviderModelPicker>, "traitsLabel" | "cascade"> & {
  traitsInput: ComposerModelTraitsInput;
  permission?: ComposerModelPermission;
}) {
  const traits = resolveComposerModelTraits(traitsInput, useMessages());
  const { effort, serviceTier } = traitSections(traitsInput, traits);
  const permissionSections: MenuCascadeSection[] = permission
    ? [
        {
          id: "permissions",
          label: "Permission",
          value:
            permission.options.find((option) => option.mode === permission.runtimeMode)?.label ??
            "",
          popupClassName: "w-67",
          render: (done) => (
            <ComposerPermissionsSection
              runtimeMode={permission.runtimeMode}
              runtimeModeOptions={permission.options}
              onRuntimeModeChange={permission.onChange}
              onChosen={done}
            />
          ),
        },
      ]
    : [];
  return (
    <ProviderModelPicker
      {...pickerProps}
      cascade={[effort, ...permissionSections, serviceTier]}
      {...(traits ? { traitsLabel: traits.trigger.label } : {})}
    />
  );
}
