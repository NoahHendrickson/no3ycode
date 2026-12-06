/** The viewed-images strip's thumbnail frame. See `.fork/customizations.yaml#fork-viewed-image-thumbnails`. */
import { resolveMarkdownImageDisplaySize } from "../src/features/threads/markdownImageSize";

const THUMBNAIL_HEIGHT = 80;
/** A phone screenshot is 37pt wide at that height; a full-page capture would be a sliver. */
const THUMBNAIL_MIN_WIDTH = 36;

/** The image's normal size, scaled down to a thumbnail. Without one, a 16:9 placeholder. */
export function no3yThumbnailFrame(
  source: { readonly width: number; readonly height: number } | null,
  availableWidth: number,
) {
  const size =
    source &&
    resolveMarkdownImageDisplaySize({
      sourceWidth: source.width,
      sourceHeight: source.height,
      availableWidth,
    });
  if (!size) return { height: THUMBNAIL_HEIGHT, aspectRatio: 16 / 9 };
  const scale = Math.min(1, THUMBNAIL_HEIGHT / size.height);
  return {
    width: Math.max(THUMBNAIL_MIN_WIDTH, size.width * scale),
    height: size.height * scale,
  };
}
