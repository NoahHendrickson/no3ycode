/**
 * Writing a sprint's files on its owner's behalf — see `.fork/customizations.yaml#fork-sprints`.
 * A write the sprint should hear about also drops that file's owner-edit marker
 * (sprintOwnerEditMarker), which its turn hook reads on the next message.
 */
import type { AtomRegistry } from "effect/reactivity";

import { type HostFolder, readHostFolderFile, writeHostFolderFile } from "../hostFolderFiles";
import {
  noteForkSprintAnswer,
  type SprintAnswerNote,
} from "@t3tools/client-runtime/fork-sprint-answers";
import { sprintOwnerEditMarker } from "@t3tools/client-runtime/fork-sprint-threads";

const ASKED = { reportDefect: true } as const;

/** Reads one of the sprint's files fresh, past the query's cache. */
export function readSprintFile(
  registry: AtomRegistry.AtomRegistry,
  folder: HostFolder,
  relativePath: string,
) {
  return readHostFolderFile(registry, folder, relativePath, ASKED);
}

/** Writes one of the sprint's files; with `announce`, the sprint is shown its new text on its next
    message. Resolves to whether the file itself was written. */
export async function writeSprintFile(
  registry: AtomRegistry.AtomRegistry,
  folder: HostFolder,
  relativePath: string,
  contents: string,
  options: { readonly announce: boolean },
): Promise<boolean> {
  const write = (path: string, text: string) =>
    writeHostFolderFile(registry, folder, path, text, ASKED);
  const written = await write(relativePath, contents);
  if (written._tag !== "Success") return false;
  if (options.announce)
    await write(sprintOwnerEditMarker(relativePath), `${new Date().toISOString()}\n`);
  return true;
}

/** Notes an answer the owner gave one of the sprint's threads in its ANSWERS.md. */
export function noteSprintAnswer(
  registry: AtomRegistry.AtomRegistry,
  folder: HostFolder,
  note: SprintAnswerNote,
): Promise<void> {
  return noteForkSprintAnswer(
    {
      folder,
      read: (path) => readSprintFile(registry, folder, path),
      write: (path, contents) =>
        writeSprintFile(registry, folder, path, contents, { announce: true }),
    },
    note,
  );
}
