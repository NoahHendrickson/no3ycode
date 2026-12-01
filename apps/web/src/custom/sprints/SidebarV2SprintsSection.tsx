/**
 * The sidebar's Sprints section — see `.fork/customizations.yaml#fork-sprints`. The row is a
 * label that folds the section. Its cards are ordinary thread cards, its
 * children.
 */
import type { ReactNode } from "react";

import { Package04Icon } from "../icons/lucide-hugeicons";
import { SidebarV2ListSection } from "../SidebarV2ListSection";

export function SidebarV2SprintsSection(props: {
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  /** The header's trailing controls (the list's view settings). */
  readonly renderTrailing?: ((onMenuOpenChange: (open: boolean) => void) => ReactNode) | undefined;
  readonly children: ReactNode;
}) {
  return (
    <SidebarV2ListSection
      data-fork-sprints-row=""
      label="Sprints"
      icon={Package04Icon}
      testId="sidebar-v2-sprints-section-toggle"
      collapsed={props.collapsed}
      onToggleCollapsed={props.onToggleCollapsed}
      renderTrailing={props.renderTrailing}
      followsSection={false}
    >
      {props.children}
    </SidebarV2ListSection>
  );
}
