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

// fork-sprints: the simple card is its title line over one muted line, the provider at its end.
it("ends the title line in the provider's tile, named for its model and effort", async () => {
  await using screen = await render(card({}), { router: false });
  await expect.element(screen.getByRole("img", { name: "Opus 5.5 · High" })).toBeVisible();
  expect(screen.container.querySelector("[data-fork-bot-row-detail]")).toBeNull();
});

it("draws no tile while the provider's mark cannot draw", async () => {
  await using screen = await render(card({ model: { ...MODEL, driver: null } }), {
    router: false,
  });
  expect(screen.container.querySelector("[data-fork-bot-row-provider]")).toBeNull();
});

it("says what the card is doing, else its state, else its PR's checks, else Idle", async () => {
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
    await using screen = await render(card({}), { router: false });
    expect(lowerLine(screen.container)).toBe("Idle");
  }
});

it("shows a card's open question in place of its state, on up to two lines", async () => {
  const question =
    "Where should the Apple Pay button sit: above the card form with cards below a divider, beside the Pay button at equal weight, or in the cart drawer too?";
  await using screen = await render(
    card({ status: { label: "Needs input", tone: "input", mark: "dot" }, question }),
    { router: false },
  );
  const line = screen.container.querySelector<HTMLElement>("[data-fork-bot-row-question]");
  expect(line?.textContent).toBe(question);
  expect(getComputedStyle(line!).webkitLineClamp).toBe("2");
});

it("keeps the earlier card under Detailed cards: the model under the title, no tile", async () => {
  await using screen = await render(card({ layout: "detailed", statusLine: "Running vp" }), {
    router: false,
  });
  expect(screen.container.querySelector("[data-fork-bot-row-provider]")).toBeNull();
  await expect.element(screen.getByText("Opus 5.5")).toBeVisible();
  await expect.element(screen.getByText("Running vp")).toBeVisible();
});
