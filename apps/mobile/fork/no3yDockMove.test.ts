import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  registerPresentedRoutes,
  workspaceTabRoutesOf,
} from "../src/features/layout/workspace-overlay-routes";
import {
  no3yDockClearance,
  no3yDockFadeHeight,
  no3yDockPage,
  no3yDockRoutes,
  no3yDraftContentBottomInset,
} from "./no3yDockMove";

describe("iPhone dock", () => {
  afterEach(() => registerPresentedRoutes([]));

  it("keeps pushed pickers but stops at the first native presentation", () => {
    registerPresentedRoutes(["No3yUsage", "ThreadInspectorFullscreen"]);
    const pages = [{ name: "Home" }, { name: "Thread" }, { name: "NewTaskProject" }];
    expect(no3yDockRoutes(pages)).toEqual(pages);
    expect(no3yDockRoutes([...pages, { name: "ConnectionsNew" }])).toEqual(pages);
    expect(no3yDockRoutes([...pages, { name: "No3yUsage" }, { name: "ConnectionsNew" }])).toEqual(
      pages,
    );
    expect(
      no3yDockRoutes([...pages, { name: "ThreadInspectorFullscreen" }, { name: "ThreadFile" }]),
    ).toEqual(pages);
    // A dock tap leaves pushed pickers and keeps native sheets.
    expect(workspaceTabRoutesOf(pages).overlays).toEqual([]);
    for (const name of ["No3yUsage", "ConnectionsNew"]) {
      expect(workspaceTabRoutesOf([...pages, { name }]).overlays).toEqual([{ name }]);
    }
  });

  it("reserves space only once for Home, threads and Settings pages", () => {
    expect(no3yDockClearance(no3yDockPage("Home", 84), 34, 12)).toBe(96);
    expect(no3yDockClearance(no3yDockPage("Thread", 84), 8, 6)).toBe(90);
    for (const page of ["Settings", "SettingsEnvironments"]) {
      expect(no3yDockClearance(no3yDockPage(page, 84), 80, 0)).toBe(0);
      expect(no3yDockFadeHeight(page)).toBe(0);
    }
    expect(no3yDockClearance({ kind: "none" }, 34, 6)).toBe(34);
  });

  it.each([
    ["search", true, 336, 194, false, 360],
    ["search over a tall composer", true, 284, 380, false, 404],
    ["typing", true, 336, 194, true, 466],
    ["dismissed search", true, 0, 194, false, 218],
    ["dismissed editor", true, 0, 194, true, 218],
    ["no dock", false, 336, 120, false, 480],
  ] as const)(
    "reserves draft content space for %s",
    (_, overlay, keyboardHeight, overlayHeight, stickyEnabled, expected) => {
      expect(
        no3yDraftContentBottomInset({
          dock: overlay ? no3yDockPage("Home", 80) : { kind: "none" },
          keyboardHeight,
          overlayHeight,
          stickyEnabled,
          keyboardOffset: 88,
        }),
      ).toBe(expected);
    },
  );
});
