import { describe, expect, it } from "vite-plus/test";

import {
  listedSprintProjects,
  sprintProjectsFile,
  withoutSprintProject,
  withSprintProject,
} from "./sprintProjectsFile";

const docs = { id: "project-docs", title: "docs (v2)", root: "/code/docs" };
const api = { id: "project-api", title: "API", root: "/code/api" };
const site = {
  id: "24391eb6-16e4-4a3a-8bb8-6d3789427e4b",
  title: "site",
  root: "/code/site",
};

/** A file the sprint and its owner have written in. */
const BY_HAND = `# Other projects

Ask before touching the API.

- docs (v2) (id \`project-docs\`, at \`/code/docs\`): only the guides
that wrap here.
  - Deploys on merge.

* site, 24391eb6-16e4-4a3a-8bb8-6d3789427e4b, /code/site (default branch main)
- API changes in /code/api need a review, as project-docs does.
- Old site (id \`project-gone\`, at \`/code/old\`)

## Notes

Release order: docs, then site.
`;

describe("PROJECTS.md", () => {
  it("lists what it was seeded with, and fills and empties its list", () => {
    expect(listedSprintProjects(sprintProjectsFile([docs, api]))).toEqual([docs, api]);
    const empty = sprintProjectsFile([]);
    expect(listedSprintProjects(empty)).toEqual([]);
    const one = withSprintProject(empty, docs);
    expect(one).toBe(sprintProjectsFile([docs]));
    const two = withSprintProject(one, api);
    expect(two).toBe(sprintProjectsFile([docs, api]));
    expect(withSprintProject(two, api)).toBe(two);
    expect(withoutSprintProject(two, docs.id)).toBe(sprintProjectsFile([api]));
    expect(withoutSprintProject(one, docs.id)).toBe(empty);
    expect(withSprintProject("", docs)).toBe(one);
  });

  it("reads its own format and plain title, id and path lines, and not prose about a project", () => {
    expect(listedSprintProjects(BY_HAND)).toEqual([
      docs,
      site,
      { id: "project-gone", title: "Old site", root: "/code/old" },
    ]);
  });

  it("changes only the project's own lines in a file edited by hand", () => {
    expect(withSprintProject(BY_HAND, api)).toBe(
      BY_HAND.replace(
        "at `/code/old`)\n",
        "at `/code/old`)\n- API (id `project-api`, at `/code/api`)\n",
      ),
    );
    expect(withoutSprintProject(BY_HAND, "project-gone")).toBe(
      BY_HAND.replace("- Old site (id `project-gone`, at `/code/old`)\n", ""),
    );
    expect(withoutSprintProject(BY_HAND, site.id)).toBe(
      BY_HAND.replace(
        "* site, 24391eb6-16e4-4a3a-8bb8-6d3789427e4b, /code/site (default branch main)\n",
        "",
      ),
    );
    // The notes under a project are about it, so they go with it.
    expect(withoutSprintProject(BY_HAND, docs.id)).toBe(
      BY_HAND.replace(/- docs.*\n.*\n.*merge\.\n/, ""),
    );
    // A wrapped note stays whole, and the list stays where it was when a later section has bullets.
    const wrapped = `${sprintProjectsFile([docs])}wraps here\n\n## Notes\n\n- Mine\n`;
    expect(withSprintProject(wrapped, api)).toContain("wraps here\n- API");
    const emptied = withoutSprintProject(wrapped, docs.id);
    expect(emptied).toBe(`${sprintProjectsFile([])}\n## Notes\n\n- Mine\n`);
    // "None." in somebody's note is not the empty list.
    const noted = `${sprintProjectsFile([docs])}  Blockers:\n  None.\n\n## Open questions\n\nNone.\n`;
    expect(withSprintProject(noted, api)).toContain("  Blockers:\n  None.\n- API");
    expect(withSprintProject("# Other projects\n\nBlockers:\n\nNone.\n", api)).toContain(
      "None.\n\n- API",
    );
    // No list to add to: the line goes last. Windows line endings stay.
    expect(withSprintProject("Just notes.\r\n", api)).toBe(
      "Just notes.\r\n\r\n- API (id `project-api`, at `/code/api`)\r\n",
    );
  });
});
