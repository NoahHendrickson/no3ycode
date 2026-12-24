/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * A thread's background work in a few words, for its row in a conversation — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. A command task's description is often the
 * raw command, so a command is read through the shell reader and never shown as written. Shared by
 * the Mac and iOS (forkThreadRowLiveState).
 */
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";

import { formatSubagentDisplayTitle } from "./state/subagentDisplay.ts";
import { presentPendingBackgroundWork } from "./state/threadExecution.ts";
import { commandDisplayText, forkShellCommandParsing as shell } from "./work-log/commandLabel.ts";

/** Who leads the line: work the thread waits on, then a description, then work left running
    (a dev server), then a task known only by its kind. */
const TIERS = ["awaited", "described", "lingering", "kind"] as const;
type Tier = (typeof TIERS)[number];

/** Within a tier, earlier work leads. */
const WORK = {
  neonReview: { label: "Running neon review", tier: "awaited" },
  solReview: { label: "Running sol review", tier: "awaited" },
  ci: { label: "Waiting on CI", tier: "awaited" },
  tests: { label: "Running tests", tier: "awaited" },
  checks: { label: "Running checks", tier: "awaited" },
  build: { label: "Building", tier: "awaited" },
  install: { label: "Installing packages", tier: "awaited" },
  wait: { label: "Waiting", tier: "awaited" },
  devServer: { label: "Running dev server", tier: "lingering" },
} as const satisfies Record<string, { readonly label: string; readonly tier: Tier }>;
type Work = keyof typeof WORK;
const WORK_ORDER = Object.keys(WORK) as ReadonlyArray<Work>;

const PACKAGE_RUNNERS = new Set(["vp", "vpr", "pnpm", "npm", "yarn", "bun", "npx", "pnpx", "bunx"]);
const INTERPRETERS = new Set(["bash", "sh", "zsh", "node", "bun", "python", "python3"]);
const WRAPPERS = new Set(["env", "sudo", "nohup", "time", "exec", "command", "builtin", "noglob"]);
const PROGRAMS: Readonly<Record<string, Work>> = {
  vitest: "tests",
  jest: "tests",
  pytest: "tests",
  tsc: "checks",
  oxlint: "checks",
  eslint: "checks",
  knip: "checks",
  xcodebuild: "build",
  gradlew: "build",
  metro: "devServer",
  sleep: "wait",
};
const SUBCOMMANDS: Readonly<Record<string, Readonly<Record<string, Work>>>> = {
  go: { test: "tests", build: "build" },
  cargo: { test: "tests", build: "build" },
  swift: { test: "tests", build: "build" },
  deno: { test: "tests" },
  playwright: { test: "tests" },
  expo: { start: "devServer" },
  next: { dev: "devServer", build: "build" },
  vite: { dev: "devServer", serve: "devServer", build: "build" },
};

/** A package script or runner subcommand: `test`, `test:unit`, `dev:desktop`, `check:changed`. */
function scriptWork(name: string): Work | null {
  if (name === "mobile:install") return "build";
  if (name === "check:changed") return "checks";
  switch (name.split(":")[0]) {
    case "test":
    case "vitest":
      return "tests";
    case "dev":
      return "devServer";
    case "build":
    case "pack":
      return "build";
    case "typecheck":
    case "lint":
    case "knip":
      return "checks";
    case "i":
    case "install":
    case "add":
      return "install";
    default:
      return null;
  }
}

function programWork(program: string, args: ReadonlyArray<string>, path: string): Work | null {
  const script = INTERPRETERS.has(program) ? (args[0] ?? "") : path;
  if (/neon[-_]review/iu.test(script)) return "neonReview";
  if (/sol[-_](?:loop|review)/iu.test(script)) return "solReview";
  const [sub, next] = args;
  if (PACKAGE_RUNNERS.has(program)) {
    // A runner flag's value (`pnpm --filter web dev`) can sit before the script.
    const named = args.filter((arg) => arg !== "run" && arg !== "exec" && arg !== "x");
    const script = named.map(scriptWork).find((work) => work !== null);
    return (
      script ?? (named[0] === undefined ? null : programWork(named[0], named.slice(1), named[0]))
    );
  }
  if (program === "gh") {
    return (sub === "run" && next === "watch") || (sub === "pr" && next === "checks") ? "ci" : null;
  }
  if (program === "vite" && sub === undefined) return "devServer";
  return PROGRAMS[program] ?? SUBCOMMANDS[program]?.[sub ?? ""] ?? null;
}

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/u;

function segmentWork(segment: string): Work | null {
  const tokens = shell.tokenizeShellCommand(segment);
  if (tokens === null) return null;
  const start = tokens.findIndex((token) => !ENV_ASSIGNMENT.test(token) && !WRAPPERS.has(token));
  if (start === -1) return null;
  const path = tokens[start]!;
  const program = path
    .split(/[\\/]/u)
    .at(-1)!
    .replace(/\.(?:exe|cmd)$/iu, "");
  const args = tokens.slice(start + 1).filter((token) => !token.startsWith("-"));
  return programWork(program, args, path);
}

/** Each segment's known work, in order. A background chain lives as its last step (`build && dev`
    runs the dev server), and a pipe's tail (`| tail -40`) names nothing. */
function commandWorks(command: string): ReadonlyArray<Work> {
  const works: Work[] = [];
  let rest: string | null = commandDisplayText(command);
  for (let segments = 0; rest !== null && segments < 32; segments++) {
    const split = shell.splitFirstShellCommand(rest);
    const work = segmentWork(split.firstCommand);
    if (work !== null) works.push(work);
    rest = split.remainingCommand;
  }
  return works;
}

/** What finished foreground work did, for a turn's fold row (`forkTurnFoldSummary`). */
const DONE: Readonly<Record<Work, string | null>> = {
  neonReview: "ran a neon review",
  solReview: "ran a sol review",
  ci: "checked CI",
  tests: "ran tests",
  checks: "ran checks",
  build: "ran a build",
  install: "installed packages",
  wait: null,
  devServer: "started the dev server",
};

/** A finished command's known work in past-tense words ("ran tests"); empty when it names none. */
export function commandWorkDone(command: string): ReadonlyArray<string> {
  return commandWorks(command).flatMap((work) => DONE[work] ?? []);
}

const PROSE: ReadonlyArray<readonly [RegExp, Work]> = [
  [/^neon review\b/iu, "neonReview"],
  [/^sol (?:loop|review)\b/iu, "solReview"],
  [/^(?:wait|watch)\w*\s+(?:on\s+|for\s+)?(?:the\s+)?(?:ci|checks)\b/iu, "ci"],
  [/^(?:start|run)\w*\s+(?:the\s+)?dev server\b/iu, "devServer"],
  [/^run\w*\s+(?:\w+\s+){0,2}tests?\b/iu, "tests"],
];

/** Capitalized, with no path, flag or shell syntax. */
const PEOPLE_TEXT = /^[A-Z][^/\\=$`|&;<>{}()~\r\n]*$/u;
const MAX_DESCRIPTION_WORDS = 5;

function isProse(text: string): boolean {
  return PEOPLE_TEXT.test(text) && !/(?:^|\s)-/u.test(text);
}

interface Reading {
  readonly tier: Tier;
  readonly order: number;
  /** What the line says; for a task known only by its kind, a key that counts that kind once. */
  readonly label: string;
  /** Left running, so it never changes the thread's pull request: a command that is only a dev
      server (not a chain that tests or builds first) the agent did not mark awaited. */
  readonly lingers: boolean;
}

function readTask(task: OrchestrationV2PendingBackgroundTask): Reading {
  // A subagent with no title carries its whole prompt; only its first line is title-sized.
  const raw = task.description?.trim() ?? "";
  const text =
    task.kind === "subagent" ? formatSubagentDisplayTitle(raw.split("\n")[0]!).trim() : raw;
  const prose = task.kind === "subagent" || isProse(text);
  const works = prose ? [] : commandWorks(text);
  const work = prose
    ? (PROSE.find(([pattern]) => pattern.test(text))?.[1] ?? null)
    : (works.at(-1) ?? null);
  if (work !== null) {
    // Only the agent knows a command is a wait rather than a server it left up.
    const tier = task.awaited === true ? "awaited" : WORK[work].tier;
    const lingers =
      tier === "lingering" && task.kind === "command" && works.every((step) => step === work);
    return { tier, order: WORK_ORDER.indexOf(work), label: WORK[work].label, lingers };
  }
  const described = text.replace(/[.:\s]+$/u, "");
  if (isProse(described) && described.split(/\s+/u).length <= MAX_DESCRIPTION_WORDS) {
    return { tier: "described", order: 0, label: described, lingers: false };
  }
  return { tier: "kind", order: 0, label: `kind:${task.kind}`, lingers: false };
}

/** The row's line (`activity`): the task that leads, then "+N" for other distinct work; null with
    none. Tasks known only by their kind read as the composer's banner counts them. `busy`: some
    task can still change the thread's pull request, so it is not ready to merge. */
export function backgroundWork(tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>): {
  readonly activity: string | null;
  readonly busy: boolean;
} {
  if (tasks.length === 0) return { activity: null, busy: false };
  const readings = tasks.map(readTask);
  return {
    activity: activityLine(tasks, readings),
    busy: readings.some((reading) => !reading.lingers),
  };
}

function activityLine(
  tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
  readings: ReadonlyArray<Reading>,
): string | null {
  const lead = readings.reduce((best, next) =>
    (TIERS.indexOf(next.tier) - TIERS.indexOf(best.tier) || next.order - best.order) < 0
      ? next
      : best,
  );
  if (lead.tier === "kind") {
    return (
      presentPendingBackgroundWork(tasks.map(({ description: _, ...task }) => task))?.title ?? null
    );
  }
  const others = new Set(readings.map((reading) => reading.label));
  others.delete(lead.label);
  return others.size === 0 ? lead.label : `${lead.label} +${others.size}`;
}
