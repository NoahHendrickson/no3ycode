/**
 * Build-time split of the fork palette CSS: a rule only fork palettes can match moves into those
 * palettes' sheets, mounted via adoptedStyleSheets, so Blink only matches the active palette's rules.
 */

export type ForkPaletteBucket = "basic" | "cool-darker" | "inlet";

export type PartitionedPaletteCss = {
  readonly shared: string;
  readonly basic: string;
  readonly "cool-darker": string;
  readonly inlet: string;
};

/** Split `input` on top-level `delimiter` characters, respecting parens, brackets, and quotes. */
function splitTopLevel(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quote !== null) {
      if (ch === "\\") {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth++;
    } else if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === "[") {
      bracketDepth++;
    } else if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (parenDepth === 0 && bracketDepth === 0 && ch === delimiter) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

/** Find the matching `)` for the `(` at `openIndex`, respecting strings and nested parens. */
function findMatchingParen(input: string, openIndex: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIndex; i < input.length; i++) {
    const ch = input[i]!;
    if (quote !== null) {
      if (ch === "\\") {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Strip CSS comments while preserving strings. */
function stripCssComments(input: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quote !== null) {
      out += ch;
      if (ch === "\\") {
        i++;
        if (i < input.length) out += input[i]!;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
    } else if (ch === "/" && input[i + 1] === "*") {
      const end = input.indexOf("*/", i + 2);
      if (end === -1) break;
      i = end + 1;
      out += " ";
    } else {
      out += ch;
    }
  }
  return out;
}

interface CssBlock {
  readonly kind: "statement" | "block";
  readonly header: string;
  readonly body: string;
  readonly raw: string;
}

/** Parse top-level CSS statements (`@import ...;`) and `{ ... }` blocks without losing formatting. */
function parseCssBlocks(css: string): CssBlock[] {
  const blocks: CssBlock[] = [];
  let i = 0;
  const len = css.length;
  while (i < len) {
    // Skip whitespace and comments cleanly
    while (i < len) {
      if (/\s/.test(css[i]!)) {
        i++;
      } else if (css[i] === "/" && css[i + 1] === "*") {
        const end = css.indexOf("*/", i + 2);
        i = end === -1 ? len : end + 2;
      } else {
        break;
      }
    }
    if (i >= len) break;
    const start = i;
    let quote: string | null = null;
    let found: "{" | ";" | null = null;
    while (i < len) {
      const ch = css[i]!;
      if (quote !== null) {
        if (ch === "\\") i++;
        else if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        i++;
        continue;
      }
      if (ch === "/" && css[i + 1] === "*") {
        const end = css.indexOf("*/", i + 2);
        i = end === -1 ? len : end + 2;
        continue;
      }
      if (ch === ";" || ch === "{") {
        found = ch;
        break;
      }
      i++;
    }
    if (found === ";") {
      i++;
      const raw = css.slice(start, i);
      blocks.push({ kind: "statement", header: raw.trim(), body: "", raw });
    } else if (found === "{") {
      const header = css.slice(start, i);
      const bodyStart = i + 1;
      let depth = 1;
      i++;
      quote = null;
      while (i < len && depth > 0) {
        const ch = css[i]!;
        if (quote !== null) {
          if (ch === "\\") i++;
          else if (ch === quote) quote = null;
          i++;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          i++;
          continue;
        }
        if (ch === "/" && css[i + 1] === "*") {
          const end = css.indexOf("*/", i + 2);
          i = end === -1 ? len : end + 2;
          continue;
        }
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
        i++;
      }
      const bodyEnd = depth === 0 ? i - 1 : i;
      blocks.push({
        kind: "block",
        header: header.trim(),
        body: css.slice(bodyStart, bodyEnd),
        raw: css.slice(start, i),
      });
    } else {
      const raw = css.slice(start, i);
      if (raw.trim().length > 0) {
        blocks.push({ kind: "statement", header: raw.trim(), body: "", raw });
      }
    }
  }
  return blocks;
}

const NESTING_AT_RULES = /^@(media|supports|layer|container|document|scope)\b/i;
const OPAQUE_AT_RULES = /^@(keyframes|-webkit-keyframes|font-face|property|page|counter-style)\b/i;

const THEME_ATTR_RE = /\[data-fork-theme="(basic|cool-darker|inlet)"\]/g;
const GLASS_ONLY_ATTR_RE =
  /\[data-fork-(?:glass-3d|glass-picture|sidebar-vibrancy)(?:[=~|^$*]?="[^"]*")?\]/;

/**
 * Determine which fork palette(s) a single selector can ever match.
 * Returns `null` when the selector can match outside the three fork palettes (e.g. default dark).
 */
function palettesForSelector(selector: string): ReadonlySet<ForkPaletteBucket> | null {
  // Check the :root compound at the start of the selector.
  const firstSpace = (() => {
    let paren = 0;
    let bracket = 0;
    let quote: string | null = null;
    for (let i = 0; i < selector.length; i++) {
      const ch = selector[i]!;
      if (quote !== null) {
        if (ch === "\\") i++;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "(") paren++;
      else if (ch === ")") paren = Math.max(0, paren - 1);
      else if (ch === "[") bracket++;
      else if (ch === "]") bracket = Math.max(0, bracket - 1);
      else if (paren === 0 && bracket === 0 && /[\s>+~]/.test(ch)) return i;
    }
    return selector.length;
  })();

  const rootCompound = selector.slice(0, firstSpace);
  if (!rootCompound.startsWith(":root")) {
    // Handle `:is(:root[data-fork-theme="inlet"] ..., :root[data-fork-theme="inlet"] ...)::after`
    if (rootCompound.startsWith(":is(")) {
      const close = findMatchingParen(selector, 3);
      if (close !== -1) {
        const branches = splitTopLevel(selector.slice(4, close), ",")
          .map((b) => b.trim())
          .filter((b) => b.length > 0);
        const combined = new Set<ForkPaletteBucket>();
        for (const branch of branches) {
          const p = palettesForSelector(branch);
          if (p === null) return null;
          for (const bucket of p) combined.add(bucket);
        }
        return combined.size > 0 ? combined : null;
      }
    }
    return null;
  }

  // If :root uses :not([data-fork-theme=...]), treat as shared to be safe.
  if (/:not\([^)]*data-fork-theme/.test(rootCompound)) return null;

  // Check for top-level `:is(...)` on :root (e.g. `:root[data-fork=...]:is([data-fork-theme="cool-darker"], [data-fork-theme="basic"])`).
  const rootIsIndex = rootCompound.indexOf(":is(");
  if (rootIsIndex !== -1) {
    const close = findMatchingParen(rootCompound, rootIsIndex + 3);
    if (close !== -1) {
      const beforeIs = rootCompound.slice(0, rootIsIndex);
      const afterIs = rootCompound.slice(close + 1);
      const outsideThemes = Array.from(
        `${beforeIs}${afterIs}`.matchAll(THEME_ATTR_RE),
        (m) => m[1] as ForkPaletteBucket,
      );
      if (outsideThemes.length > 0) {
        return new Set(outsideThemes);
      }
      const branches = splitTopLevel(rootCompound.slice(rootIsIndex + 4, close), ",")
        .map((b) => b.trim())
        .filter((b) => b.length > 0);
      const combined = new Set<ForkPaletteBucket>();
      for (const branch of branches) {
        const themes = Array.from(branch.matchAll(THEME_ATTR_RE), (m) => m[1] as ForkPaletteBucket);
        if (themes.length === 0) {
          if (GLASS_ONLY_ATTR_RE.test(branch)) {
            combined.add("cool-darker");
            continue;
          }
          // Branch like `.dark` matches even outside fork palettes -> shared!
          return null;
        }
        for (const t of themes) combined.add(t);
      }
      return combined.size > 0 ? combined : null;
    }
  }

  const themes = Array.from(rootCompound.matchAll(THEME_ATTR_RE), (m) => m[1] as ForkPaletteBucket);
  if (themes.length > 0) return new Set(themes);
  if (GLASS_ONLY_ATTR_RE.test(rootCompound)) return new Set(["cool-darker"]);
  return null;
}

const PALETTE_IMPORT_RE =
  /^@import\s+["']\.\/theme\.custom\.(basic|glass|inlet(?:-[a-z]+)?)\.css["']\s*;$/i;

/**
 * Partition `theme.custom.palettes.css` into shared vs palette-exclusive sheets.
 * Strips `@import` lines for palette-exclusive files (loaded directly by `forkPaletteSheets.ts`),
 * keeping `@import "./theme.custom.thread-composer.css";` in `shared`.
 */
export function partitionPaletteCss(css: string): PartitionedPaletteCss {
  const buckets: Record<"shared" | ForkPaletteBucket, string[]> = {
    shared: [],
    basic: [],
    "cool-darker": [],
    inlet: [],
  };

  function classifyBlocks(blocks: readonly CssBlock[], wrapperHeader: string | null) {
    const wrap = (content: string) =>
      wrapperHeader === null ? content : `${wrapperHeader} {\n${content}\n}`;

    for (const block of blocks) {
      if (block.kind === "statement") {
        if (wrapperHeader === null && PALETTE_IMPORT_RE.test(block.header)) {
          continue;
        }
        buckets.shared.push(wrap(block.raw));
        continue;
      }
      const cleanHeader = stripCssComments(block.header).trim();
      if (OPAQUE_AT_RULES.test(cleanHeader)) {
        buckets.shared.push(wrap(block.raw));
        continue;
      }
      if (NESTING_AT_RULES.test(cleanHeader)) {
        const nested = parseCssBlocks(block.body);
        // Recursively classify inner rules under this @media/@supports wrapper
        const sub = partitionNestedBlocks(nested);
        if (sub.shared.length > 0)
          buckets.shared.push(wrap(`${cleanHeader} {\n${sub.shared.join("\n")}\n}`));
        if (sub.basic.length > 0)
          buckets.basic.push(wrap(`${cleanHeader} {\n${sub.basic.join("\n")}\n}`));
        if (sub["cool-darker"].length > 0)
          buckets["cool-darker"].push(
            wrap(`${cleanHeader} {\n${sub["cool-darker"].join("\n")}\n}`),
          );
        if (sub.inlet.length > 0)
          buckets.inlet.push(wrap(`${cleanHeader} {\n${sub.inlet.join("\n")}\n}`));
        continue;
      }
      if (cleanHeader.startsWith("@")) {
        buckets.shared.push(wrap(block.raw));
        continue;
      }

      const selectors = splitTopLevel(cleanHeader, ",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const perBucket: Record<"shared" | ForkPaletteBucket, string[]> = {
        shared: [],
        basic: [],
        "cool-darker": [],
        inlet: [],
      };
      for (const selector of selectors) {
        const palettes = palettesForSelector(selector);
        if (palettes === null) {
          perBucket.shared.push(selector);
        } else {
          for (const palette of palettes) {
            perBucket[palette].push(selector);
          }
        }
      }
      for (const key of ["shared", "basic", "cool-darker", "inlet"] as const) {
        if (perBucket[key].length > 0) {
          buckets[key].push(wrap(`${perBucket[key].join(",\n")} {${block.body}}`));
        }
      }
    }
  }

  function partitionNestedBlocks(blocks: readonly CssBlock[]) {
    const saved = {
      shared: [] as string[],
      basic: [] as string[],
      "cool-darker": [] as string[],
      inlet: [] as string[],
    };
    const sub = partitionPaletteCss(blocks.map((b) => b.raw).join("\n"));
    if (sub.shared) saved.shared.push(sub.shared);
    if (sub.basic) saved.basic.push(sub.basic);
    if (sub["cool-darker"]) saved["cool-darker"].push(sub["cool-darker"]);
    if (sub.inlet) saved.inlet.push(sub.inlet);
    return saved;
  }

  classifyBlocks(parseCssBlocks(css), null);
  return {
    shared: buckets.shared.join("\n"),
    basic: buckets.basic.join("\n"),
    "cool-darker": buckets["cool-darker"].join("\n"),
    inlet: buckets.inlet.join("\n"),
  };
}
