import { useAtomValue } from "@effect/atom-react";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ThreadContextRecord } from "@t3tools/contracts/composerContext";
import { Link, useNavigate } from "@tanstack/react-router";
import { MessagesSquareIcon } from "lucide-react";
import { useGT } from "gt-react";

import { useClientSettings } from "~/hooks/useSettings";
import { useProjectIconFallbacks } from "~/state/projects";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { resolveThreadOpenRoute } from "~/lib/sideChatPane";
import { textDirection } from "~/textDirection";
import { buildThreadRouteParams } from "~/threadRoutes";
import { readThreadShell, useProject } from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useEnvironmentQuery } from "~/state/query";
import { environmentThreadShells } from "~/state/threads";
import { ContextChip, ContextChipLabel } from "./ContextChip";
import { ProjectFavicon } from "./ProjectFavicon";
import { ThreadChipHoverCard } from "./ThreadChipHoverCard";
import { ThreadHoverCardPopup } from "./ThreadHoverCard";
import { Tooltip, TooltipTrigger } from "./ui/tooltip";
/* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
import { useForkThreadHost } from "~/custom/threadLaunchCards/forkThreadHost";
/* fork:end fork-sprints */
/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
import { ThreadMachineLabel, useThreadMachine } from "~/custom/ThreadMachine";
/* fork:end fork-thread-machine */

const selectShellTitle = (shell: EnvironmentThreadShell | null) =>
  shell === null ? null : shell.title.trim();
const selectShellProjectId = (shell: EnvironmentThreadShell | null) =>
  shell === null ? null : shell.projectId;

export function ThreadContextChip(props: {
  record: Pick<ThreadContextRecord, "environmentId" | "threadId" | "title">;
  projectId?: ProjectId | null;
  copyMarkdown?: string;
  unreadable?: boolean;
  /* fork:begin no3y-subagent-link-chip — see .fork/customizations.yaml#no3y-subagent-link-chip */
  shape?: "link" | undefined;
  /* fork:end no3y-subagent-link-chip */
}) {
  const gt = useGT();
  const { environmentId, threadId } = props.record;
  /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
  const machine = useThreadMachine(environmentId);
  /* fork:end fork-thread-machine */
  const threadRef = { environmentId, threadId };
  const shellAtom = environmentThreadShells.quietThreadShellAtom(threadRef);
  const shellTitle = useAtomValue(shellAtom, selectShellTitle);
  const shellProjectId = useAtomValue(shellAtom, selectShellProjectId);
  const lookup = useEnvironmentQuery(
    shellTitle === null && props.projectId === undefined
      ? orchestrationEnvironment.threadLinkMetadata({
          environmentId,
          input: { threadIds: [threadId] },
        })
      : null,
  );
  const metadata = lookup.data?.[threadId];
  const projectId = shellProjectId ?? props.projectId ?? metadata?.projectId;
  const project = useProject(projectId ? scopeProjectRef(environmentId, projectId) : null);
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const iconFallbacks = useProjectIconFallbacks(project, groupingSettings);
  const title = shellTitle || metadata?.title.trim() || props.record.title;
  const navigate = useNavigate();
  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints */
  // The host of the conversation the chip is written in (a sprint), when it has one.
  const forkThreadHost = useForkThreadHost();
  /* fork:end fork-sprints */
  const view = useOwnerWindow();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ContextChip
            kind="thread"
            /* fork:begin no3y-subagent-link-chip — see .fork/customizations.yaml#no3y-subagent-link-chip */
            shape={props.shape}
            /* fork:end no3y-subagent-link-chip */
            {...(props.unreadable ? { state: "invalid" as const } : {})}
            render={
              <Link
                to="/$environmentId/$threadId"
                params={{ environmentId, threadId }}
                onClick={(event) => {
                  /* fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints
                     A thread linked in a sprint's conversation opens in the sprint's panel. */
                  if (
                    event.button === 0 &&
                    !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) &&
                    forkThreadHost?.openThread({ environmentId, threadId }) === true
                  ) {
                    event.preventDefault();
                    return;
                  }
                  /* fork:end fork-sprints */
                  const shell = readThreadShell(threadRef);
                  if (shell?.lineage.sideChat !== true || event.button !== 0) return;
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  // A side chat opens as a tab beside its parent, not as its own page.
                  event.preventDefault();
                  void navigate({
                    to: "/$environmentId/$threadId",
                    params: buildThreadRouteParams(
                      resolveThreadOpenRoute(threadRef, shell, view !== window),
                    ),
                  });
                }}
                draggable={false}
              />
            }
            aria-label={gt`Thread, ${{ title }}`}
            /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
            aria-description={machine?.label}
            /* fork:end fork-thread-machine */
            data-markdown-copy={props.copyMarkdown}
            className="no-underline"
          >
            {/* fork:begin no3y-subagent-link-chip — see .fork/customizations.yaml#no3y-subagent-link-chip */}
            {project && props.shape !== "link" ? (
              /* fork:end no3y-subagent-link-chip */
              <ProjectFavicon
                project={project}
                fallbackProjects={iconFallbacks}
                className="size-[1em] self-center"
              />
            ) : (
              <MessagesSquareIcon />
            )}
            <ContextChipLabel dir={textDirection(title)}>{title}</ContextChipLabel>
            {/* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */}
            <ThreadMachineLabel machine={machine} mode="icon" />
            {/* fork:end fork-thread-machine */}
          </ContextChip>
        }
      />
      <ThreadHoverCardPopup side="top">
        <ThreadChipHoverCard
          threadRef={threadRef}
          title={title}
          /* fork:begin fork-thread-machine — see .fork/customizations.yaml#fork-thread-machine */
          machine={<ThreadMachineLabel machine={machine} mode="wrap" />}
          /* fork:end fork-thread-machine */
          project={project}
          iconFallbacks={iconFallbacks}
          unreadable={props.unreadable === true}
        />
      </ThreadHoverCardPopup>
    </Tooltip>
  );
}
