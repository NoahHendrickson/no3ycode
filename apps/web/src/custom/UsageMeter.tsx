/**
 * Limit meters toned by share left (success >= 50%, amber >= 20%, red below).
 * Shared by the Usage view and the composer's quota ring / drawer.
 */
import { usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { createContext, use } from "react";
import { cn } from "~/lib/utils";

export const UsageShowUsedContext = createContext(false);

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
  const showUsed = use(UsageShowUsedContext);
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

/** Circular ring variant of UsageMeter for the composer's quota trigger and drawer: 12px across
    with a 2px stroke (8/3 units of the 16-unit box), the size of the glyphs beside it. */
export function UsageCircleMeter(props: {
  readonly remaining: number | null;
  readonly className?: string;
}) {
  const showUsed = use(UsageShowUsedContext);
  const clamped = props.remaining === null ? null : Math.max(0, Math.min(100, props.remaining));
  const displayed = clamped === null ? 0 : usageLimitDisplayPercent(clamped, showUsed);
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={cn("size-3 shrink-0 -rotate-90", props.className)}
    >
      <circle
        cx="8"
        cy="8"
        r="6.667"
        fill="none"
        strokeWidth="2.667"
        className="stroke-current/25"
      />
      {clamped !== null && displayed > 0 ? (
        <circle
          cx="8"
          cy="8"
          r="6.667"
          fill="none"
          strokeWidth="2.667"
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
