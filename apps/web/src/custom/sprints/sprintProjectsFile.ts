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

const INTRO =
  "The projects this sprint touches besides the one it is based in, one per line: title, id and path.";
const NONE = "None.";
const LINE_BREAK = /\r?\n/;
const BULLET = /^[-*+]\s+/;
/** A project's line as T3 Code writes it, or with the title, id and path the file's own sentence
    asks for, as sprints wrote before their rules showed the format. Nothing looser counts: a rule
    that mentions a project reads much like a line for it, and removing a project deletes its line. */
const PROJECT_LINES = [
  /^[-*+]\s+(.+?) \(id `([^`]+)`, at `([^`]+)`\)/,
  /^[-*+]\s+([^,]+), ((?:\w+:)?[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}), ((?:[/~]|[A-Za-z]:\\).*?)(?= \(|: |$)/,
];
/** What ends a bullet's wrapped text without a blank line: another bullet, a heading or a block. */
const BLOCK_START = /^(?:[-*+]\s|\d+[.)]\s|#{1,6}\s|>|<|`{3}|~{3}|(?:[-*_]\s*){3,}$)/;

function projectLine(project: SprintOtherProject): string {
  return `- ${project.title.replace(/\s+/g, " ").trim()} (id \`${project.id}\`, at \`${project.root}\`)`;
}

/** PROJECTS.md as a sprint starts with it. */
export function sprintProjectsFile(projects: ReadonlyArray<SprintOtherProject>): string {
  return `# Other projects

${INTRO}

${projects.length === 0 ? NONE : projects.map(projectLine).join("\n")}
`;
}

interface ProjectEntry {
  readonly project: SprintOtherProject;
  /** Its lines, `end` excluded: the bullet, its wrapped text and what is indented under it. */
  readonly start: number;
  readonly end: number;
}

function projectEntries(lines: ReadonlyArray<string>): ProjectEntry[] {
  return lines.flatMap((line, start) => {
    const [, title, id, root] =
      PROJECT_LINES.map((pattern) => pattern.exec(line)).find((match) => match !== null) ?? [];
    if (title === undefined || id === undefined || root === undefined) return [];
    let end = start + 1;
    for (let at = end; at < lines.length; at++) {
      const next = lines[at] ?? "";
      if (next.trim() === "") continue;
      const wrapped = at === end && !BLOCK_START.test(next);
      if (!/^\s/.test(next) && !wrapped) break;
      end = at + 1;
    }
    return [{ project: { id, title, root }, start, end }];
  });
}

/** The projects `text` lists, in order, each once. */
export function listedSprintProjects(text: string): SprintOtherProject[] {
  const byId = new Map<string, SprintOtherProject>();
  for (const { project } of projectEntries(text.split(LINE_BREAK))) {
    if (!byId.has(project.id)) byId.set(project.id, project);
  }
  return [...byId.values()];
}

/** Where an empty list says so, or -1: straight under T3 Code's own sentence, since "None."
    anywhere else is somebody's note. */
function emptyListLine(lines: ReadonlyArray<string>): number {
  return lines.findIndex(
    (line, at) => line === NONE && lines[at - 1] === "" && lines[at - 2] === INTRO,
  );
}

function edited(text: string, edit: (lines: string[]) => void): string {
  const lines = text.split(LINE_BREAK);
  edit(lines);
  return lines.join(text.includes("\r\n") ? "\r\n" : "\n");
}

/** PROJECTS.md with `project` on a line of its own, after the last one listed. */
export function withSprintProject(text: string, project: SprintOtherProject): string {
  if (text.trim() === "") return sprintProjectsFile([project]);
  return edited(text, (lines) => {
    const entries = projectEntries(lines);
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

/** PROJECTS.md without the project's lines: its bullet and the notes on and under it. */
export function withoutSprintProject(text: string, projectId: string): string {
  return edited(text, (lines) => {
    const entries = projectEntries(lines).filter((entry) => entry.project.id === projectId);
    for (const entry of entries.toReversed()) lines.splice(entry.start, entry.end - entry.start);
    const first = entries[0];
    if (first === undefined) return;
    const below = lines.slice(first.start);
    const heading = below.findIndex((line) => line.startsWith("#"));
    const list = heading === -1 ? below : below.slice(0, heading);
    if (!list.some((line) => BULLET.test(line))) {
      lines.splice(first.start, 0, NONE);
      // Adding a project later must find it again.
      if (emptyListLine(lines) !== first.start) lines.splice(first.start, 1);
    }
  });
}
