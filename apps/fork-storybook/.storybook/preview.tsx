import "./appearance.ts";
// The app's stylesheets, in main.tsx's order (__fork_guards__/forkStorybook.test.ts keeps them in step).
import "@fontsource-variable/inter";
import "~/index.css";
import "~/theme.custom.css";
import "~/theme.custom.split-threads.css";
import "~/theme.custom.palettes.css";
import "~/theme.custom.glass-surfaces.css";
import "~/theme.custom.glass-stage.css";
import "~/theme.custom.focus-rings.css";
import "~/theme.custom.interface-size.css";

import type { Decorator, Preview } from "@storybook/react-vite";

import { FORK_GLASS_3D_ATTRIBUTE, initializeForkGlass3d } from "~/custom/forkGlass3d";
import { applyForkMarker } from "~/custom/forkMarker";
import {
  BASIC_THEME,
  COOL_DARKER_THEME,
  initializeForkTheme,
  INLET_THEME,
  setForkAppearance,
  setForkInletColor,
} from "~/custom/forkTheme";
import { installInletMenuMorph } from "~/custom/inletMenuMorph";
import { setAppearanceMode, setTheme } from "~/hooks/useTheme";
import { I18nProvider } from "~/i18n/I18nProvider";
import { initializeI18n } from "~/i18n/initializeI18n";

import { forceStateStyles } from "../stories/forcedStates.ts";
import { DEFAULT_STORY_THEME, STORY_THEME_ITEMS, storyTheme } from "../stories/storyTheme.ts";
import { StoryRouter } from "../stories/StoryRouter.tsx";
import { DocsPage } from "./DocsPage.tsx";
import { Surface, type SurfaceName } from "../stories/Surface.tsx";

// main.tsx's theme startup, unchanged.
applyForkMarker(document.documentElement);
initializeForkTheme();
initializeForkGlass3d();
installInletMenuMorph();
// AppRoot.tsx's i18n, English only: useGT, useMessages and m() read GT's config.
initializeI18n(() => {});

const withSurface: Decorator = (Story, context) => {
  const surface = (
    <I18nProvider>
      <Surface
        name={(context.parameters["surface"] as SurfaceName | undefined) ?? "stage"}
        inline={context.viewMode === "docs"}
        dockedSidebar={storyTheme(context.globals).palette === "glass"}
      >
        <Story />
      </Surface>
    </I18nProvider>
  );
  // `parameters.router`: a path (or true for "/") mounts the story under a memory router.
  const router: unknown = context.parameters["router"];
  if (router === undefined || router === false) return surface;
  return <StoryRouter path={typeof router === "string" ? router : "/"}>{surface}</StoryRouter>;
};

const preview: Preview = {
  decorators: [withSurface],
  globalTypes: {
    theme: {
      description: "Theme: Basic light or dark, Glass, or an Inlet colour",
      toolbar: { title: "Theme", icon: "paintbrush", dynamicTitle: true, items: STORY_THEME_ITEMS },
    },
  },
  initialGlobals: { theme: DEFAULT_STORY_THEME },
  // The theme moves the way Settings › Appearance moves it, so the root carries exactly the
  // attributes and classes the app would. State grids force hover and focus
  // through selectors extended in place, once per sheet rather than from a render.
  beforeEach: ({ globals }) => {
    const theme = storyTheme(globals);
    if (theme.palette === "glass" && theme.glass3d === "off") {
      document.documentElement.setAttribute(FORK_GLASS_3D_ATTRIBUTE, "off");
    } else {
      document.documentElement.removeAttribute(FORK_GLASS_3D_ATTRIBUTE);
    }
    if (theme.palette === "basic") {
      setForkAppearance(BASIC_THEME, setTheme);
      setAppearanceMode(theme.appearance);
    } else if (theme.palette === "glass") setForkAppearance(COOL_DARKER_THEME, setTheme);
    else {
      // Colour first, while the palette isn't Inlet yet, so turning Inlet on settles on the new
      // colour instead of painting the old one for a frame.
      setForkInletColor(theme.color, setTheme);
      setForkAppearance(INLET_THEME, setTheme);
    }
    forceStateStyles();
  },
  parameters: {
    layout: "fullscreen",
    controls: { expanded: true },
    options: {
      storySort: {
        order: ["Introduction", "Foundations", "Components", "Fork", "Blocks"],
      },
    },
    docs: { page: DocsPage, story: { inline: true }, source: { type: "code" } },
  },
};

export default preview;
