import * as Schema from "effect/Schema";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "~/hooks/useLocalStorage";

import { seedListSectionCompactCards } from "./sidebarV2CompactCards";

const THREADS = "t3code:fork:sidebar-v2-compact-cards:v1";
const SECTIONS = "t3code:fork:sidebar-v2-list-section-compact-cards:v1";

describe("list section compact cards", () => {
  beforeEach(() => {
    removeLocalStorageItem(THREADS);
    removeLocalStorageItem(SECTIONS);
  });

  it("starts from the switch the thread list and sections used to share", () => {
    setLocalStorageItem(THREADS, true, Schema.Boolean);
    seedListSectionCompactCards();
    expect(getLocalStorageItem(SECTIONS, Schema.Boolean)).toBe(true);
  });

  it("keeps a later thread-only change out of the sections", () => {
    seedListSectionCompactCards();
    setLocalStorageItem(THREADS, true, Schema.Boolean);
    seedListSectionCompactCards();
    expect(getLocalStorageItem(SECTIONS, Schema.Boolean)).toBe(false);
  });
});
