/**
 * A sidebar list section of thread cards — the Sprints row (`fork-sprints`) and the Coordinators
 * row (`fork-coordinator-threads`): a status section header that folds it, and its cards, the
 * caller's children.
 */
import * as Schema from "effect/Schema";
import { type ComponentType, type ReactNode, useState } from "react";

import { TooltipProvider } from "~/components/ui/tooltip";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";

import { SIDEBAR_V2_CARD_ALIGNMENT, sidebarV2SectionLead } from "./sidebarV2CardAlignment";
import { SidebarChromeGroup } from "./SidebarChromeButton";
import { HostSectionEngagedContext } from "./SidebarV2SectionMarkRead";
import {
  SidebarV2StatusSectionHeader,
  type SidebarV2SectionTrailing,
} from "./SidebarV2StatusSectionHeader";

type ListSectionKey = "sprints" | "coordinators" | "threads";

const COLLAPSED_SECTIONS_STORAGE_KEY = "t3code:fork:sidebar-v2-collapsed-list-sections:v1";
// "bots" stays readable: devices that folded the removed Petals section saved it, and a value
// that fails to decode would unfold every section.
const CollapsedSections = Schema.Array(
  Schema.Literals(["bots", "sprints", "coordinators", "threads"]),
);
const NONE_COLLAPSED: ReadonlyArray<ListSectionKey | "bots"> = [];

/** Which list sections are folded, per device like the other collapse stores. */
export function useSidebarV2CollapsedListSections(): readonly [
  (section: ListSectionKey) => boolean,
  (section: ListSectionKey) => void,
] {
  const [collapsed, setCollapsed] = useLocalStorage(
    COLLAPSED_SECTIONS_STORAGE_KEY,
    NONE_COLLAPSED,
    CollapsedSections,
  );
  return [
    (section) => collapsed.includes(section),
    (section) =>
      setCollapsed((previous) =>
        previous.includes(section)
          ? previous.filter((entry) => entry !== section)
          : [...previous, section],
      ),
  ];
}

export function SidebarV2ListSection(props: {
  readonly label: string;
  /** Ahead of the label, in its ink. */
  readonly icon?: ComponentType<{ readonly className?: string }> | undefined;
  readonly testId: string;
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  /** Under another section rather than the action rows: the status sections' pitch, not 24. */
  readonly followsSection: boolean;
  /** The header's trailing controls, as a status header takes them. */
  readonly renderTrailing?: SidebarV2SectionTrailing | undefined;
  readonly children: ReactNode;
  /** The section's hook for styles and tests, e.g. `data-fork-sprints-row`. */
  readonly [dataAttribute: `data-${string}`]: string | undefined;
}) {
  const {
    label,
    icon,
    testId,
    collapsed,
    onToggleCollapsed,
    followsSection,
    renderTrailing,
    children,
    ...data
  } = props;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <SidebarChromeGroup
      {...data}
      className={sidebarV2SectionLead(followsSection)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {/* The thread list's tooltip timing, so a card's hover card opens like a thread's. */}
      <TooltipProvider delay={150} closeDelay={0} timeout={400}>
        {/* The status sections' header and list gap, so these sections read as one of them. */}
        <ul role="presentation" className={cn("flex flex-col", SIDEBAR_V2_CARD_ALIGNMENT.listGap)}>
          <HostSectionEngagedContext value={hovered || focused}>
            <SidebarV2StatusSectionHeader
              section={{ label, testId, icon }}
              isFirst
              collapsed={collapsed}
              onToggleCollapsed={onToggleCollapsed}
              renderTrailing={renderTrailing}
            />
          </HostSectionEngagedContext>
          {children}
        </ul>
      </TooltipProvider>
    </SidebarChromeGroup>
  );
}
