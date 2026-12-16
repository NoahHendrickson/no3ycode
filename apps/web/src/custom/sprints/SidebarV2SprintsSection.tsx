/**
 * The sidebar's Sprints section — see `.fork/customizations.yaml#fork-sprints`. A status
 * section header folds it (SidebarV2ListSection). Its cards are ordinary thread cards, its
 * children.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { MenuGroup, MenuGroupLabel, MenuSeparator } from "~/components/ui/menu";

import { StructureFolderIcon } from "../icons/lucide-hugeicons";
import { OptionCheckboxItem } from "../SidebarV2ChromeRows";
import { SidebarV2ListSection } from "../SidebarV2ListSection";
import { useSidebarV2CollapsedKeys } from "../sidebarV2ProjectGrouping";
import type {
  SidebarV2SectionMarkReadSlot,
  SidebarV2SectionTrailing,
} from "../SidebarV2StatusSectionHeader";
import { SprintTile } from "./SprintTile";

const isKey = (key: string): key is string => key.length > 0;
const sprintKey = (sprint: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(sprint.environmentId, sprint.id));

export function useSidebarSprintVisibility(sprints: readonly EnvironmentThreadShell[]) {
  const [hidden, toggle] = useSidebarV2CollapsedKeys(
    "t3code:fork:sidebar-v2-hidden-sprints:v1",
    isKey,
  );
  return {
    shownSprints: sprints.filter((sprint) => !hidden.has(sprintKey(sprint))),
    visibilityMenu: <SprintVisibilityItems sprints={sprints} hidden={hidden} toggle={toggle} />,
  };
}

function SprintVisibilityItems(props: {
  readonly sprints: readonly EnvironmentThreadShell[];
  readonly hidden: ReadonlySet<string>;
  readonly toggle: (key: string) => void;
}) {
  const gt = useGT();
  return (
    <>
      <MenuSeparator className="-mx-1" />
      <MenuGroup className="max-w-72">
        <MenuGroupLabel>{gt`Show in sidebar`}</MenuGroupLabel>
        {props.sprints.map((sprint) => {
          const key = sprintKey(sprint);
          return (
            <OptionCheckboxItem
              key={key}
              checked={!props.hidden.has(key)}
              onCheckedChange={() => props.toggle(key)}
              testId={`sidebar-v2-sprint-visibility-${key}`}
            >
              <span className="flex items-center gap-2">
                <SprintTile sprint={sprint} size={16} />
                <span className="truncate">{sprint.title}</span>
              </span>
            </OptionCheckboxItem>
          );
        })}
      </MenuGroup>
    </>
  );
}

export function SidebarV2SprintsSection(props: {
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  /** The Projects header's View settings menu. */
  readonly renderTrailing?: SidebarV2SectionTrailing | undefined;
  readonly renderMarkRead?: SidebarV2SectionMarkReadSlot | undefined;
  readonly children: ReactNode;
}) {
  return (
    <SidebarV2ListSection
      data-fork-sprints-row=""
      label="Projects"
      icon={StructureFolderIcon}
      testId="sidebar-v2-sprints-section-toggle"
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      renderTrailing={props.renderTrailing}
      renderMarkRead={props.renderMarkRead}
      followsSection={false}
    >
      {props.children}
    </SidebarV2ListSection>
  );
}
