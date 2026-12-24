/**
 * Work on a sprint's folder that runs unasked — see
 * `.fork/customizations.yaml#fork-sprint-rules-refresh`. Failures are never toasted.
 */
import {
  type HostFolder,
  readHostFolderFile,
  writeHostFolderFile,
} from "@t3tools/client-runtime/fork-host-folder-files";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { projectEnvironment } from "~/state/projects";

/** File access in one folder: `read` is null for a missing file and throws on failure; `write`
    throws on failure. */
export interface FolderFiles {
  readonly read: (relativePath: string) => Promise<string | null>;
  readonly write: (relativePath: string, contents: string) => Promise<void>;
}

const UNASKED = { reportDefect: false } as const;

/** FolderFiles on the host, reporting nothing, for work that runs unasked. */
export function quietFolderFiles(
  registry: AtomRegistry.AtomRegistry,
  folder: HostFolder,
): FolderFiles {
  const access = { registry, projects: projectEnvironment };
  return {
    read: async (relativePath) => {
      const result = await readHostFolderFile(access, folder, relativePath, UNASKED);
      if (result._tag !== "Success") throw new Error(`Could not read ${relativePath}.`);
      return result.value.exists === false ? null : result.value.contents;
    },
    write: async (relativePath, contents) => {
      const result = await writeHostFolderFile(access, folder, relativePath, contents, UNASKED);
      if (result._tag !== "Success") throw new Error(`Could not write ${relativePath}.`);
    },
  };
}
