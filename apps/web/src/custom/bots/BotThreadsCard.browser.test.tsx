/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ComponentProps } from "react";
import { expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { pullRequestLookOf } from "../ComposerPullRequestChip";
import { BotThreadsCardView } from "./BotThreadsCard";

const MODEL = {
  environmentId: EnvironmentId.make("card-test"),
  instanceId: "claudeAgent",
  driver: ProviderDriverKind.make("claudeAgent"),
  label: "Opus 5.5",
  effort: "High",
};

function card(props: Partial<ComponentProps<typeof BotThreadsCardView>>) {
  return (
    <ul className="w-80">
      <BotThreadsCardView
        layout="simple"
        question={null}
        status={null}
        seed="simple-card-test"
        title="Redesign the cart drawer"
        time="3h"
        pullRequests={[]}
        model={MODEL}
        folder="no3ycode"
        statusLine={null}
        current={false}
        onOpen={() => {}}
        {...props}
      />
    </ul>
  );
}

const lowerLine = (root: HTMLElement) =>
  root.querySelector<HTMLElement>("[data-fork-bot-row-status]")?.textContent ?? null;

// fork-sprints: the simple card is its title line over one muted line, with no provider mark.
it("draws the title line without the provider's mark", async () => {
  await using screen = await render(card({}), { router: false });
  expect(screen.container.querySelector("[data-fork-bot-row-detail]")).toBeNull();
  expect(screen.getByRole("img", { name: "Opus 5.5 · High" }).query()).toBeNull();
});

it("shows the model followed by activity, state, open PR checks or folder", async () => {
  const open = {
    number: 438,
    ...pullRequestLookOf({ state: "open", isDraft: false, checksState: "passing" }),
  };
  {
    await using screen = await render(card({ statusLine: "Reading the cart drawer" }), {
      router: false,
    });
    expect(lowerLine(screen.container)).toBe("Opus 5.5·Reading the cart drawer");
  }
  {
    await using screen = await render(
      card({ status: { label: "Failed", tone: "failed", mark: "dot" } }),
      { router: false },
    );
    expect(lowerLine(screen.container)).toBe("Opus 5.5·Failed");
  }
  {
    await using screen = await render(card({ pullRequests: [open] }), { router: false });
    expect(lowerLine(screen.container)).toBe("Open pull request438Opus 5.5·Checks passed");
  }
  {
    // Merged and Done repeat the PR's mark and the dot, so the model and folder follow it.
    const merged = {
      number: 659,
      ...pullRequestLookOf({ state: "merged", isDraft: false, checksState: "passing" }),
    };
    await using screen = await render(
      card({ status: { label: "Done", tone: "done", mark: "dot" }, pullRequests: [merged] }),
      { router: false },
    );
    expect(lowerLine(screen.container)).toBe("Merged pull request659Opus 5.5·no3ycode");
  }
  {
    // An idle card with no PR names its folder and model.
    await using screen = await render(card({}), { router: false });
    expect(lowerLine(screen.container)).toBe("Opus 5.5·no3ycode");
  }
  {
    // With no folder or model either, there is no empty second row.
    await using screen = await render(card({ machine: null, folder: null, model: null }), {
      router: false,
    });
    expect(lowerLine(screen.container)).toBeNull();
    expect(screen.container.querySelector(".row-start-2")).toBeNull();
  }
});

it("keeps the machine, PR, model and truncated question together on the second line", async () => {
  const question =
    "Where should the Apple Pay button sit: above the card form with cards below a divider, beside the Pay button at equal weight, or in the cart drawer too?";
  const open = {
    number: 438,
    ...pullRequestLookOf({ state: "open", isDraft: false, checksState: null }),
  };
  await using screen = await render(
    card({
      status: { label: "Needs input", tone: "input", mark: "dot" },
      machine: { label: "Laptop", kind: "laptop" },
      question,
      pullRequests: [open],
    }),
    { router: false },
  );
  const line = screen.container.querySelector<HTMLElement>("[data-fork-bot-row-question]");
  expect(line?.textContent).toBe(question);
  expect(lowerLine(screen.container)).toBe(`LaptopOpen pull request438Opus 5.5·${question}`);
  expect(getComputedStyle(line!).textOverflow).toBe("ellipsis");
  expect(line!.scrollWidth).toBeGreaterThan(line!.clientWidth);
  expect(line!.parentElement!.clientHeight).toBe(line!.clientHeight);
});

it("puts the PR before the machine on a compact card's one line", async () => {
  const open = {
    number: 438,
    ...pullRequestLookOf({ state: "open", isDraft: false, checksState: null }),
  };
  await using screen = await render(
    card({
      layout: "compact",
      machine: { label: "Laptop", kind: "laptop" },
      pullRequests: [open],
    }),
    { router: false },
  );
  expect(screen.getByTestId("bot-threads-row").element().textContent).toBe(
    "IdleRedesign the cart drawerOpen pull request438Laptop3h",
  );
});

it("keeps the earlier card under Detailed cards: the model under the title, no tile", async () => {
  await using screen = await render(card({ layout: "detailed", statusLine: "Running vp" }), {
    router: false,
  });
  expect(screen.container.querySelector("[data-fork-bot-row-provider]")).toBeNull();
  await expect.element(screen.getByText("Opus 5.5")).toBeVisible();
  await expect.element(screen.getByText("Running vp")).toBeVisible();
});
