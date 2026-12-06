/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";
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

it("says what the card is doing, else its state, else its open PR's checks, else its folder and model", async () => {
  const open = {
    number: 438,
    ...pullRequestLookOf({ state: "open", isDraft: false, checksState: "passing" }),
  };
  {
    await using screen = await render(card({ statusLine: "Reading the cart drawer" }), {
      router: false,
    });
    expect(lowerLine(screen.container)).toBe("Reading the cart drawer");
  }
  {
    await using screen = await render(
      card({ status: { label: "Failed", tone: "failed", mark: "dot" } }),
      { router: false },
    );
    expect(lowerLine(screen.container)).toBe("Failed");
  }
  {
    await using screen = await render(card({ pullRequests: [open] }), { router: false });
    expect(lowerLine(screen.container)).toBe("Open pull request438Checks passed");
  }
  {
    // Merged and Done repeat the PR's mark and the dot, so the folder and model follow it.
    const merged = {
      number: 659,
      ...pullRequestLookOf({ state: "merged", isDraft: false, checksState: "passing" }),
    };
    await using screen = await render(
      card({ status: { label: "Done", tone: "done", mark: "dot" }, pullRequests: [merged] }),
      { router: false },
    );
    expect(lowerLine(screen.container)).toBe("Merged pull request659no3ycodeOpus 5.5");
  }
  {
    // An idle card with no PR names its folder and model.
    await using screen = await render(card({}), { router: false });
    expect(lowerLine(screen.container)).toBe("no3ycodeOpus 5.5");
  }
  {
    // With no folder or model either, there is no empty second row.
    await using screen = await render(card({ folder: null, model: null }), { router: false });
    expect(lowerLine(screen.container)).toBeNull();
    expect(screen.container.querySelector(".row-start-2")).toBeNull();
  }
});

it("shows a card's open question in place of its state, its PR's mark on the line below", async () => {
  const question =
    "Where should the Apple Pay button sit: above the card form with cards below a divider, beside the Pay button at equal weight, or in the cart drawer too?";
  const open = {
    number: 438,
    ...pullRequestLookOf({ state: "open", isDraft: false, checksState: null }),
  };
  await using screen = await render(
    card({
      status: { label: "Needs input", tone: "input", mark: "dot" },
      question,
      pullRequests: [open],
    }),
    { router: false },
  );
  const line = screen.container.querySelector<HTMLElement>("[data-fork-bot-row-question]");
  expect(line?.textContent).toBe(question);
  expect(getComputedStyle(line!).webkitLineClamp).toBe("2");
  const mark = line!.nextElementSibling!;
  expect(mark.textContent).toBe("Open pull request438");
  expect(mark.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    line!.getBoundingClientRect().bottom,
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
