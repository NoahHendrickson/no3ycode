import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  ForkCreateSprintInput,
  FORK_SPRINT_NOTE_PATHS as paths,
  oversizedSprintNote,
} from "@t3tools/contracts/rpc";
import type { MessageId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";
import { useRouter } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { useScratchProject } from "~/hooks/useScratchProject";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useProject, useThreadShell } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import { buildThreadRouteParams } from "~/threadRoutes";
import {
  sprintConversionInput,
  canDraftSprint,
  sprintConversion,
  sprintDraftFiles,
  sprintDraftRequest,
  type SprintNotes,
} from "./sprintConversion";
import { useTellThread } from "../useTellThread";
import { sprintRevision } from "@t3tools/shared/forkBotTags";
import { newMessageId } from "~/lib/utils";
import { environmentThreadDetails } from "~/state/threads";
import { keepSprintTile } from "./sprintTileMaker";
import { sprintWorkDefaults } from "./useCreateSprint";

export function SprintConversionDialog() {
  const ref = useAtomValue(sprintConversion);
  const thread = useThreadShell(ref);
  const project = useProject(
    thread ? scopeProjectRef(thread.environmentId, thread.projectId) : null,
  );
  if (!ref || !thread || !project) return null;
  return <ConversionForm key={JSON.stringify(ref)} thread={thread} project={project} />;
}

const isInput = Schema.is(ForkCreateSprintInput);

function ConversionForm({
  thread,
  project,
}: {
  thread: EnvironmentThreadShell;
  project: EnvironmentProject;
}) {
  const gt = useGT();
  const messages = useMessages();
  const router = useRouter();
  const { scratchWorkspaceRootFor } = useScratchProject();
  const { environmentId, id: threadId } = thread;
  const root = scratchWorkspaceRootFor(environmentId);
  const [name, setName] = useState(thread.title);
  const [edits, setEdits] = useState<Partial<SprintNotes>>({});
  const [request, setRequest] = useState<{
    messageId: MessageId;
    source: EnvironmentThreadShell["source"];
  } | null>(null);
  const tellThread = useTellThread();
  const ref = { environmentId, threadId };
  const projection = useAtomValue(environmentThreadDetails.threadAtom(ref))?.projection;
  const run = request && projection?.runs.find((r) => r.userMessageId === request.messageId);
  const reply =
    run?.status === "completed"
      ? projection?.messages.findLast(
          (m) => m.runId === run.id && m.role === "assistant" && !m.streaming,
        )
      : null;
  const files =
    reply && sprintDraftFiles(reply.text, sprintWorkDefaults(appAtomRegistry, project).threadModel);
  const draft = files &&
    run &&
    request && {
      revision: sprintRevision(request.source, [run]),
      files: { ...files, ...edits },
    };
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = useAtomCommand(projectEnvironment.createSprint, { reportFailure: false });
  const close = () => {
    if (!creating) appAtomRegistry.set(sprintConversion, null);
  };
  const title = name.trim();
  const drafting =
    !!request &&
    (!run || ["preparing", "queued", "starting", "running", "waiting"].includes(run.status));
  const pending = creating || drafting;
  const over =
    draft &&
    oversizedSprintNote(
      paths.map((relativePath) => ({ relativePath, contents: draft.files[relativePath] })),
    );
  const warning =
    !drafting && !canDraftSprint(thread.source)
      ? gt`Choose an idle regular thread.`
      : root === null
        ? gt`Notes are unavailable on this machine.`
        : over
          ? gt`Keep ${{ file: over }} under 8 KB.`
          : null;
  const failure =
    error ??
    (request && !drafting && !draft
      ? gt`Could not read a draft. Check the reply in the thread or try again.`
      : null);
  const draftNotes = async () => {
    if (pending || !title || warning || !root) return;
    setError(null);
    const messageId = newMessageId();
    setRequest({ messageId, source: thread.source });
    if (!(await tellThread(ref, sprintDraftRequest, messageId))) {
      setRequest(null);
      setError(gt`Could not ask this thread to draft the files.`);
    }
  };
  const createLead = async () => {
    if (!draft || pending || !title || warning || !root) return;
    setError(null);
    const input = sprintConversionInput(threadId, project, root, title, draft);
    if (!isInput(input)) {
      setError(gt`Check the name and files.`);
      return;
    }
    setCreating(true);
    const result = await create({ environmentId, input });
    setCreating(false);
    if (result._tag === "Failure") {
      setError(
        errorDisplayMessage(squashAtomCommandFailure(result), messages) ??
          gt`Could not convert this thread.`,
      );
      return;
    }
    void keepSprintTile(appAtomRegistry, {
      folder: { environmentId, cwd: result.value.cwd },
      baseProjectId: project.id,
    }).catch(() => {});
    appAtomRegistry.set(sprintConversion, null);
    void router.navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams({ environmentId, threadId }),
    });
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{gt`Turn into a project`}</DialogTitle>
          <DialogDescription>
            {draft
              ? gt`Review and edit these files before saving. This thread will become the lead and work from its new notes directory.`
              : gt`Ask this thread to draft a plan, memory and standing instructions. The request and reply stay in chat. Review the files before saving.`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="sprint-name">{gt`Name`}</Label>
              <Input
                id="sprint-name"
                value={name}
                disabled={creating}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            {draft &&
              paths.map((path) => (
                <div key={path} className="grid gap-1.5">
                  <Label htmlFor={path}>{path}</Label>
                  <Textarea
                    id={path}
                    value={draft.files[path]}
                    rows={path === "PLAN.md" ? 7 : 3}
                    disabled={creating}
                    onChange={(e) => setEdits({ ...edits, [path]: e.target.value })}
                  />
                </div>
              ))}
            {(warning || failure) && (
              <p role="alert" className="text-sm text-destructive">
                {warning ?? failure}
              </p>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" disabled={creating} onClick={close}>{gt`Cancel`}</Button>
          {draft && error && (
            <Button
              variant="outline"
              disabled={pending || !title || !!warning}
              onClick={draftNotes}
            >
              {gt`Draft files`}
            </Button>
          )}
          <Button
            disabled={pending || !title || !!warning}
            onClick={draft ? createLead : draftNotes}
          >
            {drafting ? gt`Drafting in chat…` : draft ? gt`Create and open` : gt`Draft files`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
