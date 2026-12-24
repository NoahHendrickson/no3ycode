/**
 * Asking launched threads to merge their PRs from the conversation — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The ready-to-merge card, a merge card's
 * lines and its Merge all share it, on web and iOS: which PRs can be merged from there, the
 * sending, and which merges were sent.
 */
import type { EnvironmentId, ProjectId, RunId } from "@t3tools/contracts/baseSchemas";
import type { PullRequestDetail, PullRequestMergeMethod } from "@t3tools/contracts/pullRequest";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type {
  ThreadPullRequestKey,
  ThreadPullRequestLink,
} from "@t3tools/contracts/threadPullRequest";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { threadMergeAfterRequestText, threadMergeRequestText } from "./forkThreadLaunches.ts";
import { sourceControlClients, UNKNOWN_SOURCE_CONTROL_CLIENT } from "./sourceControlClients.ts";
import type { ForkMergeCardLine } from "./forkTimelineCards.ts";
import { selectEnvironmentQueryData } from "./state/runtime.ts";

/** A merge to ask a thread for, with the thread's latest run as it is sent: "Sent" holds until
    the thread picks the message up (a new latest run). */
export interface MergeRequest {
  readonly threadRef: ScopedThreadRef;
  readonly link: ThreadPullRequestKey & { readonly url: string };
  readonly latestRunId: RunId | null;
}

export const forkMergeRequestOf = (line: ForkMergeCardLine): MergeRequest => ({
  threadRef: line.threadRef,
  link: line.pr,
  latestRunId: line.latestRunId,
});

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

/** Open PRs of one project. */
export interface ForkMergeTargets {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly links: ReadonlyArray<ThreadPullRequestKey & { readonly url: string }>;
}

const NOT_OFFERED = Atom.make<boolean | "unknown">(false);

/** A client's merge rules, read from the PR details its other PR controls load. */
export function createForkMergeRules<E>(
  detailAtom: (target: {
    readonly environmentId: EnvironmentId;
    readonly input: ThreadPullRequestKey & {
      readonly projectId: ProjectId;
      readonly allowStale: false;
    };
  }) => Atom.Atom<AsyncResult.AsyncResult<PullRequestDetail, E>>,
) {
  const detailOf = (
    { environmentId, projectId }: Pick<ForkMergeTargets, "environmentId" | "projectId">,
    { host, repository, number }: ThreadPullRequestKey,
  ) =>
    detailAtom({
      environmentId,
      input: { projectId, host, repository, number, allowStale: false },
    });

  // Keyed by value: Effect compares plain objects structurally.
  const offers = Atom.family((targets: ForkMergeTargets) =>
    Atom.make((get): boolean | "unknown" => {
      let unknown = false;
      for (const link of targets.links) {
        const armed = forkAutoMergeDetail(get(detailOf(targets, link)));
        if (armed === "unknown") unknown = true;
        else if (armed !== null) return false;
      }
      return unknown ? "unknown" : true;
    }),
  );

  return {
    /** Whether the owner can ask for these PRs' merges from the conversation: their host merges,
        and is not set to merge any on its own. "unknown" while auto-merge has yet to answer. */
    offersAtom: ({ environmentId, projectId, links }: ForkMergeTargets) =>
      links.length > 0 && links.every(forkHostMerges)
        ? offers({
            environmentId,
            projectId,
            links: links.map(({ host, repository, number, url }) => ({
              host,
              repository,
              number,
              url,
            })),
          })
        : NOT_OFFERED,
    /** How to merge `link`: the first of `preferred` its repository allows, else one it does. */
    method: (
      registry: AtomRegistry.AtomRegistry,
      project: Pick<ForkMergeTargets, "environmentId" | "projectId">,
      link: ThreadPullRequestKey,
      preferred: ReadonlyArray<PullRequestMergeMethod | null | undefined>,
    ): PullRequestMergeMethod => {
      const detail = selectEnvironmentQueryData(registry.get(detailOf(project, link)));
      const wanted = [...preferred, "squash" as const].filter((method) => method != null);
      const allowed =
        detail?.capabilities.mergeMethods.filter((method) => detail.mergeCapabilities[method]) ??
        [];
      return wanted.find((method) => allowed.includes(method)) ?? allowed[0] ?? wanted[0]!;
    },
  };
}

/** Merge all over ready lines, given what offersAtom says of them, and whether each line offers
    its own Merge PR instead: whenever Merge all cannot go, so a thread at work or a queue never
    leaves a ready PR with nothing to press. */
export function forkMergeAllGate(
  lines: ReadonlyArray<ForkMergeCardLine> | null,
  offers: boolean | "unknown",
): { readonly enabled: boolean; readonly linesMerge: boolean } {
  const allReady = forkAllReady(lines);
  return { enabled: allReady && offers === true, linesMerge: !allReady || offers === false };
}

/** Whether Merge all could take these lines; their auto-merge is only worth asking about then. */
export function forkAllReady(
  lines: ReadonlyArray<ForkMergeCardLine> | null,
): lines is ReadonlyArray<ForkMergeCardLine> {
  return lines !== null && lines.every((line) => line.stage.kind === "ready");
}

/** Asks threads of one project to merge, in order: the first now, each later one once the PR
    before it has merged. The owner's click is the approval; each thread checks once more first.
    Stops at a failed send, since a later thread would wait on a PR nobody merges, and returns the
    words for it; null when all were sent. */
export async function sendForkMerges(
  registry: AtomRegistry.AtomRegistry,
  requests: ReadonlyArray<MergeRequest>,
  methodOf: (request: MergeRequest) => PullRequestMergeMethod,
  tellThread: (threadRef: ScopedThreadRef, text: string) => Promise<boolean>,
): Promise<{ readonly title: string; readonly description: string } | null> {
  // All marked before the first send: a line's own Merge PR, shown should the batch stop reading
  // ready while it goes out, would ask its thread to merge out of order.
  registry.update(forkSentMergesAtom, (sent) => ({
    ...sent,
    ...Object.fromEntries(requests.map((request) => [sentKey(request), request.latestRunId])),
  }));
  for (const [index, request] of requests.entries()) {
    const method = methodOf(request);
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
