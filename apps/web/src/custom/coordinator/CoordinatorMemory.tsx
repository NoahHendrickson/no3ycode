import { coordinatorMemoryPath } from "@t3tools/shared/forkBotTags";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useState } from "react";

import { ThreadDetailsControl } from "~/components/chat/ThreadDetailsControl";
import { useScratchProject } from "~/hooks/useScratchProject";
import { SprintFileEditor } from "../sprints/SprintFileEditor";

export function CoordinatorMemory({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const { scratchWorkspaceRootFor, openScratchProject } = useScratchProject();
  const root = scratchWorkspaceRootFor(threadRef.environmentId);
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  if (!root) return null;
  const toggle = async () => {
    if (open) return setOpen(false);
    setOpening(true);
    const scratch = await openScratchProject(threadRef.environmentId, "Could not open memory");
    setOpening(false);
    if (scratch) setOpen(true);
  };
  const label = "Memory";
  return (
    <div data-thread-details-block="memory" className="border-t border-border">
      <ThreadDetailsControl
        variant="ghost"
        size="xs"
        aria-expanded={open}
        disabled={opening}
        onClick={() => void toggle()}
      >
        {label}
      </ThreadDetailsControl>
      {open && (
        <div className="flex h-52 flex-col">
          <SprintFileEditor
            sprintRef={threadRef}
            folder={root}
            relativePath={coordinatorMemoryPath(threadRef.threadId)}
            description="Lasting preferences and decisions for this conversation. Clear and save to forget them."
            placeholder="No saved preferences yet"
            announceEdits={false}
          />
        </div>
      )}
    </div>
  );
}
