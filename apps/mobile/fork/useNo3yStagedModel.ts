import {
  getPromptControlledTraits,
  getTraitSelectChange,
} from "@t3tools/client-runtime/model-traits";
import type { ManagedPolicySummary } from "@t3tools/contracts";
import * as Haptics from "expo-haptics";
import { useMessages } from "gt-react-native";
import { useState } from "react";
import type { ModelOption } from "../src/lib/modelOptions";
import {
  applyProviderOptionSelection,
  resolveProviderOptionDescriptors,
} from "../src/lib/providerOptions";
import { useEnvironmentQuery } from "../src/state/query";
import { serverEnvironment } from "../src/state/server";
import type { ThreadSettingsSessionProps } from "../src/features/threads/ThreadSettingsSheet";
import {
  compatibleRuntimeModeForChoices,
  runtimeModeChoicesForSupportedModes,
  withManagedRuntimeModeLimits,
  withProviderRuntimeModeLimits,
  type RuntimeModeChoice,
} from "../src/features/threads/thread-settings-options";
import {
  canCommitPendingModel,
  pendingModelAfterPress,
} from "../src/features/threads/thread-settings-sheet-state";
import { NO3Y_MODEL_SHEET } from "./No3yModelPicker";

function runtimeModeChoicesForBoth(
  staged: ReadonlyArray<RuntimeModeChoice>,
  applied: ReadonlyArray<RuntimeModeChoice>,
): ReadonlyArray<RuntimeModeChoice> {
  return staged.flatMap((choice) => {
    const appliedChoice = applied.find((entry) => entry.mode === choice.mode);
    if (!appliedChoice) return [];
    return choice.disabledReason === undefined && appliedChoice.disabledReason !== undefined
      ? [{ ...choice, disabledReason: appliedChoice.disabledReason }]
      : [choice];
  });
}

export function useNo3yStagedModel(
  props: ThreadSettingsSessionProps,
  appliedModel: ModelOption | null,
  isApplied: (option: ModelOption) => boolean,
  policy: ManagedPolicySummary | undefined,
  showModelUnavailable: () => void,
) {
  const messages = useMessages();
  const [providerFilter, setProviderFilter] = useState<string | null>(null);
  const [pendingModel, setPendingModel] = useState<ModelOption | null>(null);
  // A staged prompt rewrites the draft text it was made from; if that text changes while the
  // sheet is open (outbox recovery appends a message), the rewrite is dropped, not saved over it.
  const [stagedPrompt, setStagedPrompt] = useState<{
    readonly source: string;
    readonly prompt: string;
  } | null>(null);
  const pendingPrompt =
    stagedPrompt !== null && stagedPrompt.source === props.prompt ? stagedPrompt.prompt : null;
  const displayedPrompt = pendingModel ? (pendingPrompt ?? props.prompt) : props.prompt;

  const isDisplayed = (option: ModelOption) =>
    pendingModel ? option.key === pendingModel.key : isApplied(option);
  const displayedDescriptors = resolveProviderOptionDescriptors({
    capabilities: (pendingModel ?? appliedModel)?.capabilities,
    selections: pendingModel ? pendingModel.selection.options : props.selectedModel?.options,
  });
  const promptTraits = getPromptControlledTraits(displayedDescriptors, displayedPrompt);
  // The sheet mounts when it opens, which asks again once the last answer is a few seconds old.
  const runtimeModeLimitsFor = (model: ModelOption | null) =>
    props.environmentId && props.cwd && model
      ? serverEnvironment.providerRuntimeModeLimits({
          environmentId: props.environmentId,
          input: { instanceId: model.selection.instanceId, cwd: props.cwd },
        })
      : null;
  const appliedRuntimeModeLimits = useEnvironmentQuery(runtimeModeLimitsFor(appliedModel)).data
    ?.limits;
  const pendingRuntimeModeLimits = useEnvironmentQuery(runtimeModeLimitsFor(pendingModel)).data
    ?.limits;
  const runtimeModeChoicesFor = (
    model: ModelOption | null,
    limits: typeof appliedRuntimeModeLimits,
  ) =>
    withProviderRuntimeModeLimits(
      withManagedRuntimeModeLimits(
        runtimeModeChoicesForSupportedModes(model?.supportedRuntimeModes),
        [policy],
        messages,
      ),
      limits,
      messages,
    );
  const appliedRuntimeModeChoices = runtimeModeChoicesFor(appliedModel, appliedRuntimeModeLimits);
  const runtimeModeChoices = pendingModel
    ? runtimeModeChoicesForBoth(
        runtimeModeChoicesFor(pendingModel, pendingRuntimeModeLimits),
        appliedRuntimeModeChoices,
      )
    : appliedRuntimeModeChoices;
  const compatibleRuntimeMode = compatibleRuntimeModeForChoices(
    props.runtimeMode,
    runtimeModeChoices,
  );

  const applyModel = (
    model: ModelOption,
    mode: typeof props.runtimeMode,
    prompt?: string | null,
  ) => {
    props.onSelectModel(model);
    if (prompt != null && prompt !== props.prompt) props.onPromptChange(prompt);
    if (mode !== props.runtimeMode) props.onUpdateRuntimeMode(mode);
  };

  const commitPendingModel = () => {
    if (pendingModel) {
      if (!canCommitPendingModel(pendingModel, props.providerGroups)) {
        showModelUnavailable();
        return false;
      }
      void Haptics.selectionAsync();
      applyModel(pendingModel, compatibleRuntimeMode, pendingPrompt);
    }
    return true;
  };

  const applyOptionChange = (id: string, value: string | boolean) => {
    const descriptor = displayedDescriptors.find((entry) => entry.id === id);
    const change =
      descriptor?.type === "select" && typeof value === "string"
        ? getTraitSelectChange(
            { ...promptTraits, descriptors: displayedDescriptors },
            descriptor,
            displayedPrompt,
            value,
          )
        : null;
    if (descriptor?.type === "select") {
      if (!change) return;
      if (change.prompt !== displayedPrompt) {
        if (pendingModel) {
          setStagedPrompt({ source: props.prompt, prompt: change.prompt });
        } else {
          props.onPromptChange(change.prompt);
        }
      }
    }
    const next = change
      ? (change.modelOptions ?? [])
      : applyProviderOptionSelection(displayedDescriptors, { id, value });
    if (!next) {
      return;
    }
    if (pendingModel) {
      setPendingModel({
        ...pendingModel,
        selection: { ...pendingModel.selection, options: next },
      });
    } else {
      props.onUpdateOptionSelections(next);
    }
  };

  const pressModel = (option: ModelOption) => {
    const selection = pendingModelAfterPress({
      pressed: option,
      pressedIsApplied: isApplied(option),
      restoreSelection: props.restoreSelection,
    });
    if (NO3Y_MODEL_SHEET) {
      void Haptics.selectionAsync();
      if (isApplied(option) || option.key !== pendingModel?.key) setStagedPrompt(null);
      setPendingModel(option.key === pendingModel?.key ? pendingModel : selection);
      return;
    }
    if (selection && !canCommitPendingModel(selection, props.providerGroups)) {
      showModelUnavailable();
      return;
    }
    void Haptics.selectionAsync();
    if (selection) {
      const mode = compatibleRuntimeModeForChoices(
        props.runtimeMode,
        runtimeModeChoicesForSupportedModes(selection.supportedRuntimeModes),
      );
      applyModel(selection, mode);
    }
    props.onClose();
  };

  return {
    runtimeMode: compatibleRuntimeMode,
    runtimeModeChoices,
    displayedDescriptors,
    promptTraits,
    providerFilter,
    setProviderFilter,
    commitPendingModel,
    isDisplayed,
    displayedModelSelection: pendingModel?.selection ?? props.selectedModel,
    reportedModelSelection: pendingModel ? null : (props.reportedModelSelection ?? null),
    applyOptionChange,
    pressModel,
  };
}
