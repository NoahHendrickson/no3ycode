/* oxlint-disable t3code/no-untranslated-copy -- test data (fork copy stays English, fork-i18n-catalog) */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { SprintContext } from "./SprintContext";

// The tab's files come from the sprint's folder on its machine; the list and navigation are what
// this covers, so the reads and editors stand in.
vi.mock(import("~/state/filesystem"), async (original) => ({
  ...(await original()),
  useFilesystemReadAccess: () => ({ canReadFiles: true }) as never,
}));
vi.mock(import("~/state/projects"), async (original) => {
  const actual = await original();
  const listing = Atom.make(
    AsyncResult.success({
      entries: [{ kind: "file", path: "context/spec.md" }],
      truncated: false,
    }),
  );
  return {
    ...actual,
    projectEnvironment: { ...actual.projectEnvironment, listEntries: () => listing as never },
  };
});
vi.mock(import("@t3tools/client-runtime/state/revisionedQuery"), () => ({
  revisionedQuery: ((query: unknown) => query) as never,
}));
vi.mock(import("./useSprintReadKey"), () => ({ useSprintReadKey: () => () => "read" }));
vi.mock(import("./useAddSprintContext"), () => ({ useAddSprintContext: () => async () => 0 }));
vi.mock(import("./SprintGoal"), () => ({
  GOAL_LENS: { read: (plan: string) => plan, write: (_plan: string, goal: string) => goal },
  SprintGoal: () => <p data-testid="goal-editor">goal editor</p>,
}));
vi.mock(import("./SprintFileEditor"), () => ({
  NoSprintFileAccess: () => <></>,
  SprintFileEditor: (props: { readonly relativePath: string }) => (
    <p data-testid="file-editor">{props.relativePath}</p>
  ),
  useSprintFile: () => ({ unreadable: false, disk: "Ship the Context tab" }) as never,
}));

const SPRINT = scopeThreadRef(EnvironmentId.make("context-test"), ThreadId.make("sprint"));

it("lists the goal, instructions, memory and library, and opens each with a way back", async () => {
  await using screen = await render(<SprintContext sprintRef={SPRINT} folder="/sprint" />, {
    router: false,
  });
  await expect
    .poll(() => screen.getByTestId("sprint-context-goal").element().textContent)
    .toContain("Ship the Context tab");
  await expect.element(screen.getByText("spec.md")).toBeVisible();

  await screen.getByTestId("sprint-context-instructions").click();
  await expect.poll(() => screen.getByTestId("file-editor").element().textContent).toBe("CREW.md");
  await screen.getByRole("button", { name: "Context" }).click();

  await screen.getByTestId("sprint-context-goal").click();
  await expect.element(screen.getByTestId("goal-editor")).toBeVisible();
  await screen.getByRole("button", { name: "Context" }).click();

  await screen.getByText("spec.md").click();
  await expect
    .poll(() => screen.getByTestId("file-editor").element().textContent)
    .toBe("context/spec.md");
  await screen.getByRole("button", { name: "Context" }).click();
  await expect.element(screen.getByTestId("sprint-context-memory")).toBeVisible();
});
