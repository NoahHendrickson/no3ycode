import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { createModelCapabilities, createModelSelection } from "@t3tools/shared/model";
import { describe, expect, it } from "vite-plus/test";

import { forkThreadModelWords } from "./forkThreadModel.logic";

const titleCase = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** A catalog entry with one effort control, shaped as each provider reports it. */
function provider(
  driver: string,
  model: { readonly slug: string; readonly name: string },
  control: { readonly id: string; readonly role?: "reasoning"; readonly currentValue?: string },
) {
  return {
    driver: ProviderDriverKind.make(driver),
    models: [
      {
        ...model,
        isCustom: false,
        capabilities: createModelCapabilities({
          optionDescriptors: [
            {
              ...control,
              label: titleCase(control.id),
              type: "select",
              options: ["low", "medium", "high"].map((id) => ({
                id,
                label: titleCase(id),
                ...(id === "medium" ? { isDefault: true } : {}),
              })),
            },
          ],
        }),
      },
    ],
  };
}

const providers = {
  antigravity: provider(
    "antigravity",
    { slug: "gemini-4-neon", name: "Gemini 4 Neon" },
    { id: "thought_level", role: "reasoning", currentValue: "high" },
  ),
  claudeAgent: provider(
    "claudeAgent",
    { slug: "claude-opus-5-5", name: "Claude Opus 5.5" },
    { id: "effort" },
  ),
  codex: provider(
    "codex",
    { slug: "gpt-6-astra", name: "GPT-6-Astra" },
    { id: "reasoningEffort", currentValue: "medium" },
  ),
};

describe("forkThreadModelWords", () => {
  it.each([
    ["antigravity", "gemini-4-neon", [], "Gemini 4 Neon", "High"],
    [
      "antigravity",
      "gemini-4-neon",
      [{ id: "thought_level", value: "low" }],
      "Gemini 4 Neon",
      "Low",
    ],
    ["claudeAgent", "claude-opus-5-5", [{ id: "effort", value: "high" }], "Opus 5.5", "High"],
    ["claudeAgent", "claude-opus-5-5", [], "Opus 5.5", "Medium"],
    ["codex", "gpt-6-astra", [], "GPT-6-Astra", "Medium"],
    [
      "codex",
      "gpt-6-astra",
      [{ id: "reasoningEffort", value: "retired-effort" }],
      "GPT-6-Astra",
      null,
    ],
  ] as const)("names %s %s with options %j as %s %s", (instance, model, options, label, effort) => {
    const selection = createModelSelection(ProviderInstanceId.make(instance), model, [...options]);
    expect(forkThreadModelWords(selection, providers[instance])).toEqual({ label, effort });
  });

  it("keeps the slug's words and no effort before providers load", () => {
    const selection = createModelSelection(ProviderInstanceId.make("antigravity"), "gemini-4-neon");
    const words = forkThreadModelWords(selection, undefined);
    expect([words.label, words.effort]).toEqual(["Gemini 4 Neon", null]);
  });
});
