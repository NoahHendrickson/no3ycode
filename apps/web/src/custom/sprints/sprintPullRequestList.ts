/**
 * What a sprint's Pull requests tab lists, narrowed and grouped — see
 * `.fork/customizations.yaml#fork-sprints`. Open ones first in sprintPullRequests' order (what
 * needs the owner on top), then the finished ones under the day they merged or closed.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import type { SprintPullRequest } from "@t3tools/client-runtime/fork-sprint-pull-requests";
import { THREAD_PULL_REQUEST_STAGE_LABELS } from "@t3tools/client-runtime/fork-thread-row-live-state";

export const SPRINT_PULL_REQUEST_STATUSES = [
  { key: "open", label: "Open" },
  { key: "merged", label: "Merged" },
  { key: "closed", label: "Closed" },
] as const;

export type SprintPullRequestStatus = (typeof SPRINT_PULL_REQUEST_STATUSES)[number]["key"];

export interface SprintPullRequestFilter {
  readonly query: string;
  readonly statuses: ReadonlyArray<SprintPullRequestStatus>;
  readonly areas: ReadonlyArray<string>;
}

/** The menu offers the areas most PRs are in, not every one-off scope. */
const AREA_LIMIT = 4;

const CONVENTIONAL_TITLE = /^[a-z]+(?:\(([^)]+)\))?!?:\s*(?=\S)/i;

const AREA_LABELS = new Map([
  ["api", "API"],
  ["ci", "CI"],
  ["ios", "iOS"],
  ["ui", "UI"],
]);

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const sprintPullRequestAreaLabel = (area: string) =>
  AREA_LABELS.get(area) ?? capitalized(area);

/** The title without its conventional-commit prefix; a plain first word gets its capital back
    (`no3y` and `iOS` keep their own case). */
export function sprintPullRequestTitle(row: SprintPullRequest): string {
  if (row.title === null) return `Pull request #${row.number}`;
  const title = row.title.replace(CONVENTIONAL_TITLE, "");
  return title !== row.title && /^[a-z]+(?![\w./-])/.test(title) ? capitalized(title) : title;
}

/** The scopes of a conventional-commit title: `feat(web,mobile): …` is in web and mobile. */
function areasOf(row: SprintPullRequest): ReadonlyArray<string> {
  const scopes =
    CONVENTIONAL_TITLE.exec(row.title ?? "")?.[1]
      ?.toLowerCase()
      .split(",") ?? [];
  return scopes.map((scope) => scope.trim()).filter((scope) => scope !== "");
}

/** The areas the filter offers, most PRs first; a picked one stays offered. */
export function sprintPullRequestAreas(
  rows: ReadonlyArray<SprintPullRequest>,
  picked: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const counts = new Map<string, number>();
  for (const area of rows.flatMap(areasOf)) counts.set(area, (counts.get(area) ?? 0) + 1);
  const common = [...counts]
    .sort((left, right) => right[1] - left[1])
    .slice(0, AREA_LIMIT)
    .map(([area]) => area);
  return [...common, ...picked.filter((area) => !common.includes(area))];
}

function statusOf(row: SprintPullRequest): SprintPullRequestStatus {
  return row.stage === "merged" || row.stage === "closed" ? row.stage : "open";
}

/** What an open PR waits on. `onChip` when the PR chip shows it (a draft's glyph, the CI dot);
    conflicts and requested changes it does not. */
export function sprintPullRequestWaitsOn(
  row: SprintPullRequest,
): { readonly label: string; readonly onChip: boolean; readonly failed: boolean } | null {
  const { snapshot, stage } = row;
  if (statusOf(row) !== "open") return null;
  if (stage !== "draft" && stage !== "checks-failing" && snapshot?.mergeability === "conflicting") {
    return { label: "Conflicts", onChip: false, failed: true };
  }
  if (stage !== null) {
    return { label: THREAD_PULL_REQUEST_STAGE_LABELS[stage], onChip: true, failed: false };
  }
  return snapshot?.reviewDecision === "changes-requested"
    ? { label: "Changes requested", onChip: false, failed: false }
    : null;
}

function finishedAt(row: SprintPullRequest): number {
  const { snapshot, thread } = row;
  for (const at of [snapshot?.mergedAt, snapshot?.closedAt, snapshot?.updatedAt]) {
    const time = Date.parse(at ?? "");
    if (!Number.isNaN(time)) return time;
  }
  return Date.parse(thread.updatedAt);
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

function dayLabel(time: number, now: number): string {
  const date = new Date(time);
  const today = new Date(now);
  // Rounded, as a day is 23 or 25 hours long where the clocks change.
  const daysAgo = Math.round((startOfDay(today) - startOfDay(date)) / 86_400_000);
  if (daysAgo <= 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  if (daysAgo < 7) return date.toLocaleDateString("en-US", { weekday: "long" });
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

export interface SprintPullRequestSection {
  /** "open", or the day's start: a fold keeps to its day as "Today" becomes "Yesterday". */
  readonly key: string;
  readonly label: string;
  readonly rows: ReadonlyArray<SprintPullRequest>;
}

export function sprintPullRequestSections(
  rows: ReadonlyArray<SprintPullRequest>,
  filter: SprintPullRequestFilter,
  now: number,
): ReadonlyArray<SprintPullRequestSection> {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((row) => {
    if (filter.statuses.length > 0 && !filter.statuses.includes(statusOf(row))) return false;
    if (filter.areas.length > 0 && !areasOf(row).some((area) => filter.areas.includes(area))) {
      return false;
    }
    const text = `#${row.number} ${row.title ?? ""} ${row.thread.title}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const sections = new Map<string, { label: string; rows: SprintPullRequest[] }>();
  const open = shown.filter((row) => statusOf(row) === "open");
  if (open.length > 0) sections.set("open", { label: "Open", rows: open });
  const finished = shown
    .filter((row) => statusOf(row) !== "open")
    .map((row) => ({ row, time: finishedAt(row) }))
    .sort((left, right) => right.time - left.time);
  for (const { row, time } of finished) {
    const key = String(startOfDay(new Date(time)));
    const section = sections.get(key);
    if (section === undefined) sections.set(key, { label: dayLabel(time, now), rows: [row] });
    else section.rows.push(row);
  }
  return [...sections].map(([key, section]) => ({ key, ...section }));
}
