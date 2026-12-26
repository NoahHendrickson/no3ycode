/**
 * A row in the thread details' Lineage, drawn as the transcript draws a subagent: the provider's
 * mark with the status in its corner, then "<title> · 2m" on one muted line. See
 * `.fork/customizations.yaml#fork-lineage-status`.
 */
import { useMessages } from "gt-react";
import type { ReactNode } from "react";

import { threadRelationshipStatusLabel } from "~/components/chat/ThreadRelationshipIcon";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { lineageStatusMark, lineageStatusReplacesTime } from "./lineageStatus";
import { SidebarV2StatusBadge } from "./SidebarV2StatusIndicator";

export function LineageRowBody({
  icon,
  title,
  status = null,
  elapsed,
  place,
  seed,
  instanceBadge = false,
  stoppable = false,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly status?: string | null;
  readonly elapsed?: ReactNode;
  /** The linked environment the thread lives on. */
  readonly place?: ReactNode;
  readonly seed: string;
  /** Marks sit above the logo when any row in the list has account initials below it. */
  readonly instanceBadge?: boolean;
  /** Keeps room for the row's stop button, so the text holds still when it shows. */
  readonly stoppable?: boolean;
}) {
  const label = threadRelationshipStatusLabel(status, useMessages());
  const mark = lineageStatusMark(status, label);
  const worded =
    status !== null && mark === null && (lineageStatusReplacesTime(status) || !elapsed);
  const detail = worded ? label : elapsed;
  return (
    <>
      <SidebarV2StatusBadge
        status={mark ? { mark, seed, celebrate: false } : undefined}
        className="w-auto min-w-4"
        markPlacement={instanceBadge ? "top" : "bottom"}
      >
        {icon}
      </SidebarV2StatusBadge>
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1 text-left leading-5 font-normal text-muted-foreground",
          stoppable && "pe-6",
        )}
      >
        <span className="min-w-0 truncate text-foreground" dir={textDirection(title)}>
          {title}
        </span>
        {place ? <span className="max-w-1/2 shrink-0 truncate">{place}</span> : null}
        {detail ? <span className="shrink-0 tabular-nums">· {detail}</span> : null}
        {status !== null && !worded ? <span className="sr-only">{label}</span> : null}
      </span>
    </>
  );
}
