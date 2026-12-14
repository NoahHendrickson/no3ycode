// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
// Fork guard: `.fork/customizations.yaml#fork-english-vocabulary`. The build renames upstream's
// T3 "project" to "folder" in GT message text only. Checked against the whole client source and
// both English catalogs, so a sync that adds a message form the rewrite cannot see fails here.

import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { vite as gtCompiler } from "@generaltranslation/compiler";
import { build, parseSync, type Rolldown } from "vite-plus";
import { describe, expect, it } from "vite-plus/test";

import {
  KEPT_PHRASES,
  REWORDED,
  messageTexts,
  renameText,
  rewriteForkVocabulary,
  saysProject,
} from "../../../../scripts/lib/fork-english-vocabulary.ts";
import { forkEnglishVocabulary } from "../../../../scripts/lib/fork-english-vocabulary-plugin.ts";

const repoRoot = NodePath.resolve(
  NodeURL.fileURLToPath(new URL(".", import.meta.url)),
  "../../../..",
);
const read = (path: string) => NodeFS.readFileSync(NodePath.join(repoRoot, path), "utf8");
const rewrite = (code: string, filename = "case.tsx") =>
  rewriteForkVocabulary(code, filename, parseSync) ?? code;

/** Every text node of a GT catalog value: not variable names, branch keys or <code>. */
function catalogText(value: unknown, into: Set<string>): void {
  if (typeof value === "string") {
    into.add(value.trim());
  } else if (Array.isArray(value)) {
    if (value.length === 1 && typeof value[0] === "string") return;
    const branches = value[2];
    if (value.length === 3 && typeof value[1] === "string" && typeof branches === "object") {
      for (const branch of Object.values(branches as object)) catalogText(branch, into);
      return;
    }
    for (const node of value) catalogText(node, into);
  } else if (typeof value === "object" && value !== null && "c" in value) {
    if ((value as { t?: unknown }).t !== "code") catalogText((value as { c: unknown }).c, into);
  }
}

describe("fork guard: fork-english-vocabulary", () => {
  it("renames message text and nothing else", () => {
    const source = [
      'const project = projects.find((candidate) => candidate.id === "project-id");',
      'if (event.type === "project.updated") track("Project opened");',
      "const a = gt`Add project`;",
      'const b = gt({ context: "verb" })`Remove ${{ name }} from the project`;',
      'const c = msg("Projects");',
      "const d = msg`Pinned projects come first in project pickers.`;",
      "const e = gt`${plural({ count }, { one: part`${{ count }} project`, other: part`${{ count }} projects` })}`;",
      'const f = gt`${select({ status }, { done: "Listed projects", other: "Listing projects" })}`;',
      "const g = gt`Expo project`;",
      "const h = <T>Search <Var>{project}</Var> in <code>project.json</code> or <strong>this project</strong></T>;",
      "const i = (",
      "  <T>",
      "    Repositories inside this folder are part of the project as soon as they are there. Add a",
      "    folder to bring in one from somewhere else.",
      "  </T>",
      ");",
      "const j = (",
      "  <T>",
      "    Open this project in",
      "    the sidebar <strong>now</strong>",
      "  </T>",
      ");",
      '<div data-testid="add-project" title="Project">{project.title}</div>;',
    ].join("\n");
    const rewritten = rewrite(source);
    expect(rewritten.split("\n")).toEqual([
      'const project = projects.find((candidate) => candidate.id === "project-id");',
      'if (event.type === "project.updated") track("Project opened");',
      "const a = gt`Add folder`;",
      'const b = gt({ context: "verb" })`Remove ${{ name }} from the folder`;',
      'const c = msg("Folders");',
      "const d = msg`Pinned folders come first in folder pickers.`;",
      "const e = gt`${plural({ count }, { one: part`${{ count }} folder`, other: part`${{ count }} folders` })}`;",
      'const f = gt`${select({ status }, { done: "Listed folders", other: "Listing folders" })}`;',
      "const g = gt`Expo project`;",
      "const h = <T>Search <Var>{project}</Var> in <code>project.json</code> or <strong>this folder</strong></T>;",
      "const i = (",
      "  <T>",
      "    Repositories",
      "inside this folder are part of it as soon as they are there. Add a repository to bring in one from somewhere else.",
      "  </T>",
      ");",
      "const j = (",
      "  <T>",
      "    Open",
      "this folder in the sidebar <strong>now</strong>",
      "  </T>",
      ");",
      '<div data-testid="add-project" title="Project">{project.title}</div>;',
    ]);
  });

  it("leaves no upstream message calling a T3 project a project", () => {
    const files = NodeChildProcess.execFileSync(
      "git",
      [
        "ls-files",
        "apps/web/src",
        "apps/mobile/src",
        "apps/mobile/fork",
        "packages/client-runtime/src",
        "packages/shared/src",
      ],
      { cwd: repoRoot, encoding: "utf8" },
    )
      .split("\n")
      .filter((path) => /\.tsx?$/u.test(path) && !/\.test\.|\.d\.ts$|__fork_guards__/u.test(path));
    const seen = new Set<string>();
    const leftovers: string[] = [];
    for (const path of files) {
      const code = read(path);
      if (!/project/iu.test(code)) continue;
      // One parse per file: the rewrite renames each piece with renameText; the first case covers
      // writing the result back.
      for (const piece of messageTexts(code, parseSync(path, code).program)) {
        seen.add(piece.text);
        const text = renameText(piece.text) ?? piece.text;
        if (saysProject(text) || /\bfolders? folders?\b/iu.test(text)) {
          leftovers.push(`${path}: ${text}`);
        }
      }
    }
    expect(leftovers).toEqual([]);

    // apps/mobile's catalog also carries upstream's mobile-nitro app, which the fork neither ships
    // nor rewrites: its texts count as seen without being renamed.
    for (const path of NodeChildProcess.execFileSync("git", ["ls-files", "apps/mobile-nitro/src"], {
      cwd: repoRoot,
      encoding: "utf8",
    })
      .split("\n")
      .filter((path) => /\.tsx?$/u.test(path) && !/\.test\.|\.d\.ts$/u.test(path))) {
      const code = read(path);
      if (!/project/iu.test(code)) continue;
      for (const piece of messageTexts(code, parseSync(path, code).program)) seen.add(piece.text);
    }

    // The rewrite reads every message form GT does: each catalog text naming a project was seen.
    const catalog = new Set<string>();
    for (const app of ["apps/web", "apps/mobile"]) {
      const english = JSON.parse(read(`${app}/src/i18n/translations/en.json`)) as object;
      for (const value of Object.values(english)) catalogText(value, catalog);
    }
    const trimmedSeen = new Set([...seen].map((text) => text.trim()));
    expect([...catalog].filter((text) => saysProject(text) && !trimmedSeen.has(text))).toEqual([]);

    // A rewording or kept phrase upstream no longer uses is dead weight.
    const allText = [...seen].join("\n");
    expect([
      ...Object.keys(REWORDED).filter((text) => !seen.has(text)),
      ...KEPT_PHRASES.filter((phrase) => !allText.includes(phrase)),
    ]).toEqual([]);
  });

  it("rewrites ahead of the JSX transform and GT's compiler in a build", async () => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "fork-vocabulary-"));
    try {
      const entry = NodePath.join(dir, "case.tsx");
      NodeFS.writeFileSync(
        entry,
        [
          'import { T, useGT } from "gt-react";',
          "export function Case() {",
          "  const gt = useGT();",
          "  return <p title={gt`Add project`}><T>No projects yet</T></p>;",
          "}",
        ].join("\n"),
      );
      const result = (await build({
        configFile: false,
        logLevel: "silent",
        root: dir,
        // As in the app, where GT finds its runtime and turns templates into message trees.
        plugins: [forkEnglishVocabulary(), gtCompiler({ precomputeMessages: true })],
        build: {
          write: false,
          minify: false,
          lib: { entry, formats: ["es"], fileName: "case" },
          rolldownOptions: { external: [/^gt-react/u, /^react/u] },
        },
      })) as Rolldown.RolldownOutput[];
      const code = result
        .flatMap((output) => output.output)
        .map((chunk) => (chunk.type === "chunk" ? chunk.code : ""))
        .join("");
      expect(code).toContain("Add folder");
      expect(code).toContain("No folders yet");
      expect(code).not.toMatch(/\bprojects?\b/u);
    } finally {
      NodeFS.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs in the web build and in Metro", () => {
    expect(read("apps/web/vite.config.ts")).toContain("forkEnglishVocabulary()");
    expect(read("apps/mobile/fork/forkBrandNameTransformer.cjs")).toContain(
      "rewriteForkVocabulary(branded, props.filename, parseSync)",
    );
  });
});
