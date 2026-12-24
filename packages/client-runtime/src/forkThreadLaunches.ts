/**
 * A thread an agent started with `t3_thread_launch`, read from its tool call — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The wire keeps only the `threadId` of
 * the tool's result (compactDynamicToolOutput), so the title comes from the call's input. Shared
 * by the Mac (threadLaunchCards, which places the rows in its timeline) and iOS.
 */
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItemStatus } from "@t3tools/contracts/orchestrationV2";
import type { PullRequestMergeMethod } from "@t3tools/contracts/pullRequest";
import { hasThreadLinks, replaceThreadLinks } from "@t3tools/shared/threadLinks";
import { resolveT3McpToolId } from "@t3tools/shared/t3McpToolPresentation";
import { compactDynamicToolOutput } from "@t3tools/shared/toolOutput";

export interface ForkThreadLaunch {
  /** The input's title; null when an oversized input was cut down on the wire. */
  readonly title: string | null;
  /** Null until the call returns, or when it failed. */
  readonly threadId: ThreadId | null;
  /** Another machine the thread was started on; null for this one. */
  readonly environmentId: EnvironmentId | null;
  readonly callStatus: "starting" | "started" | "failed";
}

const IN_FLIGHT = new Set<OrchestrationV2TurnItemStatus>(["idle", "pending", "running", "waiting"]);

function stringField(input: unknown, key: string): string | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export function forkThreadLaunchFromToolItem(item: {
  readonly toolName: string | null | undefined;
  readonly input: unknown;
  readonly output?: unknown;
  readonly status: OrchestrationV2TurnItemStatus;
}): ForkThreadLaunch | undefined {
  if (resolveT3McpToolId(item.toolName) !== "t3_thread_launch") return undefined;
  const output = compactDynamicToolOutput(item.output);
  const threadId = output?.isError ? null : ((output?.threadId as ThreadId | undefined) ?? null);
  const callStatus = IN_FLIGHT.has(item.status)
    ? "starting"
    : item.status === "completed" && threadId !== null
      ? "started"
      : "failed";
  return {
    title: stringField(item.input, "title"),
    threadId: callStatus === "started" ? threadId : null,
    environmentId: stringField(item.input, "environmentId") as EnvironmentId | null,
    callStatus,
  };
}

export function forkThreadLaunchesEqual(
  a: ForkThreadLaunch,
  b: ForkThreadLaunch | undefined,
): boolean {
  return (
    b !== undefined &&
    a.title === b.title &&
    a.threadId === b.threadId &&
    a.environmentId === b.environmentId &&
    a.callStatus === b.callStatus
  );
}

/** The card's "what it is doing" line: the first line of the thread's latest message, as plain
    text (markdown marks dropped), or null when it has nothing to say. */
export function threadLaunchActivityLine(text: string | null | undefined): string | null {
  if (text == null) return null;
  const line = text
    .split("\n")
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate !== "" && !candidate.startsWith("```"));
  if (line === undefined) return null;
  const plain = line
    .replace(/^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]+/g, "")
    .trim();
  return plain === "" ? null : plain;
}

export type MessageText = { readonly text: string };
const linkedThreadIdsByMessage = new WeakMap<MessageText, ReadonlySet<ThreadId>>();

/** The thread ids a reply's chips name, parsed once per message object. Uses `replaceThreadLinks`
    as a visitor to read `ThreadLink`s without an environment, collecting both written and
    percent-decoded ids as `threadLinkCandidates` does (matched by thread id across environments). */
export function linkedThreadIds(message: MessageText): ReadonlySet<ThreadId> {
  let ids = linkedThreadIdsByMessage.get(message);
  if (ids === undefined) {
    const found = new Set<ThreadId>();
    if (hasThreadLinks(message.text)) {
      replaceThreadLinks(message.text, (link) => {
        found.add(link.threadId);
        try {
          const decoded = decodeURIComponent(link.threadId);
          if (decoded !== link.threadId && decoded !== "") found.add(decoded as ThreadId);
        } catch {
          // Malformed escapes keep only the written id.
        }
        return undefined;
      });
    }
    ids = found;
    linkedThreadIdsByMessage.set(message, ids);
  }
  return ids;
}

/** What the ready-to-merge card's Merge PR sends the thread that owns the PR: the owner's approval,
    with the thread's own last check before it merges, by the method the PR list would use. */
export function threadMergeRequestText(
  link: { readonly number: number; readonly url: string },
  method: PullRequestMergeMethod,
): string {
  return (
    `Merge PR #${link.number} (${link.url}). The owner approved it. Do one last check first: ` +
    "checks green, review comments answered, mergeable and up to date with its base. If all is " +
    `good, merge it (merge method: ${method}); if not, fix what you can or report back instead ` +
    "of merging."
  );
}

/** What a ready group's Merge all sends each thread after the first: wait for the PR before it,
    which the owner approved merging first, then bring its own up to date and merge it. Watching
    the earlier PR is also what lets the conversation show the queue (forkMergeCards). */
export function threadMergeAfterRequestText(
  link: { readonly number: number; readonly url: string },
  after: { readonly number: number; readonly url: string },
  method: PullRequestMergeMethod,
): string {
  return (
    `Merge PR #${link.number} (${link.url}) once PR #${after.number} (${after.url}) has merged. ` +
    "The owner approved merging them in that order. Watch the earlier PR with " +
    "watch_pull_request so you wake when it merges. Then update your branch from its base, fix " +
    "any conflicts, and wait for the required checks. Do one last check first: checks green, " +
    "review comments answered, mergeable and up to date with its base. If all is good, merge it " +
    `(merge method: ${method}); if not, fix what you can or report back instead of merging.`
  );
}
