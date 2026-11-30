/**
 * A sidebar list section of thread cards — the Sprints row (`fork-sprints`) and the Coordinators
 * row (`fork-coordinator-threads`): a heading whose label folds it, and its cards, the caller's
 * children.
 */
import * as Schema from "effect/Schema";
import type { ComponentType, ReactNode } from "react";

import { TooltipProvider } from "~/components/ui/tooltip";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { cn } from "~/lib/utils";

import { SIDEBAR_V2_CARD_ALIGNMENT } from "./sidebarV2CardAlignment";
import { SidebarChromeGroup } from "./SidebarChromeButton";
import { SidebarV2SectionLabel } from "./SidebarV2SectionLabel";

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
  /** Ahead of the label, in its ink (SidebarV2SectionLabel). */
  readonly icon?: ComponentType<{ readonly className?: string }> | undefined;
  readonly testId: string;
  readonly collapsed: boolean;
  readonly onToggleCollapsed: () => void;
  /** Under another section rather than the action rows: the status sections' pitch, not 24. */
  readonly followsSection?: boolean | undefined;
  readonly children: ReactNode;
  /** The section's hook for styles and tests, e.g. `data-fork-sprints-row`. */
  readonly [dataAttribute: `data-${string}`]: string | undefined;
}) {
  const { label, icon, testId, collapsed, onToggleCollapsed, followsSection, children, ...data } =
    props;
  return (
    <SidebarChromeGroup
      {...data}
      className={followsSection ? SIDEBAR_V2_CARD_ALIGNMENT.sectionLead : "mt-6"}
    >
      <div className="flex min-h-8 items-center gap-1.5 px-3">
        <span role="heading" aria-level={2} className="min-w-0 flex-1 truncate text-left">
          <SidebarV2SectionLabel
            collapsed={collapsed}
            onToggle={onToggleCollapsed}
            testId={testId}
            icon={icon}
          >
            {label}
          </SidebarV2SectionLabel>
        </span>
      </div>
      {/* The thread list's tooltip timing, so a card's hover card opens like a thread's. */}
      <TooltipProvider delay={150} closeDelay={0} timeout={400}>
        <ul
          role="presentation"
          // Header to first card is one list gap, as under a status section header.
          className={cn("mt-0.5 flex flex-col empty:mt-0", SIDEBAR_V2_CARD_ALIGNMENT.listGap)}
        >
          {children}
        </ul>
      </TooltipProvider>
    </SidebarChromeGroup>
  );
}
