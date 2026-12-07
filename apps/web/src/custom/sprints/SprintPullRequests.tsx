/**
 * A sprint's Pull requests tab — see `.fork/customizations.yaml#fork-sprints`. Every pull request
 * its threads opened, under a search and a status and area filter: the open ones with what each
 * waits on, then one line each under the day it merged or closed. A row opens the PR; its tooltip
 * names the thread.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type SprintPullRequest,
  sprintPullRequests,
} from "@t3tools/client-runtime/fork-sprint-pull-requests";
import { THREAD_PULL_REQUEST_STAGE_LABELS } from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { ScopedThreadRef } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useNowMinute } from "~/hooks/useNowMinute";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";
import { useQuietThreadShells } from "~/state/entities";

import { BotPanelSearchBar } from "../bots/BotThreadsPanel";
import { PullRequestRowChip, pullRequestLookOf } from "../ComposerPullRequestChip";
import { ListFilterIcon } from "../icons/lucide-hugeicons";
import { ListItem } from "../ListItem";
import { SIDEBAR_V2_CARD_ALIGNMENT } from "../sidebarV2CardAlignment";
import { ScopeCheckboxItem } from "../SidebarV2ChromeRows";
import { SidebarV2StatusSectionHeader } from "../SidebarV2StatusSectionHeader";
import {
  EMPTY_SPRINT_PULL_REQUESTS_VIEW,
  type SprintPullRequestsView,
  updateSprintPullRequestsView,
  useSprintPullRequestsView,
} from "./sprintPanelState";
import {
  SPRINT_PULL_REQUEST_STATUSES,
  sprintPullRequestAreaLabel,
  sprintPullRequestAreas,
  sprintPullRequestSections,
  sprintPullRequestTitle,
} from "./sprintPullRequestList";

function toggled<T>(list: ReadonlyArray<T>, value: T): ReadonlyArray<T> {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function SprintPullRequests(props: { readonly sprintRef: ScopedThreadRef }) {
  const sprintKey = scopedThreadKey(props.sprintRef);
  const threads = useQuietThreadShells();
  const view = useSprintPullRequestsView(sprintKey);
  const now = Date.parse(`${useNowMinute()}:00.000Z`);
  const rows = sprintPullRequests(threads, props.sprintRef);
  if (rows.length === 0) {
    return (
      <p className="px-3.5 py-3 text-sm text-muted-foreground">
        The project's threads have not opened any pull requests.
      </p>
    );
  }
  const sections = sprintPullRequestSections(rows, view, now);
  return (
    <>
      <BotPanelSearchBar
        label="Search pull requests"
        testId="sprint-pull-requests-search"
        query={view.query}
        onQueryChange={(query) => updateSprintPullRequestsView(sprintKey, { query })}
      >
        <PullRequestsFilter
          sprintKey={sprintKey}
          view={view}
          areas={sprintPullRequestAreas(rows, view.areas)}
        />
      </BotPanelSearchBar>
      {sections.length === 0 ? (
        <div className="flex flex-col items-start gap-2 px-3.5 py-3">
          <p className="text-sm text-muted-foreground">No pull requests match.</p>
          <Button
            onClick={() => updateSprintPullRequestsView(sprintKey, EMPTY_SPRINT_PULL_REQUESTS_VIEW)}
            size="xs"
            variant="outline"
          >
            Clear search and filters
          </Button>
        </div>
      ) : (
        <div
          className="min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-3"
          data-fork-sprint-pull-requests=""
        >
          {sections.map((section, index) => {
            const collapsed = view.folded.includes(section.key);
            return (
              // One grid per section, so its titles line up past its widest chip.
              <ul
                key={section.key}
                className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 *:col-span-full"
              >
                <SidebarV2StatusSectionHeader
                  section={{ label: section.label, testId: "sprint-pull-requests-section" }}
                  isFirst={index === 0}
                  collapsed={collapsed}
                  onToggleCollapsed={() =>
                    updateSprintPullRequestsView(sprintKey, {
                      folded: toggled(view.folded, section.key),
                    })
                  }
                />
                {collapsed
                  ? null
                  : section.rows.map((row) => (
                      <PullRequestRow key={row.url} row={row} sprintRef={props.sprintRef} />
                    ))}
              </ul>
            );
          })}
        </div>
      )}
    </>
  );
}

function PullRequestRow(props: {
  readonly row: SprintPullRequest;
  readonly sprintRef: ScopedThreadRef;
}) {
  const { row } = props;
  const openPrLink = useOpenPrLink(props.sprintRef);
  const threadRef = scopeThreadRef(row.thread.environmentId, row.thread.id);
  const title = sprintPullRequestTitle(row);
  // A finished one's chip says so; an open one says what it waits on.
  const waitsOn =
    row.stage === null || row.stage === "merged" || row.stage === "closed"
      ? null
      : THREAD_PULL_REQUEST_STAGE_LABELS[row.stage];
  return (
    <li className="grid grid-cols-subgrid">
      <SharedTooltipTrigger
        // Beside the panel, so it covers no neighbouring row.
        side="left"
        className="max-w-80 whitespace-normal"
        label={
          <>
            <span className="block">{title}</span>
            <span className="block text-muted-foreground">{row.thread.title}</span>
          </>
        }
        render={
          <ListItem
            className={cn(
              "col-span-full grid grid-cols-subgrid items-center py-1.5 hover:bg-sidebar-row-hover",
              SIDEBAR_V2_CARD_ALIGNMENT.cardPad,
            )}
            onClick={(event) => openPrLink(event, row.url, threadRef)}
            onAuxClick={(event) => openPrLink(event, row.url, threadRef)}
            data-testid="sprint-pull-request-row"
          />
        }
      >
        <PullRequestRowChip
          {...pullRequestLookOf(row.snapshot)}
          number={row.number}
          variant="composer"
          className="justify-self-start"
          render={<span />}
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sidebar-title text-foreground">{title}</span>
          {waitsOn === null ? null : (
            <span
              className={cn(
                "truncate text-sidebar-label",
                row.stage === "checks-failing"
                  ? "text-destructive-foreground"
                  : "text-muted-foreground",
              )}
            >
              {waitsOn}
            </span>
          )}
        </span>
      </SharedTooltipTrigger>
    </li>
  );
}

/** The search bar's filter, drawn as the Threads tab's (BotThreadsPanelControls). */
function PullRequestsFilter(props: {
  readonly sprintKey: string;
  readonly view: SprintPullRequestsView;
  readonly areas: ReadonlyArray<string>;
}) {
  const { sprintKey, view, areas } = props;
  const filtered = view.statuses.length > 0 || view.areas.length > 0;
  const label = filtered ? "Filter pull requests (filtered)" : "Filter pull requests";
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button
                  aria-label={label}
                  size="icon"
                  variant={filtered ? "secondary" : "ghost"}
                  data-testid="sprint-pull-requests-filter"
                  data-fork-tab-trigger=""
                />
              }
            />
          }
        >
          <ListFilterIcon className="size-4" />
        </TooltipTrigger>
        <TooltipPopup side="bottom">{label}</TooltipPopup>
      </Tooltip>
      <MenuPopup
        align="end"
        data-fork-glass-rim
        data-fork-tab-menu="bot-threads"
        className="min-w-48"
      >
        <MenuGroup>
          <MenuGroupLabel>Status</MenuGroupLabel>
          {SPRINT_PULL_REQUEST_STATUSES.map((status) => (
            <ScopeCheckboxItem
              key={status.key}
              checked={view.statuses.includes(status.key)}
              onCheckedChange={() =>
                updateSprintPullRequestsView(sprintKey, {
                  statuses: toggled(view.statuses, status.key),
                })
              }
            >
              {status.label}
            </ScopeCheckboxItem>
          ))}
        </MenuGroup>
        {areas.length > 1 || view.areas.length > 0 ? (
          <>
            <MenuSeparator className="-mx-1" />
            <MenuGroup>
              <MenuGroupLabel>Area</MenuGroupLabel>
              {areas.map((area) => (
                <ScopeCheckboxItem
                  key={area}
                  checked={view.areas.includes(area)}
                  onCheckedChange={() =>
                    updateSprintPullRequestsView(sprintKey, { areas: toggled(view.areas, area) })
                  }
                >
                  <span className="truncate">{sprintPullRequestAreaLabel(area)}</span>
                </ScopeCheckboxItem>
              ))}
            </MenuGroup>
          </>
        ) : null}
        {filtered ? (
          <>
            <MenuSeparator className="-mx-1" />
            <MenuItem
              onClick={() => updateSprintPullRequestsView(sprintKey, { statuses: [], areas: [] })}
            >
              Clear filters
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
