/** "Add a folder" from a sprint's settings: the palette's Add project flow hands the project it adds
    to the sprint instead of opening a draft — see `.fork/customizations.yaml#fork-sprints`. */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";

import { waitForClone } from "~/lib/addProjectToMachine";
import { readProject } from "~/state/entities";

export type AddedFolder = Pick<
  EnvironmentProject,
  "environmentId" | "id" | "title" | "workspaceRoot"
>;

export interface AddFolderFor {
  /** The only machine the flow offers. */
  readonly environmentId: EnvironmentId;
  readonly onAdded: (folder: AddedFolder) => void;
}

/** Hands over a folder being cloned once the clone is done, after a retry too. One cancelled and
    removed is never handed over. */
export async function handOverClonedFolder(
  target: AddFolderFor,
  folder: AddedFolder,
): Promise<void> {
  const clone = await waitForClone(folder.environmentId, folder.id, false);
  if (clone === null) return;
  target.onAdded(readProject(scopeProjectRef(folder.environmentId, folder.id)) ?? folder);
}
