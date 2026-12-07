/**
 * A sprint's Pull requests tab — see `.fork/customizations.yaml#fork-sprints`. Every pull request
 * its threads opened, one line each, under a search and a status and area filter: the open ones,
 * then the rest under the day each merged or closed. A row opens the PR, its thread's name the
 * thread.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type SprintPullRequest,
  sprintPullRequests,
} from "@t3tools/client-runtime/fork-sprint-pull-requests";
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
  openInSprintPanel,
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
  sprintPullRequestWaitsOn,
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

/** One line: the chip, the title, then the thread it came from where there is room. */
function PullRequestRow(props: {
  readonly row: SprintPullRequest;
  readonly sprintRef: ScopedThreadRef;
}) {
  const { row, sprintRef } = props;
  const openPrLink = useOpenPrLink(sprintRef);
  const threadRef = scopeThreadRef(row.thread.environmentId, row.thread.id);
  const title = sprintPullRequestTitle(row);
  const waitsOn = sprintPullRequestWaitsOn(row);
  return (
    <li className="grid grid-cols-subgrid">
      <SharedTooltipTrigger
        // Beside the panel, so it covers no neighbouring row.
        side="left"
        className="max-w-80 whitespace-normal"
        label={
          <>
            <span className="block">{title}</span>
            {waitsOn === null ? null : <span className="block">{waitsOn.label}</span>}
            <span className="block text-muted-foreground">{row.thread.title}</span>
          </>
        }
        render={
          <ListItem
            // A div, as the thread rows are, so the thread's button can sit inside it.
            nativeButton={false}
            render={<div />}
            className={cn(
              "col-span-full grid grid-cols-subgrid items-center py-1.5 hover:bg-sidebar-row-hover",
              SIDEBAR_V2_CARD_ALIGNMENT.cardPad,
            )}
            // In the sprint's side panel: the thread's own is not on screen.
            onClick={(event) => openPrLink(event, row.url)}
            onAuxClick={(event) => openPrLink(event, row.url)}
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
        {/* The title keeps its full width: a thread left without room wraps to a clipped line. */}
        <span className="flex h-lh flex-wrap content-start items-baseline gap-x-4 overflow-clip text-sidebar-title">
          <span className="flex max-w-full min-w-0 items-baseline gap-2">
            <span className="truncate text-foreground">{title}</span>
            {waitsOn === null || waitsOn.onChip ? null : (
              <span
                className={cn(
                  "shrink-0 text-sidebar-label",
                  waitsOn.failed ? "text-destructive-foreground" : "text-muted-foreground",
                )}
              >
                {waitsOn.label}
              </span>
            )}
          </span>
          <span className="flex min-w-0 flex-1 basis-32 items-baseline justify-end">
            <button
              type="button"
              // Not a tab stop: it can be clipped, and the Threads tab lists every thread.
              tabIndex={-1}
              className="truncate text-sidebar-label text-muted-foreground hover:text-foreground hover:underline"
              onClick={(event) => {
                event.stopPropagation();
                openInSprintPanel(sprintRef, threadRef);
              }}
              data-testid="sprint-pull-request-thread"
            >
              {row.thread.title}
            </button>
          </span>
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
        {areas.length > 0 ? (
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
