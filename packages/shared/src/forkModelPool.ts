/** Project child selection, shared by the Threads preview and the launching server (fork-model-pool). */
import {
  isProviderAvailable,
  type ServerProviderModel,
  type ServerProvider,
} from "@t3tools/contracts/server";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";

// Subtracting fractional usage from 100 can put an exact boundary a few ulps over.
const ROUNDING_TOLERANCE = 1e-10;
const RESERVE = 20;
const PREFERENCE_GAP = 20;
const MAX_AGE_MS = 5 * 60_000;

function poolProviderReady(provider: ServerProvider) {
  return (
    provider.enabled &&
    provider.installed &&
    isProviderAvailable(provider) &&
    provider.status !== "error" &&
    provider.status !== "disabled" &&
    provider.auth.status !== "unauthenticated"
  );
}

function applicableWindows(provider: ServerProvider, model: string) {
  const windows = (provider.usageLimits?.windows ?? []).filter(
    (window) =>
      (!window.modelIds || window.modelIds.includes(model)) &&
      (!window.providerIds || window.providerIds.includes(model.split("/")[0] ?? "")),
  );
  switch (provider.driver) {
    case "codex": {
      const plan = windows.filter((w) => w.id === "primary" || w.id === "secondary");
      return plan.length ? plan : windows;
    }
    case "claudeAgent":
      return windows.filter(
        (w) =>
          w.id === "five_hour" ||
          w.id === "seven_day" ||
          (w.id.startsWith("seven_day_") &&
            model
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "_")
              .includes(w.id.slice("seven_day_".length))),
      );
    case "cursor": {
      const api = windows.find((w) => w.id === "apiPercentUsed");
      const auto = windows.find((w) => w.id === "autoPercentUsed");
      // Cursor's own models can use the API allowance after auto is spent.
      if (
        /^(auto|default|grok|composer)/.test(model) &&
        auto &&
        (!api || auto.usedPercent < api.usedPercent)
      )
        return [auto];
      return api ? [api] : windows.filter((w) => w.id === "totalPercentUsed");
    }
    case "opencode":
      return windows.filter((w) => !w.id.startsWith("go_") || model.startsWith("opencode-go/"));
    case "antigravity": {
      const slug = provider.models.find((entry) => entry.aliases?.includes(model))?.slug ?? model;
      const family = slug.match(/^(gemini|claude|gpt)-/)?.[1];
      return windows.filter(
        (w) =>
          !/^(gemini|3p)-/.test(w.id) ||
          (family !== undefined && (family === "gemini") === w.id.startsWith("gemini-")),
      );
    }
    default:
      return windows;
  }
}

export function poolUsage(provider: ServerProvider | undefined, model: string, now: number) {
  if (!provider || !poolProviderReady(provider)) return { status: "unavailable" } as const;
  const limits = provider.usageLimits;
  if (limits?.needsUsageAccess || limits?.unavailable?.reason === "unsupported")
    return { status: "unknown" } as const;
  const windows = applicableWindows(provider, model);
  if (
    !limits ||
    limits.unavailable ||
    !windows.length ||
    !(Math.abs(now - Date.parse(limits.checkedAt)) <= MAX_AGE_MS) ||
    windows.some((w) => w.resetsAt && !(Date.parse(w.resetsAt) > now))
  )
    return { status: "refresh" } as const;
  const binding = windows.reduce((a, b) => (a.usedPercent >= b.usedPercent ? a : b));
  const left = 100 - binding.usedPercent;
  return {
    status: "known",
    windows,
    binding,
    left,
    meetsReserve: left + ROUNDING_TOLERANCE >= RESERVE,
  } as const;
}

export function poolWindowLabel(window: ServerProviderUsageWindow) {
  const left = Math.floor((100 - window.usedPercent + ROUNDING_TOLERANCE) * 100) / 100;
  const name = window.windowDurationMins === 300 ? "5h" : window.label;
  return `${left}% ${name}`;
}

export function choosePoolModel(
  pool: readonly ModelSelection[],
  providers: readonly ServerProvider[],
  now: number,
) {
  const entries = pool.map((selection) => {
    const provider = providers.find((p) => p.instanceId === selection.instanceId);
    return { selection, usage: poolUsage(provider, selection.model, now) };
  });
  const best = Math.max(...entries.map(({ usage }) => (usage.status === "known" ? usage.left : 0)));
  const next = entries.find(
    ({ usage }) =>
      usage.status === "known" &&
      usage.meetsReserve &&
      best - usage.left <= PREFERENCE_GAP + ROUNDING_TOLERANCE,
  );
  return { entries, next };
}

/** Levels a prompt prefix turns on (Claude's Ultrathink) need a prompt, and a new sprint has none
    to carry them, so the dialog's effort menu leaves them out. */
export function withoutPromptInjectedLevels(
  models: ReadonlyArray<ServerProviderModel>,
): ReadonlyArray<ServerProviderModel> {
  return models.map((model) => {
    const descriptors = model.capabilities?.optionDescriptors;
    if (
      model.capabilities == null ||
      descriptors === undefined ||
      !descriptors.some(
        (descriptor) => descriptor.type === "select" && descriptor.promptInjectedValues,
      )
    )
      return model;
    return {
      ...model,
      capabilities: {
        ...model.capabilities,
        optionDescriptors: descriptors.map((descriptor) => {
          if (descriptor.type !== "select" || descriptor.promptInjectedValues === undefined)
            return descriptor;
          const { promptInjectedValues, ...rest } = descriptor;
          const injected = new Set(promptInjectedValues);
          return { ...rest, options: rest.options.filter((option) => !injected.has(option.id)) };
        }),
      },
    };
  });
}
