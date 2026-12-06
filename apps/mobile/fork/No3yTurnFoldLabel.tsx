/**
 * A finished turn's fold label on iOS, as the Mac's ForkTurnFoldLabel draws it: what the turn did,
 * cut to one line, and its time, which always shows. Without a summary it is upstream's label. See
 * `.fork/customizations.yaml#fork-turn-fold-summary`.
 */
import type { ForkTurnFoldSummary } from "@t3tools/client-runtime/fork-turn-fold-summary";

import { AppText as Text } from "../src/components/ui/AppText";
import { cn } from "../src/lib/cn";

export function No3yTurnFoldLabel(props: {
  readonly label: string;
  readonly summary: ForkTurnFoldSummary | undefined;
  readonly error: string | null;
  readonly className: string;
}) {
  const { summary } = props;
  if (summary === undefined) {
    return (
      <Text numberOfLines={1} className={cn("shrink", props.className)}>
        {props.label}
        {props.error ? ` · ${props.error}` : ""}
      </Text>
    );
  }
  return (
    <>
      <Text numberOfLines={1} className={cn("shrink", props.className)}>
        {summary.text}
      </Text>
      {summary.duration === null ? null : (
        <Text numberOfLines={1} className={cn("-ml-1 shrink-0", props.className)}>
          {`· ${summary.duration}`}
        </Text>
      )}
    </>
  );
}
