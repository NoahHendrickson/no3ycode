import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import type { ServerProviderModel } from "@t3tools/contracts/server";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { choosePoolModel } from "@t3tools/shared/usageLimits";
import { useState } from "react";
import { screen, userEvent, within } from "storybook/test";

import { Button } from "~/components/ui/button";
import { ThreadModelMenu } from "~/custom/sprints/ThreadModelMenu";
import { deriveProviderInstanceEntries } from "~/providerInstances";

import { serverProvider } from "../fixtures/serverProvider.ts";

const CHECKED_AT = "2026-12-21T09:00:00.000Z";
const EFFORT: ProviderOptionDescriptor = {
  id: "effort",
  label: "Reasoning",
  type: "select",
  options: [
    { id: "low", label: "Low" },
    { id: "medium", label: "Medium" },
    { id: "high", label: "High", isDefault: true },
    { id: "xhigh", label: "Extra High" },
    { id: "max", label: "Max" },
  ],
};
const FAST_MODE: ProviderOptionDescriptor = { id: "fastMode", label: "Fast Mode", type: "boolean" };

const model = (
  slug: string,
  name: string,
  optionDescriptors: ReadonlyArray<ProviderOptionDescriptor>,
): ServerProviderModel => ({
  slug,
  name,
  isCustom: false,
  capabilities: { optionDescriptors: [...optionDescriptors] },
});
const usage = (...windows: ReadonlyArray<ServerProviderUsageWindow>) => ({
  usageLimits: { checkedAt: CHECKED_AT, windows },
});

const PROVIDERS = [
  serverProvider("claudeAgent", "Claude", {
    models: [
      model("claude-fable-5-2", "Claude Fable 5.2", [EFFORT, FAST_MODE]),
      model("claude-opus-5-6", "Claude Opus 5.6", [EFFORT, FAST_MODE]),
      model("claude-sonnet-5-6", "Claude Sonnet 5.6", [EFFORT]),
      model("claude-haiku-5-5", "Claude Haiku 5.5", [EFFORT]),
    ],
    ...usage(
      { id: "five_hour", kind: "session", label: "5h", usedPercent: 12, windowDurationMins: 300 },
      { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: 3 },
    ),
  }),
  serverProvider("codex", "Codex", {
    models: [
      model("gpt-6.3-astra", "GPT-6.3 Astra", [EFFORT, FAST_MODE]),
      model("gpt-6.3-sol", "GPT-6.3 Sol", [EFFORT, FAST_MODE]),
      model("gpt-6-luna", "GPT-6 Luna", [EFFORT]),
    ],
    ...usage({ id: "secondary", kind: "weekly", label: "Weekly", usedPercent: 38 }),
  }),
  serverProvider("cursor", "Cursor", { models: [model("composer-3", "Composer 3", [])] }),
  serverProvider("antigravity", "Antigravity", {
    models: [model("gemini-4-neon", "Gemini 4 Neon", [EFFORT])],
    status: "error",
  }),
];
const ENTRIES = deriveProviderInstanceEntries(PROVIDERS);
const MODELS_BY_INSTANCE = new Map(ENTRIES.map((entry) => [entry.instanceId, entry.models]));
const pick = (instance: string, slug: string, effort?: string): ModelSelection => ({
  instanceId: ProviderInstanceId.make(instance),
  model: slug,
  ...(effort ? { options: [{ id: "effort", value: effort }] } : {}),
});

/** The menu over models this story keeps, saved at once. */
function ThreadModels(props: { models: readonly ModelSelection[]; disabled?: boolean }) {
  const [models, setModels] = useState(props.models);
  return (
    <div className="flex w-96 justify-end">
      <ThreadModelMenu
        environmentId={null}
        trigger={<Button variant="ghost" size="sm" />}
        triggerContent="Models"
        models={models}
        choice={choosePoolModel(models, PROVIDERS, Date.parse(CHECKED_AT))}
        instanceEntries={ENTRIES}
        modelOptionsByInstance={MODELS_BY_INSTANCE}
        disabled={props.disabled ?? false}
        onChange={setModels}
      />
    </div>
  );
}

const openMenu = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Models" }));
};

const meta = {
  title: "Fork/Thread models",
  component: ThreadModels,
  parameters: { router: true },
  args: { models: [pick("claudeAgent", "claude-opus-5-6")] },
  play: openMenu,
} satisfies Meta<typeof ThreadModels>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One model for a project's new threads: a click on another name switches to it, a click on its
    box adds it. Each row carries its effort as a dropdown, the ticked one at rest. */
export const OneModel: Story = {};

/** The effort dropdown, which a row that is not ticked offers too. */
export const Effort: Story = {
  play: async () => {
    await openMenu();
    const row = await screen.findByRole("menuitemcheckbox", { name: /Opus/ });
    await userEvent.click(within(row).getByRole("button", { name: /^Effort/ }));
  },
};

/** Two or three ticked models are listed on top in the order threads try them. At three, the
    other rows wait until one is unticked. */
export const SeveralModels: Story = {
  args: {
    models: [
      pick("claudeAgent", "claude-opus-5-6"),
      pick("codex", "gpt-6.3-astra", "xhigh"),
      pick("cursor", "composer-3"),
    ],
  },
};

/** A model whose provider is unavailable stays listed on top, so it can be swapped or unticked. */
export const Unavailable: Story = {
  args: { models: [pick("antigravity", "gemini-4-neon"), pick("cursor", "composer-3")] },
};

/** A project this person cannot change. */
export const ReadOnly: Story = {
  args: {
    disabled: true,
    models: [pick("claudeAgent", "claude-opus-5-6"), pick("codex", "gpt-6.3-astra", "xhigh")],
  },
};
