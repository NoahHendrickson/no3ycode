// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/**
 * Fork guard — see `.fork/customizations.yaml#release-upstream-only`.
 *
 * The Release workflow publishes the CLI to npm and cuts GitHub Releases on a
 * 3-hourly cron. It must never fire on this fork. Today it is gated at both
 * entry points (`preflight`, `update_feed`), and every other job inherits the
 * gate by requiring preflight to have succeeded or to have named a tag.
 *
 * That inheritance is the fragile part: an upstream sync that adds a job which
 * does *not* depend on preflight would quietly reopen the path to publishing.
 * So this asserts the property for every job in the file, not just the two
 * that carry the literal condition.
 *
 * Note the gate deliberately does not rely on runner labels. The scheduled runs
 * published nothing before this existed only because they hung forever on
 * Blacksmith labels the fork cannot schedule — an accident of `ci-runners`, not
 * a safeguard.
 */

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

const repoRoot = NodePath.resolve(
  NodeURL.fileURLToPath(new URL(".", import.meta.url)),
  "../../../..",
);

const UPSTREAM_GATE = "github.repository == 'pingdotgg/t3code'";

/** Split a workflow's `jobs:` mapping into one entry per job, keyed by job id. */
const readWorkflowJobs = (workflow: string): ReadonlyArray<{ id: string; body: string }> => {
  const yaml = NodeFS.readFileSync(NodePath.join(repoRoot, ".github/workflows", workflow), "utf8");
  const jobsSection = yaml.slice(yaml.search(/^jobs:$/mu));
  const jobs: Array<{ id: string; body: string }> = [];
  // Job ids sit at exactly two spaces of indent; anything deeper is job body.
  const jobHeader = /^ {2}([A-Za-z_][\w-]*):$/gmu;
  const headers = [...jobsSection.matchAll(jobHeader)];
  for (const [index, header] of headers.entries()) {
    const id = header[1];
    if (id === undefined) continue;
    const start = header.index + header[0].length;
    const end = headers[index + 1]?.index ?? jobsSection.length;
    jobs.push({ id, body: jobsSection.slice(start, end) });
  }
  return jobs;
};

const readReleaseJobs = () => readWorkflowJobs("release.yml");

describe("fork guard: release-upstream-only", () => {
  it("gates both release entry points on the upstream repository", () => {
    const jobs = readReleaseJobs();
    // An env value may branch on the repository too (build_bundle's telemetry
    // channel); only a condition line gates the job.
    const gated = jobs
      .filter((job) =>
        job.body
          .split("\n")
          .some((line) => line.includes(UPSTREAM_GATE) && !/^\s+[A-Z][A-Z0-9_]*:/u.test(line)),
      )
      .map((job) => job.id);
    // update_feed (upstream) also carries the gate, ahead of its own nightly checks.
    expect(gated).toEqual(["preflight", "update_feed"]);
  });

  it("leaves no job able to run without the gate", () => {
    const jobs = readReleaseJobs();
    // A job is safe if it carries the gate itself, or if its own `if:` refuses to run unless a
    // safe job succeeded or preflight named a tag (a skipped preflight has no outputs).
    const safe = new Set<string>();
    const conditionOf = (body: string) =>
      /^ {4}if: (?:\|\n(?:^ {6}.*\n?)+|.*$)/mu.exec(body)?.[0] ?? "";
    for (const _ of jobs) {
      for (const job of jobs) {
        const condition = conditionOf(job.body);
        if (
          condition.includes(UPSTREAM_GATE) ||
          (safe.has("preflight") && condition.includes("needs.preflight.outputs.tag != ''")) ||
          [...safe].some((id) => condition.includes(`needs.${id}.result == 'success'`))
        ) {
          safe.add(job.id);
        }
      }
    }
    expect(jobs.filter((job) => !safe.has(job.id)).map((job) => job.id)).toEqual([]);
  });

  it("gates both macOS preview workflows at their entry jobs", () => {
    // desktop-macos-preview.yml (upstream #8182) builds from a PR label on
    // Blacksmith runners; desktop-macos-preview-publish.yml signs and publishes
    // the bundle to a rolling prerelease from workflow_run and cleans up on
    // pull_request_target. Neither can happen here: the label would queue
    // forever, and the fork has its own release path (fork-desktop-release).
    // build and publish in the trusted half only run after resolve.
    const buildJobs = readWorkflowJobs("desktop-macos-preview.yml");
    expect(
      buildJobs.filter((job) => job.body.includes(UPSTREAM_GATE)).map((job) => job.id),
    ).toEqual(["build"]);
    const publishJobs = readWorkflowJobs("desktop-macos-preview-publish.yml");
    expect(
      publishJobs.filter((job) => job.body.includes(UPSTREAM_GATE)).map((job) => job.id),
    ).toEqual(["resolve", "cleanup"]);
    for (const id of ["build", "publish"]) {
      expect(publishJobs.find((job) => job.id === id)?.body).toContain(
        "needs.resolve.outputs.eligible == 'true'",
      );
    }
  });

  it("reads every job in the workflow", () => {
    // Guards the parser itself: if the indentation convention changes and this
    // finds nothing, the two assertions above would pass vacuously.
    expect(readReleaseJobs().length).toBeGreaterThanOrEqual(9);
  });
});
