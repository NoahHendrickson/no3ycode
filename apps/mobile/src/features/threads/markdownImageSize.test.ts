import { expect, it } from "vite-plus/test";

import {
  /* fork:begin fork-viewed-image-thumbnails — see .fork/customizations.yaml#fork-viewed-image-thumbnails */
  resolveMarkdownImageDisplaySize,
  /* fork:end fork-viewed-image-thumbnails */
  resolveSvgImageSize,
} from "./markdownImageSize";

it("derives the missing SVG dimension from the viewBox aspect ratio", () => {
  expect(resolveSvgImageSize({ width: "48", viewBox: "0 0 24 24" })).toEqual({
    width: 48,
    height: 48,
  });
  expect(resolveSvgImageSize({ height: "100", viewBox: "0 0 200 50" })).toEqual({
    width: 400,
    height: 100,
  });
});

/* fork:begin fork-viewed-image-thumbnails — see .fork/customizations.yaml#fork-viewed-image-thumbnails */
it("caps a thumbnail at 80pt tall and keeps a full-page capture wide enough to tap", () => {
  const size = (sourceWidth: number, sourceHeight: number) =>
    resolveMarkdownImageDisplaySize({
      sourceWidth,
      sourceHeight,
      availableWidth: 370,
      thumbnail: true,
    });
  expect(size(1600, 1000)).toEqual({ width: 128, height: 80 });
  expect(size(1280, 12_800)).toEqual({ width: 36, height: 80 });
});
/* fork:end fork-viewed-image-thumbnails */
