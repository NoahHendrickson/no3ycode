/**
 * The sidebar's Coordinators section — see `.fork/customizations.yaml#fork-coordinator-threads`.
 * Its cards are ordinary thread cards, its children. No plus: a coordinator starts from the new
 * agent screen's Coordinator pill, or from a thread's menu.
 */
import type { ReactNode } from "react";

import { CoordinatorIcon } from "../icons/lucide-hugeicons";
import { SidebarV2ListSection } from "../SidebarV2ListSection";
import type {
  SidebarV2SectionMarkReadSlot,
  SidebarV2SectionTrailing,
} from "../SidebarV2StatusSectionHeader";

export function SidebarV2CoordinatorsSection(props: {
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  readonly followsSection: boolean;
  /** The header's trailing controls: the Compact cards gear. */
  readonly renderTrailing?: SidebarV2SectionTrailing | undefined;
  readonly renderMarkRead?: SidebarV2SectionMarkReadSlot | undefined;
  readonly children: ReactNode;
}) {
  return (
    <SidebarV2ListSection
      data-fork-coordinators-row=""
      label="Coordinators"
      icon={CoordinatorIcon}
      testId="sidebar-v2-coordinators-section-toggle"
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      renderTrailing={props.renderTrailing}
      renderMarkRead={props.renderMarkRead}
      followsSection={props.followsSection}
    >
      {props.children}
    </SidebarV2ListSection>
  );
}
