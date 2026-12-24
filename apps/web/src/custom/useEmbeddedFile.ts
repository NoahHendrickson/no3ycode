import { useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { environmentThreadDetails } from "~/state/threads";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { RightPanelFileProps } from "~/components/chat/RightPanelSurfaceContent";
import { fileSurfaceKey, useRightPanelStore } from "~/rightPanelStore";
import { useProject, useQuietThreadShell } from "~/state/entities";
import { serverEnvironment } from "~/state/server";

const noMutation = Atom.make(null);

export function useEmbeddedFile(
  source: ScopedThreadRef | undefined,
  host: ScopedThreadRef,
  files: RightPanelFileProps,
): (RightPanelFileProps & { sourceMutationId?: string | null }) | null {
  const shell = useQuietThreadShell(source ?? null);
  const project = useProject(shell ? scopeProjectRef(shell.environmentId, shell.projectId) : null);
  const config = useAtomValue(serverEnvironment.configValueAtom(source?.environmentId ?? null));
  const sourceMutationId = useAtomValue(
    source ? environmentThreadDetails.workspaceMutationIdAtom(source) : noMutation,
  );
  if (!source) return files;
  if (!shell || !project) return null;
  return {
    ...files,
    sourceMutationId,
    projectId: project.id,
    projectName: project.title,
    workspaceRoot: shell.worktreePath ?? project.workspaceRoot,
    availableEditors: config?.availableEditors ?? [],
    onOpenFile: (path, mode) =>
      useRightPanelStore.getState().openFile(host, path, undefined, mode, source),
    onPendingChange: (path, pending) => {
      const key = fileSurfaceKey(path, source);
      if (pending) useRightPanelStore.getState().keepFile(host, key);
      files.onPendingChange(key, pending);
    },
  };
}
