import { describe, expect, it, vi } from "vite-plus/test";

import indexHtml from "../index.html?raw";
import {
  CUSTOM_THEMES_STORAGE_KEY,
  getThemeColorsForMode,
  invalidateCustomThemes,
  isKnownThemePreference,
  resolveThemeAppearance,
  T3_CHAT_THEME,
  EMBER_THEME,
  GROVE_THEME,
  IRIS_THEME,
  OCEAN_THEME,
  THEME_APPEARANCE_MODE_STORAGE_KEY,
  THEME_FOLLOW_SYSTEM_STORAGE_KEY,
  toCanonicalThemeColor,
} from "./themePalette";

const THEME_STORAGE_KEY = "t3code:theme";

const bootScript = (() => {
  const match = indexHtml.match(/<script>([\s\S]*?)<\/script>/);
  if (!match?.[1]) throw new Error("Could not find the inline boot script in index.html");
  return match[1];
})();

type BootResult = {
  isDark: boolean;
  themeId: string | undefined;
  themeSelected: string | undefined;
  backgroundColor: string;
  bootVariables: Record<string, string>;
  metaContent: string | null;
  /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
  forkAttributes: ReadonlyMap<string, string>;
  /* fork:end fork-inlet-theme */
};

function runBootScript(options: {
  storage?: Record<string, string>;
  storageThrows?: boolean;
  prefersDark: boolean;
}): BootResult {
  const classes = new Set<string>();
  const bootVariables: Record<string, string> = {};
  /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
  const forkAttributes = new Map<string, string>();
  /* fork:end fork-inlet-theme */
  const meta = {
    content: null as string | null,
    setAttribute(_name: string, value: string) {
      this.content = value;
    },
  };
  const documentElement = {
    dataset: {} as Record<string, string | undefined>,
    /* fork:begin fork-cool-dark-theme — see .fork/customizations.yaml#fork-cool-dark-theme */
    setAttribute: (name: string, value: string) => void forkAttributes.set(name, value),
    removeAttribute: (name: string) => void forkAttributes.delete(name),
    /* fork:end fork-cool-dark-theme */
    classList: {
      add: (name: string) => void classes.add(name),
      remove: (name: string) => void classes.delete(name),
      toggle: (name: string, force?: boolean) => {
        const next = force ?? !classes.has(name);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
    },
    style: {
      backgroundColor: "",
      setProperty: (name: string, value: string) => {
        bootVariables[name] = value;
      },
    },
  };
  const fakeDocument = {
    documentElement,
    querySelectorAll: (selector: string) => (selector === 'meta[name="theme-color"]' ? [meta] : []),
  };
  const fakeWindow = {
    localStorage: {
      getItem: (key: string): string | null => {
        if (options.storageThrows) throw new Error("storage blocked");
        return options.storage?.[key] ?? null;
      },
      /* fork:begin fork-cool-dark-theme — see .fork/customizations.yaml#fork-cool-dark-theme */
      setItem: (key: string, value: string) => {
        if (options.storage) options.storage[key] = value;
      },
      /* fork:end fork-cool-dark-theme */
    },
    matchMedia: () => ({ matches: options.prefersDark }),
  };

  const fakeCss = {
    supports: (property: string, value: string) =>
      property === "color" && toCanonicalThemeColor(value) !== null,
  };

  new Function("window", "document", "CSS", bootScript)(fakeWindow, fakeDocument, fakeCss);

  return {
    isDark: classes.has("dark"),
    themeId: documentElement.dataset.themeId,
    themeSelected: documentElement.dataset.themeSelected,
    backgroundColor: documentElement.style.backgroundColor,
    bootVariables,
    metaContent: meta.content,
    /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
    forkAttributes,
    /* fork:end fork-inlet-theme */
  };
}

function runtimeResolvedAppearance(
  storage: Record<string, string>,
  prefersDark: boolean,
): "light" | "dark" {
  vi.stubGlobal("window", {
    localStorage: { getItem: (key: string) => storage[key] ?? null },
    matchMedia: () => ({ matches: prefersDark }),
  });
  invalidateCustomThemes();
  try {
    const raw = storage[THEME_STORAGE_KEY] ?? null;
    const theme = raw !== null && isKnownThemePreference(raw) ? raw : "system";
    const followRaw = storage[THEME_FOLLOW_SYSTEM_STORAGE_KEY] ?? null;
    const appearanceRaw = storage[THEME_APPEARANCE_MODE_STORAGE_KEY] ?? null;
    const appearanceMode =
      appearanceRaw === "light" || appearanceRaw === "dark" || appearanceRaw === "system"
        ? appearanceRaw
        : followRaw === "true"
          ? "system"
          : followRaw === "false"
            ? null
            : theme === "system"
              ? "system"
              : null;
    const followSystem = appearanceMode === "system";
    return resolveThemeAppearance(theme, prefersDark, followSystem, appearanceMode ?? undefined);
  } finally {
    vi.unstubAllGlobals();
    invalidateCustomThemes();
  }
}

const ROSEWOOD_DUAL = {
  id: "rosewood",
  label: "Rosewood",
  appearance: "light",
  colors: { canvas: "#f8fbff", text: "#10243d", accent: "#5b6cff" },
  variants: { dark: { canvas: "#101827", text: "#eef5ff", accent: "#7c93ff" } },
};
const CHARCOAL_DARK_ONLY = {
  id: "charcoal",
  label: "Charcoal",
  appearance: "dark",
  colors: { canvas: "#1c1210", text: "#ffe8d9", accent: "#ff7a45" },
};

describe("index.html boot script", () => {
  const parityCases: ReadonlyArray<{
    name: string;
    storage: Record<string, string>;
    prefersDark: boolean;
  }> = [
    { name: "no stored preference on a dark OS", storage: {}, prefersDark: true },
    {
      name: "T3 Chat follows a dark OS",
      storage: { [THEME_STORAGE_KEY]: "t3-chat", [THEME_FOLLOW_SYSTEM_STORAGE_KEY]: "true" },
      prefersDark: true,
    },
    {
      name: "an explicit global dark mode applies to T3 Chat",
      storage: {
        [THEME_STORAGE_KEY]: "t3-chat",
        [THEME_APPEARANCE_MODE_STORAGE_KEY]: "dark",
        [THEME_FOLLOW_SYSTEM_STORAGE_KEY]: "false",
      },
      prefersDark: false,
    },
    {
      name: "a dual-mode custom theme follows the OS",
      storage: {
        [THEME_STORAGE_KEY]: "rosewood",
        [THEME_FOLLOW_SYSTEM_STORAGE_KEY]: "true",
        [CUSTOM_THEMES_STORAGE_KEY]: JSON.stringify([ROSEWOOD_DUAL]),
      },
      prefersDark: true,
    },
    {
      name: "a dark-only custom theme stays dark on a light OS",
      storage: {
        [THEME_STORAGE_KEY]: "charcoal",
        [THEME_FOLLOW_SYSTEM_STORAGE_KEY]: "true",
        [CUSTOM_THEMES_STORAGE_KEY]: JSON.stringify([CHARCOAL_DARK_ONLY]),
      },
      prefersDark: false,
    },
    {
      name: "follow-system off keeps an explicit light preference on a dark OS",
      storage: { [THEME_STORAGE_KEY]: "light", [THEME_FOLLOW_SYSTEM_STORAGE_KEY]: "false" },
      prefersDark: true,
    },
    {
      name: "a bare dark preference stays dark on a light OS",
      storage: { [THEME_STORAGE_KEY]: "dark" },
      prefersDark: false,
    },
  ];

  it.each(parityCases)("matches the runtime appearance: $name", ({ storage, prefersDark }) => {
    const boot = runBootScript({ storage, prefersDark });
    expect(boot.isDark).toBe(runtimeResolvedAppearance(storage, prefersDark) === "dark");
  });

  it("keeps every built-in boot splash in sync with the real palettes", () => {
    for (const theme of [T3_CHAT_THEME, GROVE_THEME, OCEAN_THEME, EMBER_THEME, IRIS_THEME]) {
      expect(theme.appearance).toBe("light");
      for (const mode of ["light", "dark"] as const) {
        const colors = getThemeColorsForMode(theme, mode);
        expect(colors).not.toBeNull();
        const boot = runBootScript({
          storage: {
            [THEME_STORAGE_KEY]: theme.id,
            [THEME_APPEARANCE_MODE_STORAGE_KEY]: mode,
          },
          prefersDark: mode === "dark",
        });
        expect(boot.themeId).toBe(theme.id);
        expect(boot.isDark).toBe(mode === "dark");
        expect(boot.bootVariables["--boot-background"]).toBe(colors!.canvas);
        expect(boot.bootVariables["--boot-foreground"]).toBe(colors!.text);
        expect(boot.bootVariables["--boot-accent"]).toBe(colors!.accent);
        expect(boot.backgroundColor).toBe(colors!.chrome);
        expect(boot.metaContent).toBe(colors!.chrome);
      }
    }
  });

  /* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
  it("paints a stored legacy Inlet colour as its successor", () => {
    const cases = [
      { stored: "charcoal", theme: "dark", color: "cream", frame: "#f8f3d8" },
      // The old default, Charcoal, was usually never stored.
      { stored: undefined, theme: "dark", color: "cream", frame: "#f8f3d8" },
      { stored: "jungle", theme: "dark", color: "cream", frame: "#f8f3d8" },
      { stored: "green", theme: "light", color: "black", frame: "#141414" },
      { stored: "jungle-light", theme: "light", color: "black", frame: "#141414" },
      { stored: "__proto__", theme: "dark", color: "cream", frame: "#f8f3d8" },
      { stored: "constructor", theme: "dark", color: "cream", frame: "#f8f3d8" },
    ] as const;
    for (const { stored, theme, color, frame } of cases) {
      const boot = runBootScript({
        storage: {
          [THEME_STORAGE_KEY]: theme,
          "t3code:fork-theme": "inlet",
          ...(stored === undefined ? {} : { "t3code:fork-inlet-color": stored }),
        },
        prefersDark: theme === "dark",
      });
      const label = String(stored);
      expect(boot.isDark, label).toBe(theme === "dark");
      expect(boot.forkAttributes.get("data-fork-theme"), label).toBe("inlet");
      expect(boot.forkAttributes.get("data-fork-inlet-color"), label).toBe(color);
      expect(boot.backgroundColor, label).toBe(frame);
      expect(boot.metaContent, label).toBe(frame);
    }
  });
  /* fork:end fork-inlet-theme */

  /* fork:begin fork-basic-theme — see .fork/customizations.yaml#fork-basic-theme */
  it("paints Basic at the appearance's tone, whatever retired value is stored", () => {
    const stale = [
      {},
      { "t3code:fork-basic-tone-dark": "dark-neutral", "t3code:fork-basic-tone-light": "cream" },
      { "t3code:fork-basic-tone-dark": "light", "t3code:fork-basic-tone-light": "darker-neutral" },
      { "t3code:fork-theme": "neutral-darker" },
      { "t3code:fork-theme": "darkest-warm", "t3code:fork-basic-tone-dark": "darkest-warm" },
      { "t3code:fork-theme": "__proto__" },
    ];
    for (const [prefersDark, base] of [
      [true, "#232323"],
      [false, "#f7f7f7"],
    ] as const) {
      for (const stored of stale) {
        const boot = runBootScript({
          storage: { [THEME_STORAGE_KEY]: "system", ...stored },
          prefersDark,
        });
        const label = `${JSON.stringify(stored)} prefersDark=${prefersDark}`;
        expect(boot.isDark, label).toBe(prefersDark);
        expect(boot.forkAttributes.get("data-fork-theme"), label).toBe("basic");
        expect(boot.backgroundColor, label).toBe(base);
        expect(boot.metaContent, label).toBe(base);
      }
    }

    // Westworld, from when it lived in the upstream key, paints as dark Basic.
    const storage: Record<string, string> = { [THEME_STORAGE_KEY]: "cool-dark" };
    const westworld = runBootScript({ storage, prefersDark: false });
    expect(westworld.isDark).toBe(true);
    expect(westworld.forkAttributes.get("data-fork-theme")).toBe("basic");
    expect(westworld.backgroundColor).toBe("#232323");
    expect(storage).toEqual({ [THEME_STORAGE_KEY]: "dark", "t3code:fork-theme": "basic" });
  });
  /* fork:end fork-basic-theme */
});
