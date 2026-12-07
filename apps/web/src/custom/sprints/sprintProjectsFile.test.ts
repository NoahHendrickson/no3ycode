import { describe, expect, it } from "vite-plus/test";

import {
  listedSprintProjects,
  sprintProjectsFile,
  withoutSprintProject,
  withSprintProject,
} from "./sprintProjectsFile";

const docs = { id: "project-docs", title: "docs (v2)", root: "/code/docs" };
const api = { id: "project-api", title: "API", root: "/code/api" };
const site = { id: "project-site", title: "site", root: "/code/site" };
const known = [docs, api, site];

/** A file the sprint and its owner have written in. */
const BY_HAND = `# Other projects

Ask before touching the API.

- docs (v2) (id \`project-docs\`, at \`/code/docs\`): only the guides
  - Deploys on merge.

* **Site**: /code/site, the marketing pages
- Never push to /code/api directly.
- Old site (id \`project-gone\`, at \`/code/old\`)

## Notes

Release order: docs, then site.
`;

describe("PROJECTS.md", () => {
  it("lists what it was seeded with, and fills and empties its list", () => {
    expect(listedSprintProjects(sprintProjectsFile([docs, api]))).toEqual([docs, api]);
    const empty = sprintProjectsFile([]);
    expect(listedSprintProjects(empty)).toEqual([]);
    const one = withSprintProject(empty, docs, known);
    expect(one).toBe(sprintProjectsFile([docs]));
    const two = withSprintProject(one, api, known);
    expect(two).toBe(sprintProjectsFile([docs, api]));
    expect(withSprintProject(two, api, known)).toBe(two);
    expect(withoutSprintProject(two, docs.id, known)).toBe(sprintProjectsFile([api]));
    expect(withoutSprintProject(one, docs.id, known)).toBe(empty);
    expect(withSprintProject("", docs, known)).toBe(one);
  });

  it("reads lines written by hand, and not prose that mentions a path", () => {
    expect(listedSprintProjects(BY_HAND, known).map((project) => project.id)).toEqual([
      "project-docs",
      "project-site",
      "project-gone",
    ]);
    // A longer path or id is another folder.
    expect(listedSprintProjects("- API at /code/api-v2\n- project-api-v2", known)).toEqual([]);
    expect(listedSprintProjects("- the server, project-api", known)).toEqual([api]);
  });

  it("changes only the project's own lines in a file edited by hand", () => {
    expect(withSprintProject(BY_HAND, api, known)).toBe(
      BY_HAND.replace(
        "at `/code/old`)\n",
        "at `/code/old`)\n- API (id `project-api`, at `/code/api`)\n",
      ),
    );
    expect(withoutSprintProject(BY_HAND, "project-gone", known)).toBe(
      BY_HAND.replace("- Old site (id `project-gone`, at `/code/old`)\n", ""),
    );
    expect(withoutSprintProject(BY_HAND, site.id, known)).toBe(
      BY_HAND.replace("* **Site**: /code/site, the marketing pages\n", ""),
    );
    // The notes under a project are about it, so they go with it.
    expect(withoutSprintProject(BY_HAND, docs.id, known)).toBe(
      BY_HAND.replace(/- docs.*\n.*merge\.\n/, ""),
    );
    // "None." in somebody's note is not the empty list.
    const noted = `${sprintProjectsFile([docs])}  Blockers:\n  None.\n\n## Open questions\n\nNone.\n`;
    expect(withSprintProject(noted, api, known)).toContain("  Blockers:\n  None.\n- API");
    expect(withSprintProject("# Other projects\n\nBlockers:\n\nNone.\n", api, known)).toContain(
      "None.\n\n- API",
    );
    // No list to add to: the line goes last. Windows line endings stay.
    expect(withSprintProject("Just notes.\r\n", api, known)).toBe(
      "Just notes.\r\n\r\n- API (id `project-api`, at `/code/api`)\r\n",
    );
  });
});
