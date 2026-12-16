import * as Schema from "effect/Schema";
import { T, useGT, Var } from "gt-react";

import { ThreadDetailsControl } from "~/components/chat/ThreadDetailsControl";
import { Button } from "~/components/ui/button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { XIcon } from "./icons/lucide-hugeicons";

const Dismissed = Schema.NullOr(Schema.Literal(true));

export function useThreadOrigin(threadKey: string, origin: string | null, floating: boolean) {
  const gt = useGT();
  const key = `t3code:fork:thread-origin-dismissed:${threadKey}`;
  const [dismissed, setDismissed] = useLocalStorage(key, null, Dismissed);
  if (!origin) return null;
  const label = (
    <T>
      From <Var>{origin}</Var>
    </T>
  );
  if (dismissed) {
    const row = (
      <div
        data-thread-details-block="origin"
        className="border-border/65 p-2 group-has-[[data-thread-details-unit]_[data-thread-details-block]:not(:empty)]/details-items:border-t"
      >
        <ThreadDetailsControl multiline onClick={() => setDismissed(null)}>
          <span className="min-w-0 whitespace-normal wrap-anywhere">
            {label}
            <span className="block text-xs text-muted-foreground">
              <T>Show in header</T>
            </span>
          </span>
        </ThreadDetailsControl>
      </div>
    );
    return { details: { origin, row } };
  }
  const dismissLabel = gt`Dismiss origin badge`;
  return {
    header: (
      <span className="inline-flex h-6 max-w-1/2 shrink-0 items-center gap-1 rounded-(--control-radius) bg-secondary px-2 text-sm font-normal text-secondary-foreground">
        <SharedTooltipTrigger
          render={<span className="truncate" />}
          label={
            <T>
              Started by an agent on <Var>{origin}</Var> through a linked environment.
            </T>
          }
        >
          {label}
        </SharedTooltipTrigger>
        {!floating && (
          <SharedTooltipTrigger
            label={dismissLabel}
            render={
              <Button
                size="icon-micro"
                variant="ghost-tint"
                aria-label={dismissLabel}
                onClick={() => setDismissed(true)}
              />
            }
          >
            <XIcon aria-hidden className="size-3.5" />
          </SharedTooltipTrigger>
        )}
      </span>
    ),
  };
}
