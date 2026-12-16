/**
 * A thread row's pull request chips — see `.fork/customizations.yaml#fork-sprints` and
 * `#fork-thread-launch-cards`. The sprint and coordinator panel rows and a thread's row in a
 * conversation read and draw them here, so both rows show the same chips.
 */
import {
  botThreadRowChipsShown,
  botThreadRowPullRequests,
} from "@t3tools/client-runtime/fork-bot-digest-links";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts";
import type { ComponentProps, MouseEvent } from "react";

import { PullRequestRowChip, pullRequestLookOf } from "../ComposerPullRequestChip";
import { useThreadRowAutoMerge } from "../threadRowAutoMerge";
import { useBotPullRequestState } from "./BotPullRequestMark";

export type BotThreadRowChip = ComponentProps<typeof PullRequestRowChip> & {
  /** Absent where the chip only shows (Storybook); a chip without one never opens. */
  readonly url?: string;
};

/** The thread's own pull request (its current link, the one attached to it, else its branch's,
    with that one's state read from the shared summaries), then its other merged ones. */
export function useBotThreadRowChips(
  thread: EnvironmentThreadShell | null,
  environmentId: EnvironmentId,
): ReadonlyArray<BotThreadRowChip> {
  const [own = null, ...merged] = thread === null ? [] : botThreadRowPullRequests(thread);
  const { title, ...look } = useBotPullRequestState(own, environmentId);
  const state = useThreadRowAutoMerge(thread, own?.url, look.state);
  if (own === null) return [];
  return [
    { url: own.url, number: own.number, prTitle: title, ...look, state },
    ...merged.map((pr) => ({
      url: pr.url,
      number: pr.number,
      prTitle: pr.snapshot?.title ?? null,
      ...pullRequestLookOf(pr.snapshot),
    })),
  ];
}

/** The chips as a row draws them: buttons that open their PR with `onOpen`, else spans inside the
    row's own button. */
export function BotThreadRowChips(props: {
  readonly chips: ReadonlyArray<BotThreadRowChip>;
  readonly onOpen?: (event: MouseEvent<HTMLElement>, url: string) => void;
  readonly className?: string;
}) {
  const { chips, onOpen } = props;
  const { shown, hidden } = botThreadRowChipsShown(chips);
  if (chips.length === 0) return null;
  return (
    <span className={props.className}>
      {shown.map(({ url, ...chip }, index) => {
        const open =
          onOpen === undefined || url === undefined
            ? null
            : (event: MouseEvent<HTMLElement>) => onOpen(event, url);
        return open === null ? (
          // oxlint-disable-next-line react/no-array-index-key -- positional: own chip, then newest merged
          <PullRequestRowChip key={index} {...chip} render={<span />} />
        ) : (
          <PullRequestRowChip key={url} {...chip} onClick={open} onAuxClick={open} />
        );
      })}
      {hidden > 0 ? (
        <span className="shrink-0 text-muted-foreground tabular-nums">
          <span aria-hidden>+{hidden}</span>
          {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
          <span className="sr-only">{`${hidden} more merged`}</span>
        </span>
      ) : null}
    </span>
  );
}
