/**
 * What a sprint's Pull requests tab lists, narrowed and grouped — see
 * `.fork/customizations.yaml#fork-sprints`. Open ones first, what needs fixing or merging on top,
 * then the finished ones under the day they merged or closed.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import type { SprintPullRequest } from "./forkSprintPullRequests.ts";
import { THREAD_PULL_REQUEST_STAGE_LABELS } from "./forkThreadRowLiveState.ts";

const SPRINT_PULL_REQUEST_STATUSES = [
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

/** What a sprint's Pull requests tab is searched and narrowed to, and its folded sections. For the
    session only, so a filter never hides PRs after a restart. */
export interface SprintPullRequestsView extends SprintPullRequestFilter {
  readonly folded: ReadonlyArray<string>;
}

/** Clearing writes this, so the folded sections stay folded. */
export const EMPTY_SPRINT_PULL_REQUEST_FILTER: SprintPullRequestFilter = {
  query: "",
  statuses: [],
  areas: [],
};

export const EMPTY_SPRINT_PULL_REQUESTS_VIEW: SprintPullRequestsView = {
  ...EMPTY_SPRINT_PULL_REQUEST_FILTER,
  folded: [],
};

export function toggleSprintPullRequestValue<T>(
  list: ReadonlyArray<T>,
  value: T,
): ReadonlyArray<T> {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** The menu offers the areas most PRs are in, not every one-off scope. */
const AREA_LIMIT = 4;

const CONVENTIONAL_TITLE =
  /^(?:feat|fix|chore|test|style|docs|refactor|perf|build|ci|(revert))(?:\(([^)]+)\))?!?:\s*(?=\S)/i;

const AREA_LABELS = new Map([
  ["api", "API"],
  ["ci", "CI"],
  ["ios", "iOS"],
  ["ui", "UI"],
]);

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const sprintPullRequestAreaLabel = (area: string) => AREA_LABELS.get(area) ?? capitalized(area);

/** The title without its conventional-commit prefix, except that a revert still says so; a plain
    first word gets its capital back (`no3y` and `iOS` keep their own case). */
export function sprintPullRequestTitle(row: SprintPullRequest): string {
  if (row.title === null) return `Pull request #${row.number}`;
  const prefix = CONVENTIONAL_TITLE.exec(row.title);
  if (prefix === null) return row.title;
  const title = row.title.slice(prefix[0].length);
  if (prefix[1] !== undefined) return `Revert: ${title}`;
  return /^[a-z]+(?![\w./:(-])/.test(title) ? capitalized(title) : title;
}

/** The scopes of a conventional-commit title: `feat(web,mobile): …` is in web and mobile. */
function areasOf(row: SprintPullRequest): ReadonlyArray<string> {
  const scopes =
    CONVENTIONAL_TITLE.exec(row.title ?? "")?.[2]
      ?.toLowerCase()
      .split(",") ?? [];
  return scopes.map((scope) => scope.trim()).filter((scope) => scope !== "");
}

/** The areas the filter offers, most PRs first; a picked one stays offered. */
function sprintPullRequestAreas(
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

export function sprintPullRequestFilters(
  rows: ReadonlyArray<SprintPullRequest>,
  view: SprintPullRequestFilter,
  update: (patch: Partial<SprintPullRequestFilter>) => void,
) {
  return {
    filtered: view.statuses.length > 0 || view.areas.length > 0,
    onClear: () => update({ statuses: [], areas: [] }),
    groups: [
      {
        label: "Status",
        options: SPRINT_PULL_REQUEST_STATUSES.map(({ key, label }) => ({
          key,
          label,
          checked: view.statuses.includes(key),
          onToggle: () => update({ statuses: toggleSprintPullRequestValue(view.statuses, key) }),
        })),
      },
      {
        label: "Area",
        options: sprintPullRequestAreas(rows, view.areas).map((area) => ({
          key: area,
          label: sprintPullRequestAreaLabel(area),
          checked: view.areas.includes(area),
          onToggle: () => update({ areas: toggleSprintPullRequestValue(view.areas, area) }),
        })),
      },
    ],
  };
}

/** Null until the host has synced it, as it may have merged. */
function statusOf(row: SprintPullRequest): SprintPullRequestStatus | null {
  if (row.snapshot === null) return null;
  return row.stage === "merged" || row.stage === "closed" ? row.stage : "open";
}

const CONFLICTS = "Conflicts";
const CHANGES_REQUESTED = "Changes requested";

/** What an open PR waits on. `onChip` when the PR chip shows it (a draft's glyph, the CI dot);
    conflicts and requested changes it does not. */
export function sprintPullRequestWaitsOn(
  row: SprintPullRequest,
): { readonly label: string; readonly onChip: boolean; readonly failed: boolean } | null {
  const { snapshot, stage } = row;
  if (statusOf(row) !== "open") return null;
  if (stage !== "draft" && stage !== "checks-failing" && snapshot?.mergeability === "conflicting") {
    return { label: CONFLICTS, onChip: false, failed: true };
  }
  if (stage !== null) {
    return { label: THREAD_PULL_REQUEST_STAGE_LABELS[stage], onChip: true, failed: false };
  }
  return snapshot?.reviewDecision === "changes-requested"
    ? { label: CHANGES_REQUESTED, onChip: false, failed: false }
    : null;
}

/** Open PRs by what they wait on: what someone has to fix, then what can merge. */
const OPEN_ORDER: ReadonlyArray<string | undefined> = [
  THREAD_PULL_REQUEST_STAGE_LABELS["checks-failing"],
  CONFLICTS,
  CHANGES_REQUESTED,
  THREAD_PULL_REQUEST_STAGE_LABELS.ready,
  THREAD_PULL_REQUEST_STAGE_LABELS["checks-running"],
  undefined,
  THREAD_PULL_REQUEST_STAGE_LABELS.draft,
];

const openRank = (row: SprintPullRequest) =>
  OPEN_ORDER.indexOf(sprintPullRequestWaitsOn(row)?.label);

function finishedAt(row: SprintPullRequest): number {
  const { snapshot, thread } = row;
  for (const at of [
    snapshot?.mergedAt,
    snapshot?.closedAt,
    snapshot?.updatedAt,
    thread.updatedAt,
  ]) {
    const time = Date.parse(at ?? "");
    if (!Number.isNaN(time)) return time;
  }
  return Number.NEGATIVE_INFINITY;
}

// oxlint-disable-next-line effecttsgo/global-date -- Group by the device’s local calendar, including 23- and 25-hour days.
const localDate = (time: number) => new Date(time);
const startOfDay = (time: number) => localDate(time).setHours(0, 0, 0, 0);

function dayLabel(day: number, now: number): string {
  // Rounded, as a day is 23 or 25 hours long where the clocks change.
  const daysAgo = Math.round((startOfDay(now) - day) / 86_400_000);
  if (daysAgo <= 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  const date = localDate(day);
  if (daysAgo < 7) return date.toLocaleDateString("en-US", { weekday: "long" });
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === localDate(now).getFullYear() ? {} : { year: "numeric" }),
  });
}

export interface SprintPullRequestSection {
  /** "open", "unsynced", or the day's start: a fold keeps to its day as "Today" becomes "Yesterday". */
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
    const status = statusOf(row);
    if (filter.statuses.length > 0 && (status === null || !filter.statuses.includes(status))) {
      return false;
    }
    if (filter.areas.length > 0 && !areasOf(row).some((area) => filter.areas.includes(area))) {
      return false;
    }
    const text = `#${row.number} ${row.title ?? ""} ${row.thread.title}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const sections = new Map<string, { label: string; rows: SprintPullRequest[] }>();
  const open = shown
    .filter((row) => statusOf(row) === "open")
    .sort((left, right) => openRank(left) - openRank(right));
  if (open.length > 0) sections.set("open", { label: "Open", rows: open });
  const unsynced = shown.filter((row) => statusOf(row) === null);
  if (unsynced.length > 0) sections.set("unsynced", { label: "No status yet", rows: unsynced });
  const finished = shown
    .filter((row) => statusOf(row) === "merged" || statusOf(row) === "closed")
    .map((row) => ({ row, time: finishedAt(row) }))
    .sort((left, right) => right.time - left.time);
  for (const { row, time } of finished) {
    const day = Number.isFinite(time) ? startOfDay(time) : null;
    const key = day === null ? "undated" : String(day);
    const section = sections.get(key);
    if (section === undefined)
      sections.set(key, { label: day === null ? "Unknown date" : dayLabel(day, now), rows: [row] });
    else section.rows.push(row);
  }
  return [...sections].map(([key, section]) => ({ key, ...section }));
}
