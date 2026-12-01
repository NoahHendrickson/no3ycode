// @effect-diagnostics nodeBuiltinImport:off
/** Unrolls fork CSS rightmost :is()/:where(:focus-visible) and splits palette sheets on demand. */
import * as NodePath from "node:path";
import type { Plugin } from "vite-plus";

import {
  partitionPaletteCss,
  unrollForkCssSelectors,
  type ForkPaletteBucket,
} from "./forkCssOptimize.ts";

const VIRTUAL_ID = "virtual:fork-palette-sheets";
const RESOLVED_VIRTUAL_ID = "\0" + VIRTUAL_ID;

const SPLIT_STATIC_FILES = new Set([
  "theme.custom.basic.css",
  "theme.custom.glass.css",
  "theme.custom.glass-surfaces.css",
  "theme.custom.glass-stage.css",
  "theme.custom.inlet.css",
  "theme.custom.inlet-composer.css",
  "theme.custom.inlet-menus.css",
  "theme.custom.inlet-peek.css",
  "theme.custom.inlet-black.css",
  "theme.custom.focus-rings.css",
  "theme.custom.interface-size.css",
]);

function splitIdAndQuery(id: string): { readonly filePath: string; readonly query: string } {
  const qIndex = id.indexOf("?");
  if (qIndex === -1) return { filePath: id, query: "" };
  return { filePath: id.slice(0, qIndex), query: id.slice(qIndex + 1) };
}

export function forkCssOptimize(options: { readonly srcDir: string }): Plugin {
  const splitEnabled = process.env.VITEST === undefined;
  const srcRoot = NodePath.resolve(options.srcDir);

  return {
    name: "fork:css-optimize",
    enforce: "pre",

    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return null;
    },

    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return null;
      if (!splitEnabled) {
        return `export const enabled = false;
export const palettes = { basic: [], "cool-darker": [], inlet: [] };
export const post = [];
`;
      }
      const ref = (file: string, extraQuery: string) =>
        JSON.stringify(`${NodePath.join(srcRoot, file)}?inline&${extraQuery}`);
      return `import basicBase from ${ref("theme.custom.basic.css", "fork-palette-raw")};
import palettesBasic from ${ref("theme.custom.palettes.css", "fork-palette-part=basic")};
import glassBase from ${ref("theme.custom.glass.css", "fork-palette-raw")};
import palettesGlass from ${ref("theme.custom.palettes.css", "fork-palette-part=cool-darker")};
import glassSurfaces from ${ref("theme.custom.glass-surfaces.css", "fork-palette-raw")};
import glassStage from ${ref("theme.custom.glass-stage.css", "fork-palette-raw")};
import inletBase from ${ref("theme.custom.inlet.css", "fork-palette-raw")};
import inletComposer from ${ref("theme.custom.inlet-composer.css", "fork-palette-raw")};
import inletMenus from ${ref("theme.custom.inlet-menus.css", "fork-palette-raw")};
import inletPeek from ${ref("theme.custom.inlet-peek.css", "fork-palette-raw")};
import inletBlack from ${ref("theme.custom.inlet-black.css", "fork-palette-raw")};
import palettesInlet from ${ref("theme.custom.palettes.css", "fork-palette-part=inlet")};
import focusRings from ${ref("theme.custom.focus-rings.css", "fork-palette-raw")};
import interfaceSize from ${ref("theme.custom.interface-size.css", "fork-palette-raw")};

export const enabled = true;
export const palettes = {
  basic: [basicBase, palettesBasic],
  "cool-darker": [glassBase, palettesGlass, glassSurfaces, glassStage],
  inlet: [inletBase, inletComposer, inletMenus, inletPeek, inletBlack, palettesInlet],
};
export const post = [focusRings, interfaceSize];
`;
    },

    transform(code, id) {
      const { filePath, query } = splitIdAndQuery(id);
      const normalized = NodePath.resolve(filePath);
      if (NodePath.dirname(normalized) !== srcRoot) return null;
      const baseName = NodePath.basename(normalized);
      if (!baseName.startsWith("theme.custom") || !baseName.endsWith(".css")) return null;

      const params = new URLSearchParams(query);
      const isRaw = params.has("fork-palette-raw");
      const palettePart = params.get("fork-palette-part") as ForkPaletteBucket | null;

      if (baseName === "theme.custom.palettes.css") {
        if (palettePart !== null) {
          const part = partitionPaletteCss(code)[palettePart];
          return { code: unrollForkCssSelectors(part), map: null };
        }
        if (splitEnabled) {
          const shared = partitionPaletteCss(code).shared;
          return { code: unrollForkCssSelectors(shared), map: null };
        }
        return { code: unrollForkCssSelectors(code), map: null };
      }

      if (splitEnabled && !isRaw && SPLIT_STATIC_FILES.has(baseName)) {
        return { code: "", map: null };
      }

      return { code: unrollForkCssSelectors(code), map: null };
    },
  };
}
