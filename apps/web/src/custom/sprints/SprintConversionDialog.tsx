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
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useRouter } from "@tanstack/react-router";
import { useGT } from "gt-react";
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
import { m } from "~/i18n/messages";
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
} from "./sprintConversion";
import { useForkThreadModel } from "../forkThreadModel";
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
  const router = useRouter();
  const { scratchWorkspaceRootFor } = useScratchProject();
  const { environmentId, id: threadId } = thread;
  const root = scratchWorkspaceRootFor(environmentId);
  const model = useForkThreadModel({
    environmentId,
    modelSelection: thread.modelSelection,
    runtime: null,
  });
  const [name, setName] = useState(thread.title);
  const [edits, setEdits] = useState<Partial<ReturnType<typeof sprintDraftFiles>>>({});
  const [generated, setGenerated] = useState<{
    revision: string;
    files: ReturnType<typeof sprintDraftFiles>;
  } | null>(null);
  const draft = generated && { ...generated, files: { ...generated.files, ...edits } };
  const [pending, setPending] = useState<"draft" | "create" | null>(null);
  const [controller] = useState(() => new AbortController());
  const [error, setError] = useState<string | null>(null);
  const generate = useAtomCommand(projectEnvironment.draftSprint, { reportFailure: false });
  const create = useAtomCommand(projectEnvironment.createSprint, { reportFailure: false });
  const close = () => {
    if (pending === "create") return;
    controller.abort();
    appAtomRegistry.set(sprintConversion, null);
  };
  const title = name.trim();
  const over =
    draft &&
    oversizedSprintNote(
      paths.map((relativePath) => ({ relativePath, contents: draft.files[relativePath] })),
    );
  const warning = !canDraftSprint(thread.source)
    ? gt`Choose an idle regular thread.`
    : root === null
      ? gt`Notes are unavailable on this machine.`
      : over
        ? gt`Keep ${{ file: over }} under 8 KB.`
        : null;
  const draftNotes = async () => {
    if (pending || !title || warning || !root) return;
    setError(null);
    setPending("draft");
    const result = await generate(
      { environmentId, input: { threadId } },
      { signal: controller.signal },
    );
    setPending(null);
    if (result._tag === "Failure") {
      setError(
        errorDisplayMessage(squashAtomCommandFailure(result), m) ?? gt`Could not draft the files.`,
      );
      return;
    }
    setGenerated({
      revision: result.value.revision,
      files: sprintDraftFiles(
        result.value.draft,
        sprintWorkDefaults(appAtomRegistry, project).threadModel,
      ),
    });
  };
  const createLead = async () => {
    if (!draft || pending || !title || warning || !root) return;
    setError(null);
    const input = sprintConversionInput(threadId, project, root, title, draft);
    if (!isInput(input)) {
      setError(gt`Check the name and files.`);
      return;
    }
    setPending("create");
    const result = await create({ environmentId, input });
    setPending(null);
    if (result._tag === "Failure") {
      setError(
        errorDisplayMessage(squashAtomCommandFailure(result), m) ??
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
              : gt`This thread’s model, ${{ model: model.label }}, will draft a plan, memory and standing instructions in a separate request. Review them before saving. Nothing is added to the chat.`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="sprint-name">{gt`Name`}</Label>
              <Input
                id="sprint-name"
                value={name}
                disabled={pending === "create"}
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
                    disabled={pending === "create"}
                    onChange={(e) => setEdits({ ...edits, [path]: e.target.value })}
                  />
                </div>
              ))}
            {(warning || error) && (
              <p role="alert" className="text-sm text-destructive">
                {warning ?? error}
              </p>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending === "create"}
            onClick={close}
          >{gt`Cancel`}</Button>
          {draft && error && (
            <Button
              variant="outline"
              disabled={!!pending || !title || !!warning}
              onClick={draftNotes}
            >
              {gt`Draft files`}
            </Button>
          )}
          <Button
            disabled={!!pending || !title || !!warning}
            onClick={draft ? createLead : draftNotes}
          >
            {pending === "draft"
              ? gt`Reading history…`
              : draft
                ? gt`Create and open`
                : gt`Draft files`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
