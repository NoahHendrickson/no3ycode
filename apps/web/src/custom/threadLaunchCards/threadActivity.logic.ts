/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * A thread row's activity line: its background work in a few words — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. A task's description can be the raw
 * command (env assignments, scratch paths), so the line never shows it as written.
 */
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts";

type ActivityTask = Pick<OrchestrationV2PendingBackgroundTask, "kind" | "description">;

/** Work the line names on sight, matched against a command or a description alike. Lingering
    work (a dev server left up) ranks under anything the thread is waiting to finish. */
const KNOWN_WORK: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly label: string;
  readonly lingering?: true;
}> = [
  { pattern: /\bneon\b[\s\S]*\breview|\breview\b[\s\S]*\bneon\b/i, label: "Running neon review" },
  { pattern: /\bsol[\s-](?:loop|review)\b/i, label: "Running sol review" },
  {
    pattern:
      /\bgh\s+(?:run\s+watch|pr\s+checks)\b|\b(?:wait|watch)\w*\s+(?:on\s+|for\s+)?(?:the\s+)?(?:ci|checks)\b/i,
    label: "Waiting on CI",
  },
  {
    pattern:
      /\b(?:vitest|jest|pytest|playwright\s+test|(?:vp|pnpm|npm|yarn|bun|go|cargo|swift|deno)\s+(?:run\s+)?test)\b|\brun(?:ning)?\s+(?:\w+\s+){0,2}tests?\b/i,
    label: "Running tests",
  },
  {
    pattern: /(?<![\w./-])(?:check:changed|typecheck|tsc|oxlint|eslint|lint|knip)(?![\w/-])/i,
    label: "Running checks",
  },
  {
    pattern:
      /\b(?:(?:vp|pnpm|npm|yarn|bun|cargo)\s+(?:run\s+)?build|vp\s+pack|xcodebuild|gradlew|mobile:install)\b/i,
    label: "Building",
  },
  { pattern: /\b(?:playwright|screenshots?)\b/i, label: "Taking screenshots" },
  {
    pattern:
      /\b(?:(?:vp|pnpm|npm|yarn|bun)\s+(?:run\s+)?dev|next\s+dev|vite(?![.-])|expo\s+start|metro)\b|\bdev\s+server\b/i,
    label: "Running dev server",
    lingering: true,
  },
  {
    pattern: /\b(?:(?:vp|pnpm|npm|yarn|bun)\s+(?:install|add|i)|pod\s+install)\b/i,
    label: "Installing packages",
    lingering: true,
  },
  { pattern: /^\s*(?:sleep|until|while)\b/i, label: "Waiting", lingering: true },
];

/** A description written for people: capitalized, a few words, no path, flag or shell syntax. */
const MAX_DESCRIPTION_WORDS = 5;
const PEOPLE_TEXT = /^[A-Z][^/\\=$`|&;<>{}()~\r\n]*$/u;

function describedLabel(description: string): string | null {
  const text = description.replace(/[.:\s]+$/u, "");
  if (!PEOPLE_TEXT.test(text) || /(?:^|\s)-/u.test(text)) return null;
  return text.split(/\s+/u).length <= MAX_DESCRIPTION_WORDS ? text : null;
}

const GENERIC: Record<
  ActivityTask["kind"],
  { readonly one: string; readonly many: (count: number) => string }
> = {
  subagent: { one: "Running a subagent", many: (count) => `Running ${count} subagents` },
  command: { one: "Running a command", many: (count) => `Running ${count} commands` },
  monitor: { one: "Monitoring", many: () => "Monitoring" },
  background_task: {
    one: "Working in the background",
    many: (count) => `Running ${count} background tasks`,
  },
};

/** Lower reads first: known work, then a description, then lingering work, then the kind. */
function readTask(task: ActivityTask): { readonly label: string; readonly rank: number } {
  const raw = task.description?.trim() ?? "";
  const text = task.kind === "subagent" ? formatSubagentDisplayTitle(raw).trim() : raw;
  const known = KNOWN_WORK.findIndex((work) => work.pattern.test(text));
  if (known !== -1) {
    const work = KNOWN_WORK[known]!;
    return { label: work.label, rank: work.lingering ? KNOWN_WORK.length + 1 + known : known };
  }
  const described = describedLabel(text);
  if (described !== null) return { label: described, rank: KNOWN_WORK.length };
  return { label: GENERIC[task.kind].one, rank: Number.POSITIVE_INFINITY };
}

/** The row's line: the most telling task, then "+N" for other things going on; null with none. */
export function threadActivitySummary(tasks: ReadonlyArray<ActivityTask>): string | null {
  if (tasks.length === 0) return null;
  const read = tasks.map(readTask);
  const lead = read.reduce((best, next) => (next.rank < best.rank ? next : best));
  if (lead.rank === Number.POSITIVE_INFINITY && tasks.length > 1) {
    const kinds = new Set(tasks.map((task) => task.kind));
    const [kind] = kinds;
    return kinds.size === 1 && kind !== undefined
      ? GENERIC[kind].many(tasks.length)
      : `Running ${tasks.length} tasks`;
  }
  const others = new Set(read.map((task) => task.label));
  others.delete(lead.label);
  return others.size === 0 ? lead.label : `${lead.label} +${others.size}`;
}
