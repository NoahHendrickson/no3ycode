/**
 * The dialog that starts a sprint — see `.fork/customizations.yaml#fork-sprints`. The sidebar's
 * New sprint row opens it.
 */
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { ModelSelection } from "@t3tools/contracts";
import { type Ref, useId, useRef, useState } from "react";

import { ComposerControl } from "~/components/chat/ComposerControl";

import { scheduledTaskDefaultModel } from "~/components/settings/scheduledTasksSettings.logic";
import { SETTINGS_PICKER_TRIGGER_CLASSNAME } from "~/components/settings/settingsLayout";
import { rankRecentProjectEntries } from "~/components/Sidebar.logic";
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
import { ComboboxTrigger } from "~/components/ui/combobox";
import { useProjectPin } from "~/hooks/useProjectGroupUpdate";
import { useScratchProject } from "~/hooks/useScratchProject";
import { useSidebarProjectGroups } from "~/hooks/useSidebarProjectGroups";
import { cn } from "~/lib/utils";
import type { SidebarProjectGroupMember, SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useProjects, useQuietThreadShells } from "~/state/entities";

import { DraftProjectPicker } from "../DraftProjectPicker";
import { FolderIcon, XIcon } from "../icons/lucide-hugeicons";
import type { DraftProjectMenuChoices } from "../useDraftProjectChoices";
import { scheduledTaskDraftSelection } from "../scheduled/scheduledTaskModel.logic";
import { sprintDefaultModel } from "./sprintModel";
import { SprintModelPicker } from "./SprintModelPicker";
import { type NewSprint, useCreateSprint } from "./useCreateSprint";
import { useSprintModelChoices } from "./useSprintModelChoices";

const projectKeyOf = (project: Pick<EnvironmentProject, "environmentId" | "id">) =>
  scopedProjectKey(scopeProjectRef(project.environmentId, project.id));

/** A project's row in the new agent project menu. Keyed by the project, since a sprint runs on one
    machine; its pin and recent use are its sidebar group's, as in the draft's menu. */
function sprintProjectRow(project: SidebarProjectGroupMember, group: SidebarProjectSnapshot) {
  return {
    group: {
      projectKey: projectKeyOf(project),
      displayName: project.title,
      pinned: group.pinned,
      memberProjects: group.memberProjects,
    },
    targetProject: project,
  };
}

/** Projects a sprint can start in (unarchived, not the No-project workspace, on a machine with a
    No-project workspace to keep the sprint's notes in) and their menu rows. */
function useSprintProjectChoices(): {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly rows: DraftProjectMenuChoices;
} {
  const allProjects = useProjects();
  const { scratchWorkspaceRootFor } = useScratchProject();
  const groups = useSidebarProjectGroups();
  const threads = useQuietThreadShells();
  const { canPinProjectGroup, toggleProjectGroupPin } = useProjectPin();
  const projects = allProjects.filter((project) => {
    const scratchRoot = scratchWorkspaceRootFor(project.environmentId);
    return (
      project.archivedAt == null && scratchRoot !== null && project.workspaceRoot !== scratchRoot
    );
  });
  const keys = new Set(projects.map(projectKeyOf));
  return {
    projects,
    rows: {
      entries: groups.flatMap((group) =>
        group.memberProjects
          .filter((member) => keys.has(projectKeyOf(member)))
          .map((member) => sprintProjectRow(member, group)),
      ),
      recentKeys: rankRecentProjectEntries(
        groups.map((group) => ({ group })),
        threads,
        groups.length,
      ).flatMap(({ group }) => group.memberProjects.map(projectKeyOf)),
      canPin: canPinProjectGroup,
      togglePin: toggleProjectGroupPin,
      noProjectEnvironmentId: null,
    },
  };
}

/** The menu's trigger dressed as the dialog's other pickers: the draft chip's folder and name. */
function SprintProjectTrigger({
  ref,
  ...props
}: {
  readonly id: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
}) {
  return (
    <ComboboxTrigger
      id={props.id}
      ref={ref}
      disabled={props.disabled}
      render={
        <ComposerControl
          className={cn("max-w-full justify-start", SETTINGS_PICKER_TRIGGER_CLASSNAME)}
        />
      }
    >
      <FolderIcon />
      <span className="min-w-0 truncate">{props.label}</span>
    </ComboboxTrigger>
  );
}

export function NewSprintDialog(props: {
  /** The project a new sprint starts in, when the open thread has one. */
  readonly defaultProject: { readonly environmentId: string; readonly projectId: string } | null;
  readonly onDone: () => void;
}) {
  const { projects, rows } = useSprintProjectChoices();
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !submitting) props.onDone();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        {projects.length === 0 ? (
          <>
            <NewSprintHeader />
            <DialogPanel>
              <p className="text-sm text-muted-foreground">
                Add a project first. A sprint starts in one of your projects.
              </p>
            </DialogPanel>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={props.onDone}>
                Cancel
              </Button>
            </DialogFooter>
          </>
        ) : (
          <NewSprintForm
            projects={projects}
            rows={rows}
            defaultProject={props.defaultProject}
            submitting={submitting}
            onSubmittingChange={setSubmitting}
            onDone={props.onDone}
          />
        )}
      </DialogPopup>
    </Dialog>
  );
}

function NewSprintHeader() {
  return (
    <DialogHeader>
      <DialogTitle>New sprint</DialogTitle>
      <DialogDescription>
        One conversation that plans the work, starts threads for it and keeps track of them. It only
        acts when you or its threads talk to it.
      </DialogDescription>
    </DialogHeader>
  );
}

function NewSprintForm(props: {
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly rows: DraftProjectMenuChoices;
  readonly defaultProject: { readonly environmentId: string; readonly projectId: string } | null;
  readonly submitting: boolean;
  readonly onSubmittingChange: (submitting: boolean) => void;
  readonly onDone: () => void;
}) {
  const { projects, rows, submitting } = props;
  const id = useId();
  const createSprint = useCreateSprint();
  const fileInput = useRef<HTMLInputElement>(null);
  const alsoTrigger = useRef<HTMLButtonElement>(null);
  const [projectKey, setProjectKey] = useState(() => {
    const preferred = projects.find(
      (project) =>
        project.environmentId === props.defaultProject?.environmentId &&
        project.id === props.defaultProject.projectId,
    );
    return projectKeyOf(preferred ?? projects[0]!);
  });
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [pickedModel, setPickedModel] = useState<ModelSelection | null>(null);
  const [contextFiles, setContextFiles] = useState<ReadonlyArray<File>>([]);
  const [alsoKeys, setAlsoKeys] = useState<ReadonlySet<string>>(() => new Set());
  const project =
    projects.find((candidate) => projectKeyOf(candidate) === projectKey) ?? projects[0]!;
  // Its threads run on its own machine, so the others are that machine's projects.
  const alsoChoices = projects.filter(
    (candidate) => candidate.environmentId === project.environmentId && candidate.id !== project.id,
  );
  const otherProjects = alsoChoices.filter((candidate) => alsoKeys.has(projectKeyOf(candidate)));
  const alsoChoiceKeys = new Set(alsoChoices.map(projectKeyOf));
  const alsoRows = {
    ...rows,
    entries: rows.entries.filter((entry) => alsoChoiceKeys.has(entry.group.projectKey)),
  };

  const {
    instanceEntries,
    selection: modelSelection,
    modelOptionsByInstance,
  } = useSprintModelChoices(
    project.environmentId,
    project.id,
    ({ settings, instanceEntries: entries }) =>
      // A pick survives a change of project while its provider is on there.
      scheduledTaskDraftSelection(
        pickedModel,
        entries,
        () => sprintDefaultModel(entries) ?? scheduledTaskDefaultModel(settings, project, entries),
      ),
  );
  const canSubmit = !submitting && modelSelection !== null && name.trim() !== "";

  const addFiles = (files: FileList | null) => {
    if (files === null || files.length === 0) return;
    const added = Array.from(files);
    setContextFiles((current) => [
      ...current.filter((file) => !added.some((next) => next.name === file.name)),
      ...added,
    ]);
  };

  const submit = async (sprint: NewSprint) => {
    props.onSubmittingChange(true);
    const created = await createSprint(sprint);
    // A failure keeps the dialog and what was typed, so a retry is one click.
    if (created === null) props.onSubmittingChange(false);
    else props.onDone();
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit)
          void submit({ project, otherProjects, name, goal, modelSelection, contextFiles });
      }}
    >
      <NewSprintHeader />
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-name`}>Name</Label>
            <Input
              id={`${id}-name`}
              autoFocus
              value={name}
              maxLength={80}
              placeholder="Composer redesign"
              onChange={(event) => setName(event.target.value)}
              data-testid="new-sprint-name"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-goal`}>Goal (optional)</Label>
            <Input
              id={`${id}-goal`}
              value={goal}
              maxLength={240}
              placeholder="Redesign the composer and new agent screen for Flat Glass"
              onChange={(event) => setGoal(event.target.value)}
              data-testid="new-sprint-goal"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-project`}>Project</Label>
            <div className="flex">
              <DraftProjectPicker
                side="bottom"
                choices={rows}
                selection={{ mode: "single", value: projectKey, onPick: setProjectKey }}
              >
                <SprintProjectTrigger
                  id={`${id}-project`}
                  label={project.title}
                  disabled={submitting}
                />
              </DraftProjectPicker>
            </div>
          </div>
          {alsoChoices.length === 0 ? null : (
            <div className="flex flex-col gap-2" data-testid="new-sprint-also-touches">
              <Label htmlFor={`${id}-also`}>Also touches (optional)</Label>
              <div className="flex">
                <DraftProjectPicker
                  side="bottom"
                  choices={alsoRows}
                  selection={{
                    mode: "multiple",
                    values: otherProjects.map(projectKeyOf),
                    anchor: alsoTrigger,
                    // Picks on another machine stay, for a switch back to it.
                    onValuesChange: (keys) =>
                      setAlsoKeys(
                        (current) =>
                          new Set([
                            ...[...current].filter((key) => !alsoChoiceKeys.has(key)),
                            ...keys,
                          ]),
                      ),
                  }}
                >
                  <SprintProjectTrigger
                    ref={alsoTrigger}
                    id={`${id}-also`}
                    label={
                      otherProjects.length === 0
                        ? "No other projects"
                        : otherProjects.map((other) => other.title).join(", ")
                    }
                    disabled={submitting}
                  />
                </DraftProjectPicker>
              </div>
              <p className="text-xs text-muted-foreground">
                Other projects the work spans. The sprint plans across them from its first turn.
              </p>
            </div>
          )}
          <div className="flex flex-col gap-2" data-testid="new-sprint-model">
            <Label>Model</Label>
            {modelSelection === null ? (
              <p className="text-sm text-muted-foreground">
                Sign in to a provider in Settings first.
              </p>
            ) : (
              <div className="flex">
                <SprintModelPicker
                  environmentId={project.environmentId}
                  instanceEntries={instanceEntries}
                  modelOptionsByInstance={modelOptionsByInstance}
                  selection={modelSelection}
                  disabled={submitting}
                  onChange={setPickedModel}
                />
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              For this conversation, which plans and routes. Its threads run on the project's
              default model.
            </p>
          </div>
          <div
            className="flex flex-col gap-2"
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) event.preventDefault();
            }}
            onDrop={(event) => {
              event.preventDefault();
              addFiles(event.dataTransfer.files);
            }}
          >
            <Label htmlFor={`${id}-context`}>Library files (optional)</Label>
            {contextFiles.length > 0 ? (
              <ul className="flex flex-col gap-1" data-testid="new-sprint-context-files">
                {contextFiles.map((file) => (
                  <li key={file.name} className="flex min-w-0 items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${file.name}`}
                      disabled={submitting}
                      onClick={() =>
                        setContextFiles((current) => current.filter((other) => other !== file))
                      }
                    >
                      <XIcon />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => fileInput.current?.click()}
              >
                Add files
              </Button>
              <p className="min-w-0 text-xs text-muted-foreground">
                Specs, notes, code, images or PDFs. Drop them here.
              </p>
            </div>
            <input
              ref={fileInput}
              id={`${id}-context`}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = "";
              }}
              data-testid="new-sprint-context-input"
            />
          </div>
        </div>
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={props.onDone} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSubmit} data-testid="new-sprint-create">
          Start sprint
        </Button>
      </DialogFooter>
    </form>
  );
}
