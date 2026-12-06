import { expect, it } from "vite-plus/test";

import { no3yThumbnailFrame } from "./no3yImageThumbnail";

it("caps a thumbnail at 80pt tall and keeps a full-page capture wide enough to tap", () => {
  expect(no3yThumbnailFrame({ width: 1600, height: 1000 }, 370)).toEqual({
    width: 128,
    height: 80,
  });
  expect(no3yThumbnailFrame({ width: 1280, height: 12_800 }, 370)).toEqual({
    width: 36,
    height: 80,
  });
});
