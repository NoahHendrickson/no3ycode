import { forkProviderMark } from "@t3tools/client-runtime/state/provider-instance-display";

// Native markdown and editor attachments take a single untinted raster image.
const images = {
  mascot: {
    source: require("./assets/provider-mascot.png"),
    tintsIcon: false,
    accent: "#D97757",
  },
  cloud: {
    source: require("./assets/provider-cloud.png"),
    tintsIcon: false,
    accent: "#8680ff",
  },
};

export function no3yProviderImage(driver: string | null | undefined) {
  const mark = forkProviderMark(driver);
  return mark === null ? null : images[mark];
}
