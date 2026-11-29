/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * A thread's background work in a few words, for its row in a conversation — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. A command task's description is often the
 * raw command, so a command is read through the shell reader and never shown as written.
 */
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import { presentPendingBackgroundWork } from "@t3tools/client-runtime/state/thread-execution";
import {
  commandDisplayText,
  forkShellCommandParsing as shell,
} from "@t3tools/client-runtime/work-log/command-label";
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts";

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

/** The last segment with known work: a background chain lives as its last step (`build && dev`
    runs the dev server), and a pipe's tail (`| tail -40`) names nothing. */
function commandWork(command: string): Work | null {
  let last: Work | null = null;
  let rest: string | null = commandDisplayText(command);
  for (let segments = 0; rest !== null && segments < 32; segments++) {
    const split = shell.splitFirstShellCommand(rest);
    last = segmentWork(split.firstCommand) ?? last;
    rest = split.remainingCommand;
  }
  return last;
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
}

function readTask(task: OrchestrationV2PendingBackgroundTask): Reading {
  // A subagent with no title carries its whole prompt; only its first line is title-sized.
  const raw = task.description?.trim() ?? "";
  const text =
    task.kind === "subagent" ? formatSubagentDisplayTitle(raw.split("\n")[0]!).trim() : raw;
  const prose = task.kind === "subagent" || isProse(text);
  const work = prose
    ? (PROSE.find(([pattern]) => pattern.test(text))?.[1] ?? null)
    : commandWork(text);
  if (work !== null) {
    // Only the agent knows a command is a wait rather than a server it left up.
    const tier = task.awaited === true ? "awaited" : WORK[work].tier;
    return { tier, order: WORK_ORDER.indexOf(work), label: WORK[work].label };
  }
  const described = text.replace(/[.:\s]+$/u, "");
  if (isProse(described) && described.split(/\s+/u).length <= MAX_DESCRIPTION_WORDS) {
    return { tier: "described", order: 0, label: described };
  }
  return { tier: "kind", order: 0, label: `kind:${task.kind}` };
}

/** Whether any task can still change the thread's work: anything but what it left running (a dev
    server), which never touches its pull request. */
export function backgroundWorkIsBusy(
  tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
): boolean {
  return tasks.some((task) => readTask(task).tier !== "lingering");
}

/** The row's line: the task that leads, then "+N" for other distinct work; null with none. Tasks
    known only by their kind read as the composer's banner counts them. */
export function backgroundWorkActivity(
  tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
): string | null {
  if (tasks.length === 0) return null;
  const readings = tasks.map(readTask);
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
