import { describe, expect, it } from "vite-plus/test";

import { no3yDockRoutes, registerNo3yPresentations } from "./no3yDockMove";

describe("iPhone dock", () => {
  it("keeps pushed pickers but stops at the first native presentation", () => {
    registerNo3yPresentations(["No3yUsage", "ThreadInspectorFullscreen"]);
    const pages = [{ name: "Home" }, { name: "Thread" }, { name: "NewTaskProject" }];
    expect(no3yDockRoutes(pages)).toEqual(pages);
    expect(no3yDockRoutes([...pages, { name: "ConnectionsNew" }])).toEqual(pages);
    expect(no3yDockRoutes([...pages, { name: "No3yUsage" }, { name: "ConnectionsNew" }])).toEqual(
      pages,
    );
    expect(
      no3yDockRoutes([...pages, { name: "ThreadInspectorFullscreen" }, { name: "ThreadFile" }]),
    ).toEqual(pages);
  });
});
