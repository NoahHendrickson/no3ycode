import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import type { ServerProviderModel } from "@t3tools/contracts/server";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { useState } from "react";
import { screen, userEvent } from "storybook/test";

import { runtimeModeOptions, resolveRuntimeModeOption } from "~/components/chat/runtimeModeConfig";
import { ComposerModelPicker } from "~/custom/ComposerModelPicker";
import { deriveProviderInstanceEntries } from "~/providerInstances";

import { serverProvider } from "../fixtures/serverProvider.ts";

// A snapshot of the bundled manifest's profiles on 2026-11-26
// (apps/server/src/provider/model-manifest.json); the remote manifest moves on without it.
const CLAUDE_EFFORT: ProviderOptionDescriptor = {
  id: "effort",
  label: "Reasoning",
  type: "select",
  options: [
    { id: "low", label: "Low" },
    { id: "medium", label: "Medium" },
    { id: "high", label: "High", isDefault: true },
    { id: "xhigh", label: "Extra High" },
    { id: "max", label: "Max" },
    { id: "ultrathink", label: "Ultrathink" },
  ],
  promptInjectedValues: ["ultrathink"],
};
const FAST_MODE: ProviderOptionDescriptor = { id: "fastMode", label: "Fast Mode", type: "boolean" };
const ULTRACODE: ProviderOptionDescriptor = {
  id: "ultracode",
  label: "Ultracode",
  type: "boolean",
};
const CODEX_EFFORT: ProviderOptionDescriptor = {
  id: "reasoningEffort",
  label: "Reasoning",
  type: "select",
  options: [
    { id: "low", label: "Low" },
    { id: "medium", label: "Medium" },
    { id: "high", label: "High", isDefault: true },
    { id: "xhigh", label: "Extra High" },
  ],
};
const SERVICE_TIER: ProviderOptionDescriptor = {
  id: "serviceTier",
  label: "Service Tier",
  type: "select",
  options: [
    { id: "default", label: "Standard", isDefault: true },
    { id: "fast", label: "Fast" },
  ],
};

const model = (
  slug: string,
  name: string,
  optionDescriptors: ReadonlyArray<ProviderOptionDescriptor>,
  isLegacy = false,
): ServerProviderModel => ({
  slug,
  name,
  isCustom: false,
  ...(isLegacy ? { isLegacy } : {}),
  capabilities: { optionDescriptors: [...optionDescriptors] },
});

const ENTRIES = deriveProviderInstanceEntries([
  serverProvider("claudeAgent", "Claude", {
    models: [
      model("claude-opus-5-5", "Claude Opus 5.5", [CLAUDE_EFFORT, ULTRACODE, FAST_MODE]),
      model("claude-sonnet-5-5", "Claude Sonnet 5.5", [CLAUDE_EFFORT]),
      model("claude-fable-5-2", "Claude Fable 5.2", [CLAUDE_EFFORT, FAST_MODE]),
      model("claude-haiku-5-5", "Claude Haiku 5.5", [CLAUDE_EFFORT]),
      model("claude-opus-5", "Claude Opus 5", [CLAUDE_EFFORT, FAST_MODE], true),
      model("claude-sonnet-5", "Claude Sonnet 5", [CLAUDE_EFFORT], true),
      model("claude-fable-5-1", "Claude Fable 5.1", [CLAUDE_EFFORT], true),
    ],
  }),
  serverProvider("codex", "Codex", {
    models: [
      model("gpt-6.1-sol", "GPT-6.1 Sol", [CODEX_EFFORT, SERVICE_TIER]),
      model("gpt-6-astra", "GPT-6 Astra", [CODEX_EFFORT, SERVICE_TIER]),
      model("gpt-6-luna", "GPT-6 Luna", [CODEX_EFFORT, SERVICE_TIER]),
      model("gpt-6-sol", "GPT-6 Sol", [CODEX_EFFORT], true),
    ],
  }),
  serverProvider("antigravity", "Antigravity", {
    models: [
      model("gemini-4-carbon", "Gemini 4 Carbon", []),
      model("gemini-4-argon", "Gemini 4 Argon", []),
      model("gemini-3.8-flash", "Gemini 3.8 Flash", []),
    ],
  }),
  serverProvider("cursor", "Cursor", { status: "error", message: "Needs a paid plan." }),
]);
const MODELS_BY_INSTANCE = new Map(ENTRIES.map((entry) => [entry.instanceId, entry.models]));

const PERMISSIONS = runtimeModeOptions.map((mode) => resolveRuntimeModeOption(mode));

/** The composer's model menu, open: a pick, an effort or a permission moves this story's own
    selection. */
function ModelPicker(props: { selection: ModelSelection }) {
  const [selection, setSelection] = useState(props.selection);
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>("full-access");
  const [open, setOpen] = useState(true);
  const entry = ENTRIES.find((candidate) => candidate.instanceId === selection.instanceId)!;
  return (
    <ComposerModelPicker
      environmentId={null}
      isComposerOwned
      activeInstanceId={selection.instanceId}
      model={selection.model}
      lockedProvider={null}
      instanceEntries={ENTRIES}
      modelOptionsByInstance={MODELS_BY_INSTANCE}
      open={open}
      onOpenChange={setOpen}
      onInstanceModelChange={(instanceId, next) => setSelection({ instanceId, model: next })}
      permission={{ runtimeMode, options: PERMISSIONS, onChange: setRuntimeMode }}
      traitsInput={{
        provider: entry.driverKind,
        instanceId: entry.instanceId,
        models: entry.models,
        model: selection.model,
        modelOptions: selection.options,
        promptUltrathink: "none",
        onPromptEdit: () => {},
        onModelOptionsChange: (options) =>
          setSelection(({ instanceId, model }) => ({
            instanceId,
            model,
            ...(options ? { options } : {}),
          })),
      }}
    />
  );
}

const meta = {
  title: "Fork/Model picker",
  component: ModelPicker,
  // Opens above its trigger, as it does from the composer's control row.
  parameters: { surface: "composer", router: true },
  args: {
    selection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "claude-opus-5-5" },
  },
} satisfies Meta<typeof ModelPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const openSetting = (name: RegExp) => async () => {
  await userEvent.click(await screen.findByRole("menuitem", { name }));
};

/** The settings, each with its value: Provider, Model, Effort, Permission, Service tier. Hovering
    one opens its choices beside the menu, 4px clear of it. */
export const Menu: Story = {};

/** Pinned models first, then every provider; one that cannot be used says why. */
export const Providers: Story = { play: openSetting(/^Provider/u) };

/** The chosen provider's models in family order under the search, legacy ones one level on. */
export const Models: Story = { play: openSetting(/^Model/u) };

/** The model's effort levels, then its switches as checkbox rows. */
export const EffortMenu: Story = { play: openSetting(/^Effort/u) };

export const Permissions: Story = { play: openSetting(/^Permission/u) };

/** Grayed out on a model that only runs at Standard. */
export const ServiceTier: Story = { play: openSetting(/^Service tier/u) };

/** Typing anywhere searches every provider: one flat list, each row led by its provider's mark. */
export const Search: Story = {
  play: async () => {
    await screen.findByRole("menuitem", { name: /^Provider/u });
    await userEvent.keyboard("o");
  },
};
