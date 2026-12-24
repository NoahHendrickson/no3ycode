/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/** "Add a folder" from a sprint's settings: the palette's Add project flow hands the project it adds
    to the sprint instead of opening a draft — see `.fork/customizations.yaml#fork-sprints`. */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { waitForClone } from "~/lib/addProjectToMachine";
import { readProject } from "~/state/entities";

export type AddedFolder = Pick<EnvironmentProject, "id" | "title" | "workspaceRoot">;

export interface AddFolderFor {
  /** The only machine the flow adds on. */
  readonly environmentId: EnvironmentId;
  readonly onAdded: (folder: AddedFolder) => void;
}

/** Hands over a folder being cloned once the clone is done, after a retry too. One cancelled and
    removed is never handed over. */
export async function handOverClonedFolder(
  target: AddFolderFor,
  folder: AddedFolder,
): Promise<void> {
  const clone = await waitForClone(target.environmentId, folder.id, false);
  if (clone === null) return;
  target.onAdded(readProject(scopeProjectRef(target.environmentId, folder.id)) ?? folder);
}

/** Windows' own dialog can pick a WSL folder, which is another machine's. */
export const refuseFolderOnAnotherMachine = () =>
  toastManager.add(
    stackedThreadToast({
      type: "error",
      title: "Could not add the folder to this project",
      description: "It is on another machine. Choose a folder on the project's machine.",
    }),
  );
