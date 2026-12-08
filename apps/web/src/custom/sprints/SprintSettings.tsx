/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
/**
 * A sprint's Settings tab — see `.fork/customizations.yaml#fork-sprints`: its name, which is its
 * thread's title, and the folders it touches, the base one and those PROJECTS.md lists. Each change
 * is saved as it is made, and the sprint hears of it with its next message.
 */
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { type ReactNode, useId, useRef, useState } from "react";

import { openCommandPalette } from "~/commandPaletteBus";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { Button } from "~/components/ui/button";
import { ComboboxTrigger } from "~/components/ui/combobox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { useProjects } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import type { AddedFolder } from "../addFolderFor";
import { DraftProjectPicker } from "../DraftProjectPicker";
import { FolderIcon, PlusIcon, XIcon } from "../icons/lucide-hugeicons";
import { useSprintFile } from "./SprintFileEditor";
import {
  listedSprintProjects,
  SPRINT_PROJECTS_FILE,
  type SprintOtherProject,
  withoutSprintProject,
  withSprintProject,
} from "./sprintProjectsFile";
import { projectKeyOf, useSprintProjectChoices } from "./useSprintProjectChoices";

type SettingsSprint = Pick<
  EnvironmentThreadShell,
  "environmentId" | "id" | "title" | "projectId"
> & { readonly worktreePath: string };

const asListed = (project: AddedFolder): SprintOtherProject => ({
  id: project.id,
  title: project.title,
  root: project.workspaceRoot,
});

export function SprintSettings(props: { readonly sprint: SettingsSprint }) {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3.5 py-2.5"
      data-fork-sprint-settings=""
    >
      <SprintName sprint={props.sprint} />
      <SprintFolders sprint={props.sprint} />
    </div>
  );
}

function SprintName(props: { readonly sprint: SettingsSprint }) {
  const { environmentId, id: threadId, title } = props.sprint;
  const id = useId();
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const updateMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  /** What is typed, or null while the field shows the saved name. */
  const [draft, setDraft] = useState<string | null>(null);
  /** The name just saved, shown until the thread's title moves on from `from`. */
  const [saved, setSaved] = useState<{ readonly from: string; readonly name: string } | null>(null);
  if (saved !== null && saved.from !== title) setSaved(null);
  const current = saved?.name ?? title;

  const commit = async () => {
    const name = draft?.replace(/\s+/g, " ").trim() ?? "";
    if (name !== "" && name !== current) {
      const result = await updateMetadata({ environmentId, input: { threadId, title: name } });
      if (result._tag === "Failure") {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Could not rename the project",
            description: "The new name is still here. Try again.",
          }),
        );
        return;
      }
      setSaved({ from: title, name });
    }
    setDraft((latest) => (latest === draft ? null : latest));
  };

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-name`}>Name</Label>
      <Input
        id={`${id}-name`}
        value={draft ?? current}
        maxLength={80}
        disabled={!canOperate}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            void commit();
          } else if (event.key === "Escape" && draft !== null) {
            event.stopPropagation();
            setDraft(null);
          }
        }}
        data-testid="sprint-settings-name"
      />
    </div>
  );
}

function SprintFolders(props: { readonly sprint: SettingsSprint }) {
  const { sprint } = props;
  const { environmentId, projectId } = sprint;
  const id = useId();
  const addTrigger = useRef<HTMLButtonElement>(null);
  const here = useProjects().filter((project) => project.environmentId === environmentId);
  const { projects, rows } = useSprintProjectChoices();
  const file = useSprintFile(
    { environmentId, threadId: sprint.id },
    sprint.worktreePath,
    SPRINT_PROJECTS_FILE,
  );

  // Archived folders too: one the project already touches still shows.
  const base = here.find((project) => project.id === projectId);
  const choices = projects.filter(
    (project) => project.environmentId === environmentId && project.id !== projectId,
  );
  const listed = listedSprintProjects(file.contents ?? "").filter(
    (project) => project.id !== projectId,
  );
  const choiceByKey = new Map(choices.map((project) => [projectKeyOf(project), project]));
  const checked = choices
    .filter((project) => listed.some((other) => other.id === project.id))
    .map(projectKeyOf);

  const change = async (edit: (current: string) => string) => {
    if (await file.rewrite(edit)) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: "Could not change the folders",
        description: "PROJECTS.md was not changed. Try again.",
      }),
    );
  };
  const add = (project: AddedFolder) =>
    void change((current) => withSprintProject(current, asListed(project)));
  const addNew = () =>
    openCommandPalette({
      open: "add-project",
      addFor: {
        environmentId,
        onAdded: (folder) => {
          // The base folder is in the project already.
          if (folder.id === projectId) return;
          if (folder.environmentId === environmentId) return add(folder);
          // Only a WSL folder picked in Windows' own dialog gets here.
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not add the folder to this project",
              description: "It is on another machine.",
            }),
          );
        },
      },
    });
  const remove = (otherId: string) =>
    void change((current) => withoutSprintProject(current, otherId));

  const editable = file.canReadFiles && file.contents !== null && !file.truncated;
  const unread = !file.canReadFiles || file.unreadable;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-add`}>Folders</Label>
      <ul className="flex flex-col gap-2" data-testid="sprint-settings-folders">
        {base === undefined ? null : (
          <SprintFolder folder={asListed(base)} project={base}>
            <span className="shrink-0 text-xs text-muted-foreground">Base</span>
          </SprintFolder>
        )}
        {listed.map((listing) => {
          const project = here.find((candidate) => candidate.id === listing.id);
          const folder = project === undefined ? listing : asListed(project);
          return (
            <SprintFolder key={folder.id} folder={folder} project={project}>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove ${folder.title}`}
                disabled={!editable}
                onClick={() => remove(folder.id)}
              >
                <XIcon />
              </Button>
            </SprintFolder>
          );
        })}
      </ul>
      <div className="flex">
        <DraftProjectPicker
          side="bottom"
          onAddFolder={addNew}
          choices={{
            ...rows,
            entries: rows.entries.filter((entry) => choiceByKey.has(entry.group.projectKey)),
          }}
          selection={{
            mode: "multiple",
            values: checked,
            anchor: addTrigger,
            onValuesChange: (keys) => {
              for (const [key, project] of choiceByKey) {
                if (keys.includes(key) === checked.includes(key)) continue;
                if (keys.includes(key)) add(project);
                else remove(project.id);
              }
            },
          }}
        >
          <ComboboxTrigger
            id={`${id}-add`}
            ref={addTrigger}
            disabled={!editable}
            render={<Button type="button" variant="outline" size="sm" />}
            data-testid="sprint-settings-add"
          >
            <PlusIcon />
            Add folder
          </ComboboxTrigger>
        </DraftProjectPicker>
      </div>
      <p className="text-xs text-muted-foreground">
        {unread
          ? "Could not read the other folders this project touches."
          : "The project plans across these. Removing one only takes it off this project."}
      </p>
    </div>
  );
}

/** A folder the sprint touches; one T3 Code no longer has shows as PROJECTS.md names it. */
function SprintFolder(props: {
  readonly folder: SprintOtherProject;
  readonly project: EnvironmentProject | undefined;
  readonly children: ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-2">
      {props.project === undefined ? (
        <FolderIcon className="size-4 shrink-0 text-muted-foreground" />
      ) : (
        <ProjectFavicon project={props.project} className="size-4 shrink-0" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm text-foreground">{props.folder.title}</span>
        <span className="truncate text-xs text-muted-foreground">{props.folder.root}</span>
      </span>
      {props.children}
    </li>
  );
}
