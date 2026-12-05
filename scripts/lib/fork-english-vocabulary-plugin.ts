/**
 * Fork vocabulary rewrite for Vite — see `.fork/customizations.yaml#fork-english-vocabulary`.
 * Renames upstream's T3 "project" to "folder" in GT message text of every app module.
 */

import { parseSync, type Plugin } from "vite-plus";

import { isRebrandedModule } from "./fork-brand-name-core.ts";
import { rewriteForkVocabulary } from "./fork-english-vocabulary.ts";

export function forkEnglishVocabulary(): Plugin {
  return {
    name: "fork:english-vocabulary",
    // Ahead of Vite's JSX transform and GT's compiler (an `order: "pre"` hook), which both
    // turn message text into calls the rewrite no longer reads.
    enforce: "pre",
    transform: {
      order: "pre",
      handler(code, id) {
        if (!isRebrandedModule(id)) return null;
        const rewritten = rewriteForkVocabulary(code, id.split("?", 1)[0] ?? id, parseSync);
        // Replacements never add or remove lines, so mappings stay line-accurate; columns drift.
        return rewritten === null ? null : { code: rewritten, map: null };
      },
    },
  };
}
