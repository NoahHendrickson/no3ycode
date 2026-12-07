import { describe, expect, it, vi } from "vite-plus/test";

import { cacheLast, createShallowStable } from "./no3yPerfCache";

describe("no3yPerfCache", () => {
  it("cacheLast reuses the previous result while positional arguments match", () => {
    const compute = vi.fn((items: ReadonlyArray<string>, flag: boolean) => ({ items, flag }));
    const cached = cacheLast(compute);
    const list = ["a", "b"];
    const first = cached(list, false);
    expect(cached(list, false)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);

    const second = cached(list, true);
    expect(second).not.toBe(first);
    expect(cached(list, true)).toBe(second);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("createShallowStable preserves object identity across shallowly equal inputs", () => {
    const stabilize = createShallowStable<Record<string, unknown>>();
    const nested = { id: 1 };
    const first = stabilize({ a: 1, nested, label: "x" });
    expect(stabilize({ a: 1, nested, label: "x" })).toBe(first);

    const changed = stabilize({ a: 1, nested, label: "y" });
    expect(changed).not.toBe(first);
    expect(changed.label).toBe("y");

    const addedKey = stabilize({ a: 1, nested, label: "y", extra: true });
    expect(addedKey).not.toBe(changed);
    expect(addedKey.extra).toBe(true);
  });
});
