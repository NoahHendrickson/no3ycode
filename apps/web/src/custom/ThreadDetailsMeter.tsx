/**
 * The one meter every bar in the thread details draws: usage limits, context window and machine
 * load. See `.fork/customizations.yaml#fork-thread-details-meters`.
 */
import { cn } from "~/lib/utils";

/** Context and machine load are separate grids; the shared column floors line their bars up. */
export const THREAD_DETAILS_METER_GRID_CLASS =
  "grid grid-cols-[minmax(3.5rem,auto)_minmax(1.5rem,1fr)_minmax(7.5rem,auto)] gap-x-3 text-xs";

const FILL = {
  error: "bg-error",
  warning: "bg-warning",
  strong: "bg-foreground/70",
  muted: "bg-muted-foreground",
} as const;

function Segment(props: {
  readonly span: number;
  readonly fill: number;
  readonly className: string;
}) {
  return (
    <span
      className="relative h-1 min-w-0 basis-0 overflow-hidden rounded-full bg-foreground/10 forced-colors:outline"
      style={{ flexGrow: props.span }}
    >
      {props.fill > 0 ? (
        <span
          className={cn(
            "absolute inset-y-0 start-0 min-w-1 rounded-full forced-colors:bg-[Highlight]",
            props.className,
          )}
          style={{ width: `${Math.min(100, (props.fill / props.span) * 100)}%` }}
        />
      ) : null}
    </span>
  );
}

export function ThreadDetailsMeter({
  fill,
  tone,
  tick = null,
  muted = false,
}: {
  /** From 0 to 100, like `tick`. */
  readonly fill: number;
  readonly tone: "error" | "warning" | null;
  /** A mark on the bar: where an even pace stands, or where the context compacts. */
  readonly tick?: number | null;
  readonly muted?: boolean;
}) {
  const className = FILL[tone ?? (muted ? "muted" : "strong")];
  return (
    <span aria-hidden className="flex h-2 min-w-0 items-center gap-0.5">
      {tick === null ? (
        <Segment span={100} fill={fill} className={className} />
      ) : (
        // The mark sits in a gap between two tracks rather than over one, so it reads on any fill.
        <>
          {tick > 0 ? <Segment span={tick} fill={fill} className={className} /> : null}
          <span className="h-2 w-0.5 shrink-0 rounded-full bg-foreground/60 forced-colors:outline" />
          {tick < 100 ? (
            <Segment span={100 - tick} fill={fill - tick} className={className} />
          ) : null}
        </>
      )}
    </span>
  );
}
