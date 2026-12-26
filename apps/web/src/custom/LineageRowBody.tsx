/**
 * A row in the thread details' Lineage, drawn as the transcript draws a subagent: the provider's
 * mark with the status in its corner, then "<title> · 2m" on one muted line. See
 * `.fork/customizations.yaml#fork-lineage-status`.
 */
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { lineageStatusMark, lineageStatusReplacesTime } from "./lineageStatus";
import { SidebarV2StatusBadge } from "./SidebarV2StatusIndicator";

export function LineageRowBody({
  icon,
  title,
  status = null,
  statusLabel = "",
  elapsed,
  place,
  seed,
  instanceBadge = false,
  stoppable = false,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly status?: string | null | undefined;
  /** The status in words: read out, and shown where a time would say nothing. */
  readonly statusLabel?: string;
  readonly elapsed?: ReactNode;
  /** The linked environment the thread lives on. */
  readonly place?: ReactNode;
  readonly seed: string;
  /** Marks sit above the logo when any row in the list has account initials below it. */
  readonly instanceBadge?: boolean;
  /** Keeps the text clear of the row's stop button while that shows. */
  readonly stoppable?: boolean;
}) {
  const mark = lineageStatusMark(status, statusLabel);
  const detail = lineageStatusReplacesTime(status) ? statusLabel : elapsed;
  return (
    <>
      <SidebarV2StatusBadge
        status={mark ? { mark, seed, celebrate: false } : undefined}
        className={cn(
          "w-auto min-w-4",
          instanceBadge && "[&>:nth-child(2)]:-top-1 [&>:nth-child(2)]:bottom-auto",
        )}
      >
        {icon}
      </SidebarV2StatusBadge>
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1 text-left leading-5 font-normal text-muted-foreground",
          stoppable &&
            "group-focus-within:pe-6 group-hover:pe-6 pointer-coarse:pe-6 [@media(hover:none)]:pe-6",
        )}
      >
        <span className="min-w-0 truncate text-foreground" dir={textDirection(title)}>
          {title}
        </span>
        {place ? <span className="max-w-1/2 shrink-0 truncate">{place}</span> : null}
        {detail ? <span className="shrink-0 tabular-nums">· {detail}</span> : null}
        {status !== null && detail !== statusLabel ? (
          <span className="sr-only">{statusLabel}</span>
        ) : null}
      </span>
    </>
  );
}
