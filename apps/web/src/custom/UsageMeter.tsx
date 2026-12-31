/**
 * Limit meters toned by share left (success >= 50%, amber >= 20%, red below).
 * Shared by the Usage view and the composer's quota ring / drawer.
 */
import { usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { useClientSettings } from "~/hooks/useSettings";
import { cn } from "~/lib/utils";

function toneClassName(remaining: number): string {
  if (remaining >= 50) return "text-success";
  if (remaining >= 20) return "text-amber-500 dark:text-yellow-200";
  return "text-destructive";
}

export function UsageMeter(props: {
  readonly remaining: number | null;
  readonly className?: string;
  readonly fillClassName?: string;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  return (
    <span className={cn("relative block overflow-hidden rounded-full bg-muted", props.className)}>
      {props.remaining === null ? null : (
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-0 left-0 rounded-full bg-current transition-[color,opacity]",
            toneClassName(props.remaining),
            props.fillClassName,
          )}
          style={{
            width: `${usageLimitDisplayPercent(props.remaining, showUsed)}%`,
          }}
        />
      )}
    </span>
  );
}

/** 2px bands in the 16-unit box, at each size the ring is drawn. */
const RING_SIZES = {
  sm: { className: "size-3", radius: 6.667, strokeWidth: 2.667 },
  md: { className: "size-3.5", radius: 6.857, strokeWidth: 2.286 },
} as const;

/** Circular ring variant of UsageMeter: 14px (`md`) on the composer's quota trigger, the size of
    the glyphs beside it, and 12px (`sm`) in lists. */
export function UsageCircleMeter(props: {
  readonly size?: keyof typeof RING_SIZES;
  readonly showUsed: boolean;
  readonly remaining: number | null;
  readonly className?: string;
}) {
  const clamped = props.remaining === null ? null : Math.max(0, Math.min(100, props.remaining));
  const displayed = clamped === null ? 0 : usageLimitDisplayPercent(clamped, props.showUsed);
  const ring = RING_SIZES[props.size ?? "sm"];
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={cn(ring.className, "shrink-0 -rotate-90", props.className)}
    >
      <circle
        cx="8"
        cy="8"
        r={ring.radius}
        fill="none"
        strokeWidth={ring.strokeWidth}
        className="stroke-current/25"
      />
      {clamped !== null && displayed > 0 ? (
        <circle
          cx="8"
          cy="8"
          r={ring.radius}
          fill="none"
          strokeWidth={ring.strokeWidth}
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset={100 - displayed}
          strokeLinecap="round"
          className={cn(
            "stroke-current transition-[stroke-dashoffset,color] duration-200 ease-out motion-reduce:transition-none",
            toneClassName(clamped),
          )}
        />
      ) : null}
    </svg>
  );
}
