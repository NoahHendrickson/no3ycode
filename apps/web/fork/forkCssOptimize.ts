/**
 * Fork CSS build-time optimizer — unrolls universal-bucket `:is()`/`:where()`
 * rightmost compounds and partitions palette-exclusive rules so Blink only
 * matches rules for the active palette and uses fast tag/attr/class/focus buckets.
 */

export type ForkPaletteBucket = "basic" | "cool-darker" | "inlet";

export type PartitionedPaletteCss = {
  readonly shared: string;
  readonly basic: string;
  readonly "cool-darker": string;
  readonly inlet: string;
};

const MAX_EXPANDED_SELECTORS = 64;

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

/** Index where the rightmost compound selector starts (after the last top-level combinator). */
function rightmostCompoundStart(selector: string): number {
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  let lastBoundary = 0;
  let i = 0;
  while (i < selector.length) {
    const ch = selector[i]!;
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
    if (ch === "(") {
      parenDepth++;
      i++;
      continue;
    }
    if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
      i++;
      continue;
    }
    if (ch === "[") {
      bracketDepth++;
      i++;
      continue;
    }
    if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      i++;
      continue;
    }
    if (parenDepth === 0 && bracketDepth === 0) {
      if (ch === ">" || ch === "+" || ch === "~" || /\s/.test(ch)) {
        let j = i + 1;
        while (j < selector.length && /[\s>+~]/.test(selector[j]!)) j++;
        if (j < selector.length) lastBoundary = j;
        i = j;
        continue;
      }
    }
    i++;
  }
  return lastBoundary;
}

/**
 * Find the first top-level `:is(` or `:where(` inside the rightmost compound of `selector`
 * (never inside `:not(...)` or `:has(...)`).
 */
function findRightmostFunctionalPseudo(
  selector: string,
  fnNames: readonly (":is(" | ":where(")[],
): { readonly fn: ":is(" | ":where("; readonly start: number; readonly end: number } | null {
  const compoundStart = rightmostCompoundStart(selector);
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;
  for (let i = compoundStart; i < selector.length; i++) {
    const ch = selector[i]!;
    if (quote !== null) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "[") {
      bracketDepth++;
      continue;
    }
    if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      continue;
    }
    if (bracketDepth > 0) continue;
    if (ch === "(") {
      parenDepth++;
      continue;
    }
    if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
      continue;
    }
    if (parenDepth === 0 && ch === ":") {
      for (const fn of fnNames) {
        if (selector.startsWith(fn, i)) {
          const close = findMatchingParen(selector, i + fn.length - 1);
          if (close !== -1) {
            return { fn, start: i, end: close };
          }
        }
      }
    }
  }
  return null;
}

/** Hoist trailing `:focus-visible` or `:focus` out of `:where(...)` so Blink uses its focus buckets. */
function hoistFocusWhere(selector: string): string[] {
  const found = findRightmostFunctionalPseudo(selector, [":where("]);
  if (found === null) return [selector];
  const inner = selector.slice(found.start + found.fn.length, found.end);
  const branches = splitTopLevel(inner, ",")
    .map((b) => b.trim())
    .filter((b) => b.length > 0);
  if (branches.length === 0) return [selector];
  const hasFocusBranch = branches.some(
    (branch) => branch.endsWith(":focus-visible") || branch.endsWith(":focus"),
  );
  if (!hasFocusBranch) return [selector];
  const prefix = selector.slice(0, found.start);
  const suffix = selector.slice(found.end + 1);
  return branches.map((branch) => {
    if (branch.endsWith(":focus-visible")) {
      const base = branch.slice(0, -":focus-visible".length).trim();
      if (base.length > 0) return `${prefix}:where(${base}):focus-visible${suffix}`;
    } else if (branch.endsWith(":focus")) {
      const base = branch.slice(0, -":focus".length).trim();
      if (base.length > 0) return `${prefix}:where(${base}):focus${suffix}`;
    }
    return `${prefix}:where(${branch})${suffix}`;
  });
}

/**
 * Expand rightmost `:is(...)` into top-level comma-separated selectors so Blink buckets each
 * branch by its tag, class, or attribute instead of falling back to universal rules.
 */
function expandRightmostIs(selector: string): string[] {
  let queue: string[] = [selector];
  for (let pass = 0; pass < 4; pass++) {
    const next: string[] = [];
    let changed = false;
    for (const item of queue) {
      const found = findRightmostFunctionalPseudo(item, [":is("]);
      if (found === null) {
        next.push(item);
        continue;
      }
      const inner = item.slice(found.start + found.fn.length, found.end);
      const branches = splitTopLevel(inner, ",")
        .map((b) => b.trim())
        .filter((b) => b.length > 0);
      if (branches.length === 0 || next.length + branches.length > MAX_EXPANDED_SELECTORS) {
        return [selector];
      }
      const prefix = item.slice(0, found.start);
      const suffix = item.slice(found.end + 1);
      const prefixAtBoundary = prefix.length === 0 || /[\s>+~]$/.test(prefix);
      const safeToConcat =
        (prefixAtBoundary || branches.every((b) => /^[.[:#]/.test(b))) &&
        (suffix.length === 0 || /^[.[:#\s>+~]/.test(suffix));
      if (!safeToConcat) {
        next.push(item);
        continue;
      }
      for (const branch of branches) {
        next.push(`${prefix}${branch}${suffix}`);
      }
      changed = true;
    }
    queue = next;
    if (!changed) break;
  }
  return queue;
}

function optimizeSelectorList(rawHeader: string): string {
  const cleaned = stripCssComments(rawHeader).trim();
  if (cleaned.length === 0) return rawHeader;
  const selectors = splitTopLevel(cleaned, ",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const out: string[] = [];
  for (const selector of selectors) {
    for (const hoisted of hoistFocusWhere(selector)) {
      for (const expanded of expandRightmostIs(hoisted)) {
        out.push(expanded);
      }
    }
  }
  return out.join(",\n");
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

export function unrollForkCssSelectors(css: string): string {
  const blocks = parseCssBlocks(css);
  const out: string[] = [];
  for (const block of blocks) {
    if (block.kind === "statement") {
      out.push(block.raw);
      continue;
    }
    const cleanHeader = stripCssComments(block.header).trim();
    if (OPAQUE_AT_RULES.test(cleanHeader)) {
      out.push(block.raw);
      continue;
    }
    if (NESTING_AT_RULES.test(cleanHeader)) {
      out.push(`${cleanHeader} {\n${unrollForkCssSelectors(block.body)}\n}`);
      continue;
    }
    if (cleanHeader.startsWith("@")) {
      out.push(block.raw);
      continue;
    }
    const body = block.body.includes("{") ? unrollForkCssSelectors(block.body) : block.body;
    out.push(`${optimizeSelectorList(cleanHeader)} {${body}}`);
  }
  return out.join("\n");
}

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
