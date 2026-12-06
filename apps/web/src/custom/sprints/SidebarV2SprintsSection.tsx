/**
 * The sidebar's Sprints section — see `.fork/customizations.yaml#fork-sprints`. A status
 * section header folds it (SidebarV2ListSection). Its cards are ordinary thread cards, its
 * children.
 */
import type { ReactNode } from "react";

import { StructureFolderIcon } from "../icons/lucide-hugeicons";
import { SidebarV2ListSection } from "../SidebarV2ListSection";
import type {
  SidebarV2SectionMarkReadSlot,
  SidebarV2SectionTrailing,
} from "../SidebarV2StatusSectionHeader";

export function SidebarV2SprintsSection(props: {
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  /** The header's trailing controls: the Compact cards gear. */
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
