/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import {
  parseSprintThreadModels,
  withSprintThreadModel,
} from "@t3tools/client-runtime/fork-sprint-threads";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import type { ServerProvider } from "@t3tools/contracts/server";
import { choosePoolModel } from "@t3tools/shared/usageLimits";
import { useRef, useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { deriveProviderInstanceEntries } from "~/providerInstances";

import { ThreadModelMenu } from "./ThreadModelMenu";
import { useThreadModelSaves } from "./useThreadModelSaves";

const NOW = "2026-12-21T09:00:00.000Z";
const EFFORT: ProviderOptionDescriptor = {
  id: "effort",
  label: "Reasoning",
  type: "select",
  options: [
    { id: "low", label: "Low" },
    { id: "high", label: "High", isDefault: true },
  ],
};
const FAST: ProviderOptionDescriptor = { id: "fastMode", label: "Fast Mode", type: "boolean" };
const provider = (
  driver: string,
  models: Record<string, ProviderOptionDescriptor[]>,
  extra: Partial<ServerProvider> = {},
): ServerProvider => ({
  instanceId: ProviderInstanceId.make(driver),
  driver: ProviderDriverKind.make(driver),
  enabled: true,
  installed: true,
  version: null,
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: NOW,
  models: Object.entries(models).map(([name, optionDescriptors]) => ({
    slug: name.toLowerCase(),
    name,
    isCustom: false,
    capabilities: { optionDescriptors },
  })),
  slashCommands: [],
  skills: [],
  ...extra,
});
const PROVIDERS = [
  provider(
    "codex",
    { Astra: [EFFORT, FAST], Sol: [EFFORT, FAST], Luna: [EFFORT], Terra: [] },
    {
      usageLimits: {
        checkedAt: NOW,
        windows: [{ id: "secondary", kind: "weekly", label: "Weekly", usedPercent: 38 }],
      },
    },
  ),
  provider("antigravity", { Neon: [EFFORT] }, { status: "error" }),
];
const ENTRIES = deriveProviderInstanceEntries(PROVIDERS);
const MODELS = new Map(ENTRIES.map((entry) => [entry.instanceId, entry.models]));
const codex = (model: string, options?: ModelSelection["options"]): ModelSelection => ({
  instanceId: ProviderInstanceId.make("codex"),
  model,
  ...(options ? { options } : {}),
});

function Harness(props: {
  initial: readonly ModelSelection[];
  onChange: (models: readonly ModelSelection[]) => void;
}) {
  const [models, setModels] = useState(props.initial);
  return (
    <ThreadModelMenu
      environmentId={null}
      trigger={<button type="button" />}
      triggerContent="Models"
      models={models}
      choice={choosePoolModel(models, PROVIDERS, Date.parse(NOW))}
      instanceEntries={ENTRIES}
      modelOptionsByInstance={MODELS}
      disabled={false}
      onChange={(next) => {
        props.onChange(next);
        setModels(next);
      }}
    />
  );
}

const row = (name: string) => page.getByRole("menuitemcheckbox", { name: new RegExp(name) }).last();
const box = (name: string) =>
  row(name).element().querySelector<HTMLButtonElement>("[data-model-row-checkbox]")!;

it("swaps the only model by name, adds by box, and keeps one to three ticked", async () => {
  const onChange = vi.fn();
  await using screen = await render(<Harness initial={[codex("astra")]} onChange={onChange} />);
  await screen.getByRole("button", { name: "Models" }).click();

  // The last one stays ticked.
  await userEvent.click(box("Astra"));
  expect(onChange).not.toHaveBeenCalled();
  await row("Sol").click({ position: { x: 60, y: 12 } });
  expect(onChange).toHaveBeenLastCalledWith([codex("sol")]);

  await userEvent.click(box("Luna"));
  expect(onChange).toHaveBeenLastCalledWith([codex("sol"), codex("luna")]);
  // With several ticked, a name ticks too rather than replacing them all.
  await row("Terra").click({ position: { x: 60, y: 12 } });
  expect(onChange).toHaveBeenLastCalledWith([codex("sol"), codex("luna"), codex("terra")]);

  await expect.element(row("Astra")).toHaveAttribute("aria-disabled", "true");
  const picked = page.getByRole("group", { name: "Selected models" });
  await expect.element(picked.getByText("Next")).toBeVisible();
  await picked.getByRole("button", { name: "Move up" }).last().click();
  expect(onChange).toHaveBeenLastCalledWith([codex("sol"), codex("terra"), codex("luna")]);
  await picked.getByRole("menuitemcheckbox", { name: /Sol/ }).click({ position: { x: 60, y: 12 } });
  expect(onChange).toHaveBeenLastCalledWith([codex("terra"), codex("luna")]);
});

it("sets effort before a model is ticked, and fast mode after", async () => {
  const onChange = vi.fn();
  await using screen = await render(<Harness initial={[codex("astra")]} onChange={onChange} />);
  await screen.getByRole("button", { name: "Models" }).click();

  await row("Sol").hover();
  await row("Sol")
    .getByRole("button", { name: /^Effort/ })
    .click();
  expect(onChange).not.toHaveBeenCalled();
  await page.getByRole("menuitemradio", { name: /Low/ }).click();
  const sol = codex("sol", [
    { id: "effort", value: "low" },
    { id: "fastMode", value: false },
  ]);
  expect(onChange).toHaveBeenLastCalledWith([codex("astra"), sol]);

  const picked = page.getByRole("group", { name: "Selected models" });
  await picked.getByRole("button", { name: "Effort: High" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Fast Mode" }).click();
  const [astra, second] = onChange.mock.lastCall![0];
  expect(astra.options).toContainEqual({ id: "fastMode", value: true });
  expect(second).toEqual(sol);

  // Escape closes the dropdown, then the menu.
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("group", { name: "Effort" })).not.toBeInTheDocument();
  await expect.element(picked).toBeVisible();
  // A model without the setting has no dropdown.
  await row("Terra").hover();
  expect(row("Terra").element().querySelector('[aria-label^="Effort"]')).toBeNull();
});

it("ticks a search result with Space, and one whose shown effort is chosen", async () => {
  const onChange = vi.fn();
  await using screen = await render(<Harness initial={[codex("astra")]} onChange={onChange} />);
  await screen.getByRole("button", { name: "Models" }).click();
  await page.getByRole("textbox", { name: "Search models" }).fill("sol");
  await row("Sol").hover();
  await row("Sol").getByRole("button", { name: "Effort: High" }).click();
  await page.getByRole("menuitemradio", { name: /High/ }).click();
  expect(onChange.mock.lastCall![0].map((model: ModelSelection) => model.model)).toEqual([
    "astra",
    "sol",
  ]);

  await vi.waitFor(() => expect(box("Sol").textContent).toBe("2"));
  (row("Sol").element() as HTMLElement).focus();
  await userEvent.keyboard(" ");
  expect(onChange).toHaveBeenLastCalledWith([codex("astra")]);
  const search = page.getByRole("textbox", { name: "Search models" });
  await expect.element(search).toHaveValue("sol");

  // With two ticked, a click on a name adds a third and keeps the search for the next.
  await userEvent.click(box("Sol"));
  await search.fill("a");
  await row("Luna").click({ position: { x: 90, y: 12 } });
  expect(onChange.mock.lastCall![0]).toHaveLength(3);
  await expect.element(search).toHaveValue("a");
});

it("ticks, opens effort and reorders from the keyboard", async () => {
  const onChange = vi.fn();
  await using screen = await render(<Harness initial={[codex("astra")]} onChange={onChange} />);
  await screen.getByRole("button", { name: "Models" }).click();
  await expect.element(page.getByRole("textbox", { name: "Search models" })).toHaveFocus();

  await vi.waitFor(async () => {
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toContain("Sol");
  });
  await userEvent.keyboard(" ");
  expect(onChange).toHaveBeenLastCalledWith([codex("astra"), codex("sol")]);
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(page.getByRole("menuitemradio", { name: /High/ })).toHaveFocus();
  await userEvent.keyboard("{ArrowUp}{Enter}");
  const low = codex("sol", [
    { id: "effort", value: "low" },
    { id: "fastMode", value: false },
  ]);
  expect(onChange).toHaveBeenLastCalledWith([codex("astra"), low]);
  await expect.element(page.getByRole("group", { name: "Effort" })).not.toBeInTheDocument();
  // Back on the row it was opened from.
  await vi.waitFor(() => expect(document.activeElement).toBe(row("Sol").element()));

  const second = page
    .getByRole("group", { name: "Selected models" })
    .getByRole("menuitemcheckbox", { name: /Sol/ });
  (second.element() as HTMLElement).focus();
  await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
  expect(onChange).toHaveBeenLastCalledWith([low, codex("astra")]);
});

it("keeps an unavailable model in sight, so it can be swapped", async () => {
  const onChange = vi.fn();
  const neon = { instanceId: ProviderInstanceId.make("antigravity"), model: "neon" };
  await using screen = await render(<Harness initial={[neon]} onChange={onChange} />);
  await screen.getByRole("button", { name: "Models" }).click();
  const picked = page.getByRole("group", { name: "Selected models" });
  await expect.element(picked.getByText("Unavailable")).toBeVisible();
  await page.getByRole("textbox", { name: "Search models" }).fill("Astra");
  await row("Astra").click({ position: { x: 90, y: 12 } });
  expect(onChange).toHaveBeenLastCalledWith([codex("astra")]);
});

it("saves clicks made while an earlier one is still saving, and gives way to another writer", async () => {
  let release = Promise.withResolvers<void>();
  let queue = Promise.resolve(true);
  let otherWriter: ModelSelection | null = null;
  let failsNext = false;
  const onRejected = vi.fn();
  function Saves() {
    const [file, setFile] = useState(withSprintThreadModel("# Plan\n", codex("astra")));
    const disk = useRef(file);
    const list = useThreadModelSaves({
      stored: parseSprintThreadModels(file),
      rewrite: (change) =>
        (queue = queue.then(async () => {
          await release.promise;
          if (failsNext) return (failsNext = false);
          if (otherWriter) disk.current = withSprintThreadModel(disk.current, otherWriter);
          disk.current = change(disk.current);
          setFile(disk.current);
          return true;
        })),
      onRejected,
    });
    const next = ["sol", "luna", "terra"][list.models.length - 1]!;
    return (
      <button type="button" onClick={() => void list.save([...list.models, codex(next)].slice(-3))}>
        {list.models.map((model) => model.model).join(" ")}
        {list.saving ? " saving" : " saved"}
      </button>
    );
  }
  await using screen = await render(<Saves />);
  const button = screen.getByRole("button");
  await button.click();
  await expect.element(button).toHaveTextContent("astra sol saving");
  await button.click();
  await expect.element(button).toHaveTextContent("astra sol luna saving");
  release.resolve();
  await expect.element(button).toHaveTextContent("astra sol luna saved");
  expect(onRejected).not.toHaveBeenCalled();

  release = Promise.withResolvers<void>();
  otherWriter = codex("terra");
  await button.click();
  await expect.element(button).toHaveTextContent("sol luna terra saving");
  release.resolve();
  await expect.element(button).toHaveTextContent("terra saved");
  expect(button.element().textContent).toBe("terra saved");
  expect(onRejected).toHaveBeenCalledExactlyOnceWith("moved");

  // A failed write is not blamed on someone else by the click made on top of it.
  otherWriter = null;
  release = Promise.withResolvers<void>();
  failsNext = true;
  await button.click();
  await button.click();
  release.resolve();
  await expect.element(button).toHaveTextContent("terra saved");
  expect(onRejected).toHaveBeenLastCalledWith("failed");
});
