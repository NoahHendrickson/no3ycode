import { describe, expect, it } from "vite-plus/test";

import {
  resolveSectionDropTarget,
  threadsVisibleInProjectSection,
} from "./sidebarV2ProjectGrouping";

const thread = (id: string, environmentId: string, projectId: string) => ({
  id,
  environmentId,
  projectId,
});

describe("threadsVisibleInProjectSection", () => {
  const threads = [thread("a", "local", "p1"), thread("b", "local", "p1")];

  it("returns every thread when the group is open", () => {
    expect(
      threadsVisibleInProjectSection({
        threads,
        collapsed: false,
        keepThread: () => false,
      }),
    ).toBe(threads);
  });

  it("hides every thread when collapsed with nothing to keep", () => {
    expect(
      threadsVisibleInProjectSection({
        threads,
        collapsed: true,
        keepThread: () => false,
      }),
    ).toEqual([]);
  });

  it("keeps only the matching thread when collapsed", () => {
    expect(
      threadsVisibleInProjectSection({
        threads,
        collapsed: true,
        keepThread: (entry) => entry.id === "b",
      }).map((entry) => entry.id),
    ).toEqual(["b"]);
  });
});

describe("resolveSectionDropTarget", () => {
  const headers = [
    { id: "b", top: 300 },
    { id: "a", top: 100 },
    { id: "c", top: 500 },
  ];

  it("targets the section whose extent contains the pointer, not the nearest header", () => {
    // Deep in section a's cards, closer to b's header than to a's: still a.
    expect(resolveSectionDropTarget({ headers, y: 280 })).toBe("a");
    expect(resolveSectionDropTarget({ headers, y: 300 })).toBe("b");
    expect(resolveSectionDropTarget({ headers, y: 499 })).toBe("b");
  });

  it("extends the last section to the end of the list and the first up to its header", () => {
    expect(resolveSectionDropTarget({ headers, y: 2000 })).toBe("c");
    expect(resolveSectionDropTarget({ headers, y: 10 })).toBe("a");
  });

  it("has no target without headers", () => {
    expect(resolveSectionDropTarget({ headers: [], y: 100 })).toBeNull();
  });
});
