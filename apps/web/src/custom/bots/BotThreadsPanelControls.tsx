/**
 * The filter and sort buttons at the end of a bot's Threads panel search bar — see `.fork/customizations.yaml#fork-bot-work-threads`. The filter and sort menus hang from their
 * buttons as the sidebar Threads header's sort and settings menus do (data-fork-tab-trigger /
 * data-fork-tab-menu="bot-threads", `.fork/customizations.yaml#fork-inlet-theme`).
 */
import { Fragment } from "react";

import { ArrowUpDownIcon, ListFilterIcon } from "../icons/lucide-hugeicons";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { SidebarChromeRadioItem } from "../SidebarChromeButton";
import { ScopeCheckboxItem } from "../SidebarV2ChromeRows";
import { BOT_WORK_GROUPS, BOT_WORK_SORT_LABELS, BOT_WORK_SORTS, type BotWorkSort } from "./botWork";
import {
  type BotThreadsView,
  clearBotThreadsFilters,
  setBotThreadsSort,
  updateBotThreadsView,
  useBotThreadsPanelStore,
} from "./botThreadsPanelStore";

function toggled<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
}

/** The filter button and its menu of checkbox groups, for each tab of the panel with a search
    bar. A group with no options is left out. */
export function BotPanelFilterMenu(props: {
  readonly noun: string;
  readonly testId: string;
  readonly filtered: boolean;
  readonly onClear: () => void;
  readonly groups: ReadonlyArray<{
    readonly label: string;
    readonly options: ReadonlyArray<{
      readonly key: string;
      readonly label: string;
      readonly checked: boolean;
      readonly onToggle: () => void;
    }>;
  }>;
}) {
  const { filtered } = props;
  const label = filtered ? `Filter ${props.noun} (filtered)` : `Filter ${props.noun}`;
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
                  data-testid={props.testId}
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
        {props.groups
          .filter((group) => group.options.length > 0)
          .map((group, index) => (
            <Fragment key={group.label}>
              {index === 0 ? null : <MenuSeparator className="-mx-1" />}
              <MenuGroup>
                <MenuGroupLabel>{group.label}</MenuGroupLabel>
                {group.options.map((option) => (
                  <ScopeCheckboxItem
                    key={option.key}
                    checked={option.checked}
                    onCheckedChange={option.onToggle}
                  >
                    <span className="truncate">{option.label}</span>
                  </ScopeCheckboxItem>
                ))}
              </MenuGroup>
            </Fragment>
          ))}
        {filtered ? (
          <>
            <MenuSeparator className="-mx-1" />
            <MenuItem onClick={props.onClear}>Clear filters</MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

export function BotThreadsPanelControls(props: {
  readonly botKey: string;
  readonly view: BotThreadsView;
  /** The projects the bot's threads are in; the menu offers them where there is a choice. */
  readonly projects: ReadonlyArray<{ readonly id: string; readonly title: string }>;
}) {
  const { botKey, view } = props;
  const sort = useBotThreadsPanelStore((state) => state.sort);
  const sortLabel = `Sort threads: ${BOT_WORK_SORT_LABELS[sort]}`;
  return (
    <>
      <BotPanelFilterMenu
        noun="threads"
        testId="bot-threads-filter"
        filtered={view.groups.size > 0 || view.projectIds.size > 0}
        onClear={() => clearBotThreadsFilters(botKey)}
        groups={[
          {
            label: "Status",
            options: BOT_WORK_GROUPS.map((group) => ({
              key: group.key,
              label: group.label,
              checked: view.groups.has(group.key),
              onToggle: () =>
                updateBotThreadsView(botKey, { groups: toggled(view.groups, group.key) }),
            })),
          },
          {
            label: "Folder",
            options:
              props.projects.length > 1 || view.projectIds.size > 0
                ? props.projects.map((project) => ({
                    key: project.id,
                    label: project.title,
                    checked: view.projectIds.has(project.id),
                    onToggle: () =>
                      updateBotThreadsView(botKey, {
                        projectIds: toggled(view.projectIds, project.id),
                      }),
                  }))
                : [],
          },
        ]}
      />
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                render={
                  <Button
                    aria-label={sortLabel}
                    size="icon"
                    variant="ghost"
                    data-testid="bot-threads-sort"
                    data-fork-tab-trigger=""
                  />
                }
              />
            }
          >
            <ArrowUpDownIcon className="size-4" />
          </TooltipTrigger>
          <TooltipPopup side="bottom">{sortLabel}</TooltipPopup>
        </Tooltip>
        <MenuPopup
          align="end"
          data-fork-glass-rim
          data-fork-thread-sort
          data-fork-tab-menu="bot-threads"
          className="min-w-40"
        >
          <MenuRadioGroup
            value={sort}
            onValueChange={(value) => setBotThreadsSort(value as BotWorkSort)}
          >
            {BOT_WORK_SORTS.map((option) => (
              <SidebarChromeRadioItem
                key={option}
                value={option}
                closeOnClick
                className="h-8 min-h-8"
              >
                {BOT_WORK_SORT_LABELS[option]}
              </SidebarChromeRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
    </>
  );
}
