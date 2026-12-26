// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/README.md` §4b and
 * `.fork/customizations.yaml#fork-usage-limits-surface` /
 * `#fork-composer-usage-limits` / `#fork-thread-details-meters`.
 *
 * A sync that drops the composer fence leaves no limits bar with CI green,
 * and one that rewords or reformats upstream's notices brings Grok's
 * "No limits reported." warning back.
 */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProvider } from "@t3tools/contracts/server";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import { mSource } from "gt-react";
import { describe, expect, it } from "vite-plus/test";

import { composerRingWindow } from "../custom/ComposerUsageLimitsReadout";
import { actionableLimitNotices } from "../custom/usageLimitNotices";

function readSibling(relativePath: string): string {
  return NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

function provider(overrides: Partial<ServerProvider>): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make("codex"),
    driver: ProviderDriverKind.make("codex"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-09-03T11:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
    ...overrides,
  };
}

describe("fork guard: fork-composer-usage-limits", () => {
  it("renders the circular limits meter at the far right, opening the limits menu", () => {
    const composer = readSibling("../components/chat/ChatComposer.tsx");
    expect(composer).toContain("composerUsageReadout(");
    expect(composer).toContain("usageControls={usageReadout}");
    expect(composer).not.toContain("topVessel=");
    const readout = readSibling("../custom/ComposerUsageLimitsReadout.tsx");
    expect(readout).toContain("<UsageCircleMeter");
    expect(readout).toContain("<PopoverTrigger");
    expect(readout).toContain(
      "<UsageLimitsPooled presentations={presentations} now={props.now} compact />",
    );
  });
});

describe("fork guard: composer ring window", () => {
  const win = (id: string, kind: ServerProviderUsageWindow["kind"]): ServerProviderUsageWindow => ({
    id,
    kind,
    label: kind,
    usedPercent: 10,
  });
  const ringOf = (driver: string, windows: ServerProviderUsageWindow[]) =>
    composerRingWindow(
      provider({
        driver: ProviderDriverKind.make(driver),
        usageLimits: { checkedAt: "2026-12-11T00:00:00.000Z", windows },
      }),
    );

  it("prefers the session window, then Claude's seven_day", () => {
    const session = win("primary", "session");
    expect(ringOf("codex", [win("secondary", "weekly"), session])).toBe(session);
    const claudeWeekly = win("seven_day", "weekly");
    expect(ringOf("claudeAgent", [win("seven_day_opus", "weekly"), claudeWeekly])).toBe(
      claudeWeekly,
    );
  });

  it("draws a Codex plan's only slot, as Pro Lite reports its weekly", () => {
    const proLite = { ...win("primary", "weekly"), windowDurationMins: 10080 };
    expect(ringOf("codex", [proLite])).toBe(proLite);
    expect(ringOf("codex", [proLite, win("individual", "monthly")])).toBe(proLite);
  });

  it("stays off for other weekly-only shapes", () => {
    expect(
      ringOf("codex", [win("primary", "monthly"), win("secondary", "weekly")]),
    ).toBeUndefined();
    expect(ringOf("antigravity", [win("primary", "weekly")])).toBeUndefined();
    expect(ringOf("antigravity", [win("seven_day", "weekly")])).toBeUndefined();
    expect(composerRingWindow(undefined)).toBeUndefined();
  });
});

describe("fork guard: fork-usage-limits-surface", () => {
  it("drops the warning for a provider with no windows and keeps failures", () => {
    const checkedAt = "2026-09-03T11:00:00.000Z";
    const presentations = new Map([
      [
        EnvironmentId.make("env-a"),
        {
          entry: { target: { label: "Laptop" } },
          serverConfig: {
            providers: [
              provider({ displayName: "Grok", usageLimits: { checkedAt, windows: [] } }),
              provider({
                instanceId: ProviderInstanceId.make("claude"),
                driver: ProviderDriverKind.make("claudeAgent"),
                displayName: "Claude Max",
                usageLimits: { checkedAt, windows: [], unavailable: { reason: "probeFailed" } },
              }),
            ],
          },
        },
      ],
    ]);
    expect(actionableLimitNotices(presentations, mSource)).toEqual([
      "Claude Max: Could not read limits.",
    ]);
  });
});

describe("fork guard: fork-thread-details-meters", () => {
  it("draws every thread details bar with the one meter, on shared columns", () => {
    const usage = readSibling("../components/chat/ThreadDetailsUsage.tsx");
    const machine = readSibling("../components/chat/ThreadDetailsMachineLoad.tsx");
    expect(usage.match(/<ThreadDetailsMeter /g)).toHaveLength(2);
    // Context stays neutral; upstream's thresholds would color it.
    expect(usage).not.toContain("used >= 80");
    for (const source of [usage, machine]) {
      expect(source).toContain("<div className={THREAD_DETAILS_METER_GRID_CLASS}>");
      // Upstream's tile fill, tile tick and hairline, which a sync could bring back beside it.
      expect(source).not.toMatch(/border-y-5|h-\[3px\]|style=\{\{ width:/);
    }
  });
});
