/** B5: every exported atomic component in custom/ has a Storybook story. */

import * as NodePath from "node:path";

import { B5_KINDS } from "../../design-rules.mjs";
import { finding, isTestFile, read, storybookSources, walk, WEB_SRC } from "../sources.mjs";

const EXPORTED_COMPONENT =
  /^export (?:default )?(?:function ([A-Z]\w*)|const ([A-Z]\w*)\s*(?::[^=]+)?=\s*(?:memo|forwardRef|React\.memo|function|\(|[a-z_$][\w$]*\s*=>))/gmu;

export function exportedComponents(text) {
  return [...text.matchAll(EXPORTED_COMPONENT)]
    .map((match) => ({
      name: match[1] ?? match[2],
      line: text.slice(0, match.index).split("\n").length,
    }))
    .filter(({ name }) => /[a-z]/u.test(name) && !/(?:Provider|Context)$/u.test(name));
}

/** A file's imports, named, default or namespace: each source with the names it brings in by
    name (a namespace or default import brings its source alone). */
export function namedImports(text) {
  return [...text.matchAll(/import\s+(?:type\s+)?([^"';]*?)\s+from\s+["']([^"']+)["']/gu)].map(
    (match) => ({
      source: match[2],
      names: (/\{([^}]*)\}/u.exec(match[1])?.[1] ?? "")
        .split(",")
        .map(
          (part) =>
            part
              .trim()
              .replace(/^type\s+/u, "")
              .split(/\s+as\s+/u)[0],
        )
        .filter(Boolean),
    }),
  );
}

/** What a story imports from custom/, by alias or relative path; B5 and B6 both read this. */
export const customImports = (text) =>
  namedImports(text).filter(({ source }) => /(?:^|\/)custom\//u.test(source));

export const storyImports = (text) => new Set(customImports(text).flatMap(({ names }) => names));

/** Every name a story imports from custom/, and every story file's name. */
export function storiedNames(root) {
  const stories = storybookSources(root);
  return new Set([
    ...stories.flatMap((path) => [...storyImports(read(root, path))]),
    ...stories.map((path) => NodePath.basename(path).replace(/\.stories\.\w+$/u, "")),
  ]);
}

/** A component has a story when a story imports it, or a story file is named after it. */
export function checkStories(root) {
  const storied = storiedNames(root);
  const out = [];
  for (const path of walk(
    root,
    `${WEB_SRC}/custom`,
    (file) => file.endsWith(".tsx") && !isTestFile(file),
  )) {
    for (const component of exportedComponents(read(root, path))) {
      if (!storied.has(component.name)) {
        out.push(
          finding("B5", path, component.line, `${component.name} has no story`, {
            component: component.name,
          }),
        );
      }
    }
  }
  return out;
}

const ATOMIC_NAME = /(?:Row|Card|Chip|Pill|Button|Toggle|Mark|Badge)$/u;
const LAYOUT_KINDS = new Set(["route page", "page layout", "section"]);
const STORIED_WRAPS = new Set(["wrapper", "frame", "part"]);

/** Each `b5Exempt` entry: a known kind; no atom under a layout kind; a wrapper, frame or part
    names the storied component or story it draws (`wraps`); an upstream wrapper names an export
    its file imports from outside custom/. `readFile(path)` reads a repo file. */
export function checkB5Exemptions(allowlist, storied, readFile) {
  const out = [];
  for (const entry of allowlist) {
    if (entry.rule !== "B5") continue;
    const fail = (message) =>
      out.push(
        finding("B5", entry.file, 1, `${entry.name} is exempt as "${entry.kind}": ${message}`),
      );
    if (!B5_KINDS.includes(entry.kind)) {
      fail(`not a B5 kind (${B5_KINDS.join(", ")})`);
    } else if (LAYOUT_KINDS.has(entry.kind)) {
      if (ATOMIC_NAME.test(entry.name ?? ""))
        fail(
          "its name says it is atomic: give it a story, file it as a wrapper of the storied view it draws, or rename it",
        );
    } else if (STORIED_WRAPS.has(entry.kind)) {
      if (entry.wraps === undefined)
        fail("name the storied component or story it draws in `wraps`");
      else if (!storied.has(entry.wraps)) fail(`it wraps ${entry.wraps}, which has no story`);
    } else if (entry.kind === "upstream wrapper") {
      const upstream = namedImports(readFile(entry.file)).some(
        ({ source, names }) =>
          !source.startsWith(".") &&
          !/(?:^|\/)custom\//u.test(source) &&
          names.includes(entry.wraps),
      );
      if (!upstream) fail(`its file imports no ${entry.wraps ?? "`wraps`"} from outside custom/`);
    }
  }
  return out;
}
