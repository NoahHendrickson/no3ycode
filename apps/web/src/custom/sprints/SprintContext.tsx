/**
 * A sprint's Context tab — see `.fork/customizations.yaml#fork-sprints`. One list of what the
 * project works from: its goal, instructions and memory, then its library, `context/` in the
 * sprint's folder (the owner's files and what its threads saved). Each opens in place, with a way
 * back. Removing a library file is a request to the sprint; the server has no delete call.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ProjectListEntriesResult } from "@t3tools/contracts/project";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { FORK_BOT_CREW_FILE } from "@t3tools/shared/forkBotTags";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { type ReactElement, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { useFilesystemReadAccess } from "~/state/filesystem";
import { projectEnvironment } from "~/state/projects";
import { revisionedQuery } from "@t3tools/client-runtime/state/revisionedQuery";
import { SPRINT_MEMORY_FILE, SPRINT_PLAN_FILE } from "@t3tools/client-runtime/fork-sprint-threads";

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "../icons/lucide-hugeicons";
import { SPRINT_CONTEXT_DIRECTORY } from "@t3tools/client-runtime/fork-sprint-files";
import { NoSprintFileAccess, SprintFileEditor, useSprintFile } from "./SprintFileEditor";
import { GOAL_LENS, SprintGoal } from "./SprintGoal";
import { useAddSprintContext } from "./useAddSprintContext";
import { useSprintReadKey } from "./useSprintReadKey";

const NO_LIST = Atom.make(AsyncResult.initial<ProjectListEntriesResult, never>(false)).pipe(
  Atom.withLabel("sprint-context:none"),
);

/** The sprint's own markdown files under the goal. */
const CONTEXT_FILES = [
  {
    id: "instructions",
    // CREW.md: the server adds it to each launched thread's first message, and CLAUDE.md imports it.
    path: FORK_BOT_CREW_FILE,
    label: "Instructions",
    description:
      "Your standing instructions. The project follows them, and every thread it starts gets them in its first message.",
    placeholder: "For example: Keep every change behind a flag.",
    announceEdits: true,
  },
  {
    id: "memory",
    path: SPRINT_MEMORY_FILE,
    label: "Memory",
    description:
      "What every thread should know: decisions, constraints, gotchas. Threads read it when they start and add to it.",
    placeholder: undefined,
    // The turn hook shows MEMORY.md whenever it changed, whoever changed it.
    announceEdits: false,
  },
] as const;

/** What an open item shows: its name over its editor. */
interface OpenContext {
  readonly title: string;
  readonly body: ReactElement;
}

export function SprintContext(props: {
  readonly sprintRef: ScopedThreadRef;
  readonly folder: string;
}) {
  const [open, setOpen] = useState<OpenContext | null>(null);
  if (open === null) return <SprintContextList {...props} onOpen={setOpen} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 px-2 pt-2">
        <Button type="button" variant="ghost" size="xs" onClick={() => setOpen(null)}>
          <ChevronLeftIcon />
          Context
        </Button>
        <span className="min-w-0 truncate text-sm text-foreground">{open.title}</span>
      </div>
      {open.body}
    </div>
  );
}

function SprintContextList(props: {
  readonly sprintRef: ScopedThreadRef;
  readonly folder: string;
  readonly onOpen: (open: OpenContext) => void;
}) {
  const { sprintRef, folder, onOpen } = props;
  const { environmentId } = sprintRef;
  const { canReadFiles } = useFilesystemReadAccess(environmentId);
  const addContext = useAddSprintContext();
  const fileInput = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const readKey = useSprintReadKey(sprintRef);
  const goal = useSprintFile(sprintRef, folder, SPRINT_PLAN_FILE, GOAL_LENS);
  // Bumped after each add, so the list reads the folder again past the query's cache.
  const [revision, setRevision] = useState(0);
  const query = canReadFiles
    ? projectEnvironment.listEntries({
        environmentId,
        input: { cwd: folder, directoryPath: SPRINT_CONTEXT_DIRECTORY },
      })
    : NO_LIST;
  const result = useAtomValue(revisionedQuery(query, readKey(revision)));
  // A sprint gets the folder with its first file, and a missing folder fails like any other read.
  const files = AsyncResult.isSuccess(result)
    ? result.value.entries
        .filter((entry) => entry.kind === "file")
        .map((entry) => entry.path.split("/").pop() ?? entry.path)
        .toSorted((left, right) => left.localeCompare(right))
    : [];

  const add = async (list: FileList | null) => {
    if (list === null || list.length === 0) return;
    setAdding(true);
    await addContext({ environmentId, cwd: folder, folder: "" }, Array.from(list));
    setAdding(false);
    setRevision((current) => current + 1);
  };

  const goalLine = goal.unreadable
    ? "Could not read the goal."
    : goal.disk === null
      ? ""
      : goal.disk === ""
        ? "No goal yet."
        : goal.disk;

  if (!canReadFiles) return <NoSprintFileAccess />;
  return (
    <div
      data-fork-sprint-context=""
      className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        void add(event.dataTransfer.files);
      }}
    >
      <ul className="-mx-1.5 flex flex-col">
        <ContextRow
          title="Goal"
          detail={goalLine}
          onOpen={() =>
            onOpen({ title: "Goal", body: <SprintGoal sprintRef={sprintRef} folder={folder} /> })
          }
          testId="sprint-context-goal"
        />
        {CONTEXT_FILES.map((file) => (
          <ContextRow
            key={file.id}
            title={file.label}
            detail={file.description}
            onOpen={() =>
              onOpen({
                title: file.label,
                body: (
                  <SprintFileEditor
                    sprintRef={sprintRef}
                    folder={folder}
                    relativePath={file.path}
                    description={file.description}
                    placeholder={file.placeholder}
                    announceEdits={file.announceEdits}
                    markdown
                  />
                ),
              })
            }
            testId={`sprint-context-${file.id}`}
          />
        ))}
      </ul>
      <div className="mt-4 flex items-center gap-2">
        <h3 className="min-w-0 flex-1 text-sm text-foreground">Library</h3>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={adding}
          onClick={() => fileInput.current?.click()}
          data-testid="sprint-context-add"
        >
          <PlusIcon />
          Add files
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void add(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Specs, notes, code, images or PDFs the project should know, and what its threads saved. Drop
        files here.
      </p>
      {files.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No files yet.</p>
      ) : (
        <ul className="-mx-1.5 mt-2 flex flex-col">
          {files.map((file) => (
            <li key={file}>
              <button
                type="button"
                className="w-full truncate rounded-md px-1.5 py-1 text-left text-sm text-foreground hover:bg-accent"
                onClick={() =>
                  onOpen({
                    title: file,
                    body: (
                      <SprintFileEditor
                        sprintRef={sprintRef}
                        folder={folder}
                        relativePath={`${SPRINT_CONTEXT_DIRECTORY}/${file}`}
                        description="In the project's library. The project and its threads read it when the work touches it."
                        announceEdits={false}
                      />
                    ),
                  })
                }
              >
                {file}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Goal, Instructions or Memory: its name, and under it a line or two of what it holds. */
function ContextRow(props: {
  readonly title: string;
  readonly detail: string;
  readonly onOpen: () => void;
  readonly testId: string;
}) {
  return (
    <li>
      <button
        type="button"
        className="flex w-full min-w-0 flex-col gap-0.5 rounded-md px-1.5 py-1.5 text-left hover:bg-accent"
        onClick={props.onOpen}
        data-testid={props.testId}
      >
        <span className="flex items-center gap-2 text-sm text-foreground">
          <span className="min-w-0 flex-1 truncate">{props.title}</span>
          <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </span>
        <span className="line-clamp-2 text-xs text-muted-foreground">{props.detail}</span>
      </button>
    </li>
  );
}
