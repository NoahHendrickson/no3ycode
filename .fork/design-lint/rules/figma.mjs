/** B6: a story that changes gets its Figma kit component checked, recorded in figma-kit.json. */

import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { finding, read, STORIES, storyFiles, WEB_SRC } from "../sources.mjs";
import { customImports } from "./stories.mjs";

const FIGMA_STAMPS = ".fork/figma-kit.json";
const KIT_NODE = /^\d+:\d+$/u;

/** A story's hash: its own text, then each custom/ component it imports and that one's CSS. */
export function storyHash(text, components = []) {
  const hash = NodeCrypto.createHash("sha256").update(text);
  for (const [path, body] of components) hash.update(`\n--- ${path}\n${body}`);
  return hash.digest("hex").slice(0, 16);
}

/** The `custom/**\/*.tsx` files the story at `storyPath` imports directly (B5's imports, by alias
    or relative path), each with its same-name `.css`. */
export function storyComponents(root, storyPath, text) {
  const paths = new Set();
  for (const { source } of customImports(text)) {
    const file = source.startsWith("~/")
      ? `${WEB_SRC}/${source.slice(2)}`
      : NodePath.posix.join(NodePath.posix.dirname(storyPath), source);
    const base = file.replace(/\.tsx$/u, "");
    for (const path of [`${base}.tsx`, `${base}.css`]) {
      if (NodeFS.existsSync(NodePath.join(root, path))) paths.add(path);
    }
  }
  return [...paths].sort().map((path) => [path, read(root, path)]);
}

const hashStory = (root, path) => {
  const text = read(root, path);
  return storyHash(text, storyComponents(root, path, text));
};

function readStamps(root) {
  const path = NodePath.join(root, FIGMA_STAMPS);
  return NodeFS.existsSync(path) ? JSON.parse(NodeFS.readFileSync(path, "utf8")) : {};
}

/** A stamp is `{ hash, node }`, the kit node checked, or `{ hash, node: null, reason }`, why the
    kit draws none. Stamps from before nodes were recorded say so in their reason. */
const isStamp = (stamp) =>
  typeof stamp === "object" &&
  stamp !== null &&
  typeof stamp.hash === "string" &&
  ((typeof stamp.node === "string" && KIT_NODE.test(stamp.node)) ||
    (stamp.node === null && typeof stamp.reason === "string" && stamp.reason.trim() !== ""));

const fix = (path) =>
  `check its Figma kit component (.fork/AGENTS.md › Figma kit ↔ code), then run \`node .fork/design-lint.mjs --figma-checked ${path} --node <kit node id>\` (or \`--not-in-kit "<why>"\`)`;

/** `hashes` maps each story path to its current hash; `stamps` is figma-kit.json. */
export function checkFigmaStamps(hashes, stamps) {
  const out = [];
  for (const [path, hash] of hashes) {
    const stamp = stamps[path];
    if (stamp === undefined) {
      out.push(finding("B6", path, 1, `new story: ${fix(path)}`));
    } else if (!isStamp(stamp)) {
      out.push(finding("B6", path, 1, `stamp names no kit node and no reason: ${fix(path)}`));
    } else if (stamp.hash !== hash) {
      const what = "the story or a component it imports changed since the kit was checked";
      out.push(finding("B6", path, 1, `${what}: ${fix(path)}`));
    }
  }
  for (const path of Object.keys(stamps)) {
    if (!hashes.has(path))
      out.push(finding("B6", FIGMA_STAMPS, 1, `stamp for a deleted story: ${fix(path)}`));
  }
  return out;
}

export const checkFigma = (root) =>
  checkFigmaStamps(
    new Map(storyFiles(root).map((path) => [path, hashStory(root, path)])),
    readStamps(root),
  );

/** Records the kit as checked against these stories, at `kit.node` or not drawn for
    `kit.reason`; a deleted story's stamp is dropped. Paths resolve from the working directory, or
    from the repo root when that names no story. */
export function stampFigma(root, paths, kit = {}) {
  const stamps = readStamps(root);
  const stories = new Set(storyFiles(root));
  const known = (path) => stories.has(path) || path in stamps;
  const relativePaths = paths.map((path) => {
    const fromCwd = NodePath.relative(root, NodePath.resolve(path)).split(NodePath.sep).join("/");
    const relative = known(fromCwd) ? fromCwd : NodePath.posix.normalize(path);
    if (!known(relative)) throw new Error(`${path} is not a story under ${STORIES}`);
    return relative;
  });
  const record =
    kit.node !== undefined
      ? { node: String(kit.node).replace("-", ":") }
      : kit.reason !== undefined
        ? { node: null, reason: kit.reason }
        : null;
  if (
    relativePaths.some((path) => stories.has(path)) &&
    (record === null || !isStamp({ hash: "", ...record }))
  )
    throw new Error(
      `name the kit node you checked with --node <id> (like 563:10388), or say why the kit draws none with --not-in-kit "<why>"`,
    );
  let stamped = 0;
  let dropped = 0;
  for (const path of relativePaths) {
    if (stories.has(path)) {
      stamps[path] = { hash: hashStory(root, path), ...record };
      stamped++;
    } else {
      delete stamps[path];
      dropped++;
    }
  }
  const sorted = Object.fromEntries(Object.entries(stamps).sort(([a], [b]) => a.localeCompare(b)));
  NodeFS.writeFileSync(NodePath.join(root, FIGMA_STAMPS), `${JSON.stringify(sorted, null, 2)}\n`);
  return { stamped, dropped };
}
