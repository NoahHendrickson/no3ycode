/**
 * PROJECTS.md, the other projects a sprint touches — see `.fork/customizations.yaml#fork-sprints`.
 * T3 Code seeds it, the sprint and its owner write in it, and the settings add and remove one
 * project's lines, so every other line stays as it was written.
 */

/** CLAUDE.md imports it. */
export const SPRINT_PROJECTS_FILE = "PROJECTS.md";

export interface SprintOtherProject {
  readonly id: string;
  readonly title: string;
  readonly root: string;
}

const NONE = "None.";
const LINE_BREAK = /\r?\n/;
const BULLET = /^[-*+]\s+/;
/** A project's line as T3 Code writes it; what follows it is a note the sprint or owner added. */
const PROJECT_LINE = /^[-*+]\s+(.+?) \(id `([^`]+)`, at `([^`]+)`\)/;

function projectLine(project: SprintOtherProject): string {
  return `- ${project.title.replace(/\s+/g, " ").trim()} (id \`${project.id}\`, at \`${project.root}\`)`;
}

/** PROJECTS.md as a sprint starts with it. */
export function sprintProjectsFile(projects: ReadonlyArray<SprintOtherProject>): string {
  return `# Other projects

The projects this sprint touches besides the one it is based in, one per line: title, id and path.

${projects.length === 0 ? NONE : projects.map(projectLine).join("\n")}
`;
}

/** Whether `text` holds `value` whole, not as the start or end of a longer id or path. */
function names(text: string, value: string): boolean {
  for (let at = text.indexOf(value); at !== -1; at = text.indexOf(value, at + 1)) {
    const before = text[at - 1] ?? "";
    if (!/[\w./~-]/.test(before) && !/^(?:[\w-]|[./]\w)/.test(text.slice(at + value.length))) {
      return true;
    }
  }
  return false;
}

/** The project a bullet written by hand is for: one it gives the id of, or one it opens with the
    title or path of and gives the path of. Prose that only mentions a path is not its line. */
function handWrittenProject(
  line: string,
  known: ReadonlyArray<SprintOtherProject>,
): SprintOtherProject | undefined {
  const text = line.replace(BULLET, "").replace(/^[*_`[]+/, "");
  return (
    known.find((project) => names(text, project.id)) ??
    known.find(
      (project) =>
        names(text, project.root) &&
        (text.startsWith(project.root) ||
          text.toLowerCase().startsWith(project.title.toLowerCase())),
    )
  );
}

interface ProjectEntry {
  readonly project: SprintOtherProject;
  /** Its lines, `end` excluded: the bullet and what is indented under it. */
  readonly start: number;
  readonly end: number;
}

function projectEntries(
  lines: ReadonlyArray<string>,
  known: ReadonlyArray<SprintOtherProject>,
): ProjectEntry[] {
  return lines.flatMap((line, start) => {
    if (!BULLET.test(line)) return [];
    const written = PROJECT_LINE.exec(line);
    const project =
      written === null
        ? handWrittenProject(line, known)
        : { title: written[1] ?? "", id: written[2] ?? "", root: written[3] ?? "" };
    if (project === undefined) return [];
    let end = start + 1;
    for (let at = end; at < lines.length && /^(?:\s|$)/.test(lines[at] ?? ""); at++) {
      if (lines[at]?.trim() !== "") end = at + 1;
    }
    return [{ project, start, end }];
  });
}

/** The projects `text` lists, in order, each once. `known` are the machine's projects, which a line
    written by hand is matched to. */
export function listedSprintProjects(
  text: string,
  known: ReadonlyArray<SprintOtherProject> = [],
): SprintOtherProject[] {
  const byId = new Map<string, SprintOtherProject>();
  for (const { project } of projectEntries(text.split(LINE_BREAK), known)) {
    if (!byId.has(project.id)) byId.set(project.id, project);
  }
  return [...byId.values()];
}

/** Where an empty list says so, or -1: on its own under the title, since "None." further down, or
    ending a paragraph, is somebody's note. */
function emptyListLine(lines: ReadonlyArray<string>): number {
  const at = lines.findIndex((line) => line === NONE || line.startsWith("##"));
  return lines[at] === NONE && (lines[at - 1] ?? "").trim() === "" ? at : -1;
}

function edited(text: string, edit: (lines: string[]) => void): string {
  const lines = text.split(LINE_BREAK);
  edit(lines);
  return lines.join(text.includes("\r\n") ? "\r\n" : "\n");
}

/** PROJECTS.md with `project` on a line of its own, after the last one listed. */
export function withSprintProject(
  text: string,
  project: SprintOtherProject,
  known: ReadonlyArray<SprintOtherProject>,
): string {
  if (text.trim() === "") return sprintProjectsFile([project]);
  return edited(text, (lines) => {
    const entries = projectEntries(lines, known);
    if (entries.some((entry) => entry.project.id === project.id)) return;
    const line = projectLine(project);
    const last = entries.at(-1);
    const none = emptyListLine(lines);
    if (last !== undefined) lines.splice(last.end, 0, line);
    else if (none !== -1) lines.splice(none, 1, line);
    else {
      const end = lines.findLastIndex((candidate) => candidate.trim() !== "") + 1;
      lines.splice(end, lines.length - end, "", line, "");
    }
  });
}

/** PROJECTS.md without the project's lines: its bullet and the notes indented under it. */
export function withoutSprintProject(
  text: string,
  projectId: string,
  known: ReadonlyArray<SprintOtherProject>,
): string {
  return edited(text, (lines) => {
    const entries = projectEntries(lines, known).filter((entry) => entry.project.id === projectId);
    for (const entry of entries.toReversed()) lines.splice(entry.start, entry.end - entry.start);
    const first = entries[0];
    if (first !== undefined && !lines.some((line) => BULLET.test(line))) {
      lines.splice(first.start, 0, NONE);
      // Adding a project later must find it again.
      if (emptyListLine(lines) !== first.start) lines.splice(first.start, 1);
    }
  });
}
