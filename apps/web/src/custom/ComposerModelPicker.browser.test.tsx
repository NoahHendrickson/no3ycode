// oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog)
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProviderOptionSelections } from "@t3tools/contracts/model";
import type { ServerProviderModel } from "@t3tools/contracts/server";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../test/render";
import { useComposerDraftStore } from "../composerDraftStore";
import { deriveProviderInstanceEntries } from "../providerInstances";
import { ComposerModelPicker } from "./ComposerModelPicker";

const codex = ProviderInstanceId.make("codex");
const grok = ProviderInstanceId.make("grok");

const model = (name: string, tiers: boolean): ServerProviderModel => ({
  slug: name.toLowerCase(),
  name,
  isCustom: false,
  capabilities: {
    optionDescriptors: [
      {
        id: "reasoningEffort",
        label: "Reasoning",
        type: "select",
        options: [
          { id: "low", label: "Low" },
          { id: "high", label: "High", isDefault: true },
        ],
      },
      ...(tiers
        ? [
            {
              id: "serviceTier",
              label: "Service Tier",
              type: "select" as const,
              options: [
                { id: "default", label: "Standard", isDefault: true },
                { id: "fast", label: "Fast" },
              ],
            },
          ]
        : []),
    ],
  },
});

const entries = deriveProviderInstanceEntries(
  [
    { instanceId: codex, models: [model("Sol", true), model("Astra", true)] },
    { instanceId: grok, models: [model("Comet", false), model("Nova", false)] },
  ].map(({ instanceId, models }) => ({
    instanceId,
    driver: ProviderDriverKind.make(instanceId),
    enabled: true,
    installed: true,
    version: null,
    status: "ready" as const,
    auth: { status: "authenticated" as const },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models,
    slashCommands: [],
    skills: [],
  })),
);

function Picker(props: { blocked?: ProviderInstanceId }) {
  const [selection, setSelection] = useState({ instanceId: codex, model: "astra" });
  const [options, setOptions] = useState<ProviderOptionSelections | undefined>();
  const entry = entries.find((candidate) => candidate.instanceId === selection.instanceId)!;
  return (
    <ComposerModelPicker
      environmentId={null}
      activeInstanceId={selection.instanceId}
      model={selection.model}
      lockedProvider={null}
      instanceEntries={entries}
      modelOptionsByInstance={new Map(entries.map((each) => [each.instanceId, each.models]))}
      getModelDisabledReason={(instanceId) =>
        instanceId === props.blocked ? "Another account" : null
      }
      onInstanceModelChange={(instanceId, next) => {
        setSelection({ instanceId, model: next });
        setOptions(undefined);
      }}
      traitsInput={{
        provider: entry.driverKind,
        instanceId: entry.instanceId,
        model: selection.model,
        models: entry.models,
        modelOptions: options,
        promptUltrathink: "none",
        onPromptEdit: () => {},
        onModelOptionsChange: setOptions,
      }}
    />
  );
}

const setting = (name: RegExp) => page.getByRole("menuitem", { name });
const choice = (name: RegExp) => page.getByRole("menuitemradio", { name });

it("sets each part of a model from its own submenu and keeps the menu open", async () => {
  // Wide enough for submenus; narrower, a setting drills in.
  await page.viewport(1280, 800);
  const sticky = useComposerDraftStore.getState().stickyModelSelectionByProvider;
  useComposerDraftStore.setState({
    stickyModelSelectionByProvider: { [grok]: { instanceId: grok, model: "nova" } },
  });
  using _sticky = {
    [Symbol.dispose]: () =>
      useComposerDraftStore.setState({ stickyModelSelectionByProvider: sticky }),
  };
  await using screen = await render(<Picker />);
  await screen.getByRole("button", { name: /Astra/ }).click();

  await setting(/^Effort/).click();
  await choice(/^Low/).click();
  await expect.element(choice(/^Low/)).not.toBeInTheDocument();
  await expect.element(setting(/^Effort.*Low/)).toBeVisible();
  // The keyboard carries on from the setting just changed.
  await expect.element(setting(/^Effort/)).toHaveFocus();

  await setting(/^Service tier/).click();
  await choice(/^Fast/).click();
  await expect.element(setting(/^Service tier.*Fast/)).toBeVisible();
  await expect.element(setting(/^Effort.*Low/)).toBeVisible();

  // Pinned changes the list, not the model.
  await setting(/^Provider/).click();
  await choice(/^Pinned/).click();
  await expect.element(setting(/^Provider.*Pinned/)).toBeVisible();
  await expect.element(setting(/^Model.*Astra/)).toBeVisible();

  // A provider brings back the model last used there.
  await setting(/^Provider/).click();
  await choice(/^grok/i).click();
  await expect.element(setting(/^Model.*Nova/)).toBeVisible();
  await expect.element(setting(/^Service tier/)).toHaveAttribute("aria-disabled", "true");

  // Typing on the settings searches every provider.
  await userEvent.keyboard("sol");
  await expect.element(page.getByRole("textbox", { name: "Search models" })).toHaveValue("sol");
  await userEvent.keyboard("{Enter}");
  await expect.element(setting(/^Model.*Sol/)).toBeVisible();
  await expect.element(setting(/^Provider.*codex/i)).toBeVisible();
});

it("disables a provider whose every model is blocked in this thread", async () => {
  await using screen = await render(<Picker blocked={grok} />);
  await screen.getByRole("button", { name: /Astra/ }).click();
  await setting(/^Provider/).click();
  await expect.element(choice(/^grok/i)).toHaveAttribute("aria-disabled", "true");
});
