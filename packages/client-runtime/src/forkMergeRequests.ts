/**
 * Asking launched threads to merge their PRs from the conversation — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The ready-to-merge card, a merge card's
 * lines and its Merge all share it, on web and iOS: which PRs can be merged from there, the
 * sending, and which merges were sent.
 */
import type {
  PullRequestDetail,
  PullRequestMergeMethod,
  RunId,
  ScopedThreadRef,
  ThreadPullRequestLink,
} from "@t3tools/contracts";
import { type AsyncResult, Atom, type AtomRegistry } from "effect/reactivity";

import { threadMergeAfterRequestText, threadMergeRequestText } from "./forkThreadLaunches.ts";
import { sourceControlClients, UNKNOWN_SOURCE_CONTROL_CLIENT } from "./sourceControlClients.ts";
import { selectEnvironmentQueryData } from "./state/runtime.ts";

/** A merge to ask a thread for, with the thread's latest run as it is sent: "Sent" holds until
    the thread picks the message up (a new latest run). */
export interface MergeRequest {
  readonly threadRef: ScopedThreadRef;
  readonly link: { readonly number: number; readonly url: string };
  readonly latestRunId: RunId | null;
}

type SentMerges = Readonly<Record<string, RunId | null>>;

/** Merges sent, each with its thread's latest run when sent: outside the cards, since both apps
    remount a conversation's rows. */
export const forkSentMergesAtom = Atom.make<SentMerges>({}).pipe(
  Atom.keepAlive,
  Atom.withLabel("fork-merge-requests:sent"),
);

const sentKey = ({ threadRef, link }: MergeRequest) =>
  `${threadRef.environmentId}:${threadRef.threadId}:${link.url}`;

/** Whether a merge of any of `requests` was sent and its thread has not picked it up yet. */
export function forkMergeSent(sent: SentMerges, requests: ReadonlyArray<MergeRequest>): boolean {
  return requests.some((request) => {
    const key = sentKey(request);
    return key in sent && sent[key] === request.latestRunId;
  });
}

/** Whether the PR's host can merge it. */
export function forkHostMerges(link: Pick<ThreadPullRequestLink, "url">): boolean {
  return (
    sourceControlClients.findByChangeRequestUrl(link.url) ?? UNKNOWN_SOURCE_CONTROL_CLIENT
  ).changeRequestActions.has("merge");
}

/** The open PR's detail when its host is set to merge it on its own; null when it is not, "unknown"
    until the detail answers. */
export function forkAutoMergeDetail<E>(
  result: AsyncResult.AsyncResult<PullRequestDetail, E>,
): PullRequestDetail | "unknown" | null {
  if (result._tag === "Initial") return "unknown";
  const detail = selectEnvironmentQueryData(result);
  return detail?.state === "open" && detail.autoMergeEnabled === true ? detail : null;
}

/** Asks threads of one project to merge, in order: the first now, each later one once the PR
    before it has merged. The owner's click is the approval; each thread checks once more first.
    Stops at a failed send, since a later thread would wait on a PR nobody merges, and returns the
    words for it; null when all were sent. */
export async function sendForkMerges(
  registry: AtomRegistry.AtomRegistry,
  requests: ReadonlyArray<MergeRequest>,
  method: PullRequestMergeMethod,
  tellThread: (threadRef: ScopedThreadRef, text: string) => Promise<boolean>,
): Promise<{ readonly title: string; readonly description: string } | null> {
  // All marked before the first send: a line's own Merge PR, shown should the batch stop reading
  // ready while it goes out, would ask its thread to merge out of order.
  registry.update(forkSentMergesAtom, (sent) => ({
    ...sent,
    ...Object.fromEntries(requests.map((request) => [sentKey(request), request.latestRunId])),
  }));
  for (const [index, request] of requests.entries()) {
    const before = index === 0 ? null : requests[index - 1]!.link;
    const text =
      before === null
        ? threadMergeRequestText(request.link, method)
        : threadMergeAfterRequestText(request.link, before, method);
    if (await tellThread(request.threadRef, text)) continue;
    const unsent = new Set(requests.slice(index).map(sentKey));
    registry.update(forkSentMergesAtom, (sent) =>
      Object.fromEntries(Object.entries(sent).filter(([key]) => !unsent.has(key))),
    );
    /* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
    return requests.length === 1
      ? {
          title: "Could not send the merge to the thread",
          description: "Try again, or open the thread and ask it there.",
        }
      : {
          title: `Could not send the merge for #${request.link.number}`,
          description:
            index === requests.length - 1
              ? "Merge it from its line, or ask its thread."
              : "The PRs after it were not sent either. Merge them from their lines, or ask their threads.",
        };
    /* oxlint-enable t3code/no-untranslated-copy */
  }
  return null;
}
