import { describe, expect, it } from "vite-plus/test";

import { resolveThreadRowActions, threadRowVariantAction } from "./threadRowActions";

const ALL = {
  canOperate: true,
  settlementSupported: true,
  snoozeSupported: true,
  pinningSupported: true,
  isPinned: false,
  canSnoozeNow: true,
} as const;

const NONE = {
  unpin: false,
  pin: false,
  snooze: false,
  settle: false,
  unsettle: false,
  wake: false,
};

// fork-sprints: the sidebar row and a sprint card both read these rules.
describe("resolveThreadRowActions", () => {
  it.each([
    ["a card", "active", ALL, { ...NONE, pin: true, snooze: true, settle: true }],
    [
      "a pinned card",
      "pinned",
      { ...ALL, isPinned: true },
      { ...NONE, unpin: true, snooze: true, settle: true },
    ],
    [
      "a card in a queued turn's grace",
      "active",
      { ...ALL, canSnoozeNow: false },
      { ...NONE, pin: true, settle: true },
    ],
    ["a read-only card", "active", { ...ALL, canOperate: false }, NONE],
    ["a read-only pinned card", "pinned", { ...ALL, canOperate: false, isPinned: true }, NONE],
    ["a settled row", "settled", ALL, { ...NONE, unsettle: true }],
    ["a settled row without settlement", "settled", { ...ALL, settlementSupported: false }, NONE],
    ["a snoozed row", "snoozed", ALL, { ...NONE, wake: true }],
    ["a snoozed row without snooze", "snoozed", { ...ALL, snoozeSupported: false }, NONE],
  ] as const)("%s", (_name, section, input, expected) => {
    expect(
      resolveThreadRowActions({ ...input, variantAction: threadRowVariantAction(section) }),
    ).toEqual(expected);
  });
});
