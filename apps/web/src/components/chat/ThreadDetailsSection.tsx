import type { ComponentProps, ReactNode } from "react";

import { cn } from "../../lib/utils";
/* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */
import { THREAD_DETAILS_PANEL_INSET_CLASS } from "./threadDetailsPanelStyles";
/* fork:end fork-thread-details-alignment */

export function ThreadDetailsSection({
  headingId,
  title,
  actions,
  separated = true,
  showHeading = true,
  children,
  ...props
}: Omit<ComponentProps<"section">, "className" | "style" | "title" | "aria-labelledby"> & {
  headingId: string;
  title: string;
  actions?: ReactNode;
  separated?: boolean;
  showHeading?: boolean;
}) {
  return (
    <section
      {...props}
      aria-labelledby={showHeading ? headingId : undefined}
      aria-label={showHeading ? undefined : title}
      // A row can still render nothing (a fresh draft quiets Git actions), so an empty section
      // collapses, and a divider only follows a section that has content.
      className={cn(
        "px-2 pt-2 pb-2.5 has-[>div:last-child:empty]:hidden",
        separated && "border-border/65 [section:not(:has(>div:last-child:empty))~&]:border-t",
      )}
    >
      <div
        className={cn(
          /* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */
          "mb-1 flex min-h-8 min-w-0 items-center justify-between gap-2",
          THREAD_DETAILS_PANEL_INSET_CLASS,
          /* fork:end fork-thread-details-alignment */
          !showHeading && "hidden",
        )}
      >
        <h3
          id={headingId}
          className="min-w-0 truncate text-2xs font-medium text-muted-foreground select-none"
        >
          {title}
        </h3>
        {/* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */}
        {actions ? <div className="-me-1 flex shrink-0 items-center gap-1">{actions}</div> : null}
        {/* fork:end fork-thread-details-alignment */}
      </div>
      {children}
    </section>
  );
}
