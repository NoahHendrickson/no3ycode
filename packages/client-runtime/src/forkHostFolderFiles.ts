/**
 * Reading and writing files in a sprint's folder on its host — see
 * `.fork/customizations.yaml#fork-sprint-rules-refresh`. Failures are never toasted. Shared by the
 * Mac and iOS, each with its own registry and project atoms.
 */
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import * as DateTime from "effect/DateTime";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { sprintOwnerEditMarker } from "./forkSprintThreads.ts";
import { type AtomCommand, executeAtomQuery, runAtomCommand } from "./state/runtime.ts";

/** A folder on its machine. */
export interface HostFolder {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
}

interface FileRequest<I> {
  readonly environmentId: EnvironmentId;
  readonly input: { readonly cwd: string; readonly relativePath: string } & I;
}

/** The app's registry and its `projectEnvironment`. */
export interface HostFolderAccess<ReadError, WriteResult, WriteError> {
  readonly registry: AtomRegistry.AtomRegistry;
  readonly projects: {
    readonly readFile: (
      request: FileRequest<{ readonly allowMissing: true }>,
    ) => Atom.Atom<AsyncResult.AsyncResult<ProjectReadFileResult, ReadError>>;
    readonly writeFile: AtomCommand<
      FileRequest<{ readonly contents: string }>,
      WriteResult,
      WriteError
    >;
  };
}

/** `reportDefect` is off for work nobody asked for. */
export interface HostFolderReporting {
  readonly reportDefect: boolean;
}

const ASKED: HostFolderReporting = { reportDefect: true };

/** Reads one file fresh, past the query's cache; a missing file is a success with `exists: false`. */
export function readHostFolderFile<R, W, E>(
  { registry, projects }: HostFolderAccess<R, W, E>,
  { environmentId, cwd }: HostFolder,
  relativePath: string,
  reporting = ASKED,
) {
  return executeAtomQuery(
    registry,
    projects.readFile({ environmentId, input: { cwd, relativePath, allowMissing: true } }),
    { reportFailure: false, ...reporting, refresh: true },
  );
}

export function writeHostFolderFile<R, W, E>(
  { registry, projects }: HostFolderAccess<R, W, E>,
  { environmentId, cwd }: HostFolder,
  relativePath: string,
  contents: string,
  reporting = ASKED,
) {
  return runAtomCommand(
    registry,
    projects.writeFile,
    { environmentId, input: { cwd, relativePath, contents } },
    { label: projects.writeFile.label, reportFailure: false, ...reporting },
  );
}

/** Writes one of a sprint's files for its owner; with `announce`, the marker its turn hook reads
    has the sprint shown the new text on its next message. Whether the file itself was written. */
export async function writeSprintFile<R, W, E>(
  access: HostFolderAccess<R, W, E>,
  folder: HostFolder,
  relativePath: string,
  contents: string,
  options: { readonly announce: boolean },
): Promise<boolean> {
  const written = await writeHostFolderFile(access, folder, relativePath, contents);
  if (written._tag !== "Success") return false;
  if (options.announce) {
    const now = DateTime.formatIso(DateTime.nowUnsafe());
    await writeHostFolderFile(access, folder, sprintOwnerEditMarker(relativePath), `${now}\n`);
  }
  return true;
}
