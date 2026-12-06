/**
 * Pull requests ready to merge, merging and merged, in a project's chat on the phone — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. The Mac's ready-to-merge card, merge cards
 * and merge strip in the app's glass cards. Merge asks the PR's own thread, which checks once more
 * first; the tap is the approval.
 */
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  forkMergeCardProgress,
  type ForkMergeLineTone,
  forkMergeLineTone,
  forkMergeStageLabel,
} from "@t3tools/client-runtime/fork-merge-cards";
import type { MergeRequest } from "@t3tools/client-runtime/fork-merge-requests";
import {
  readyCardLink,
  threadRowMergedPullRequest,
} from "@t3tools/client-runtime/fork-thread-row-live-state";
import type {
  ForkMergeCardLine,
  PlacedForkMergeCard,
} from "@t3tools/client-runtime/fork-timeline-cards";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ProjectId, ScopedThreadRef, ThreadPullRequestLink } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { type ComponentProps, type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { useOpenPullRequest } from "../src/native/useOpenPullRequest";
import { environmentThreadShells } from "../src/state/threads";
import { type FlatGlassPalette, NO3Y_CONTROL_SIZE, NO3Y_FONT } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import { no3yCardDivider, No3yGlassCard } from "./No3yGlassCard";
import { pullRequestRowChip, RowPullRequestChip } from "./No3yHostThreadRow";
import { useNo3yOffersMerge, useNo3ySendMerges } from "./no3yMergeRequests";
import { No3yPillButton } from "./No3yPillButton";
import { statusAccessibilityLabel } from "./No3yStatusMark";
import { No3yThreadMark, useNo3yOpenThread, useNo3yThreadRead } from "./No3yThreadParts";
import { readyCardsShown, threadLiveState } from "./no3yTimelineCards";

const LINE = { ...NO3Y_FONT.regular, fontSize: 15, lineHeight: 20 } as const;
const NOTE = { ...NO3Y_FONT.regular, fontSize: 13, lineHeight: 16 } as const;
const PADDING = 14;

const NO_THREAD = Atom.make<EnvironmentThreadShell | null>(null);

const mergeRequestOf = (line: ForkMergeCardLine): MergeRequest => ({
  threadRef: line.threadRef,
  link: line.pr,
  latestRunId: line.latestRunId,
});

/** The app's glass card, as far from a row below it as from one above. */
function TranscriptCard(props: ComponentProps<typeof No3yGlassCard>) {
  return (
    <View style={{ marginBottom: 8 }}>
      <No3yGlassCard {...props} />
    </View>
  );
}

/** The PR's chip, which opens it. */
function PullRequestChip(props: {
  readonly link: Pick<ThreadPullRequestLink, "url" | "number" | "snapshot">;
  readonly thread: EnvironmentThreadShell | null;
  readonly palette: FlatGlassPalette;
}) {
  const { link, thread } = props;
  const openPullRequest = useOpenPullRequest(
    thread === null
      ? undefined
      : { context: { environmentId: thread.environmentId, projectId: thread.projectId } },
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Pull request ${link.number}`}
      hitSlop={11}
      onPress={() => void openPullRequest(link.url)}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <RowPullRequestChip chip={pullRequestRowChip(link)} palette={props.palette} />
    </Pressable>
  );
}

/** Merge PR, sent once: it holds "Sent" until the thread picks the message up. */
function MergeButton(props: {
  readonly requests: ReadonlyArray<MergeRequest>;
  readonly projectId: ProjectId | null;
  /** The PR is not ready, or whether it can merge from here is not known yet. */
  readonly holds: boolean;
  readonly all?: boolean;
  readonly palette: FlatGlassPalette;
}) {
  const { requests } = props;
  const first = requests[0]!;
  const { canSend, sent, send } = useNo3ySendMerges(
    first.threadRef.environmentId,
    props.projectId,
    requests,
  );
  const label =
    props.all === true
      ? sent
        ? "Sent to threads"
        : "Merge all in order"
      : sent
        ? "Sent to thread"
        : "Merge PR";
  return (
    <No3yPillButton
      compact
      primary
      palette={props.palette}
      label={label}
      accessibilityLabel={props.all === true ? label : `${label} ${first.link.number}`}
      outline={props.palette.faintInk}
      disabled={!canSend || props.holds || sent}
      onPress={send}
    />
  );
}

/** A launched thread whose PR has read ready, for its card; null for any other. */
export function useNo3yReadyCard(threadRef: ScopedThreadRef | null) {
  const thread = useAtomValue(
    threadRef === null ? NO_THREAD : environmentThreadShells.quietThreadShellAtom(threadRef),
  );
  if (thread === null) return null;
  const live = threadLiveState(thread);
  const link = readyCardLink(live, readyCardsShown);
  return link === null ? null : { thread, link, ready: live.ready !== null };
}

/** The ready-to-merge card, headed by its thread: once shown it stays while the PR is open, and
    Merge waits while its chip says why. A stacked PR is left to its PR page. */
export function No3yReadyToMergeCard(props: {
  readonly thread: EnvironmentThreadShell;
  readonly link: ThreadPullRequestLink;
  readonly ready: boolean;
  readonly palette: FlatGlassPalette;
}) {
  const { link, palette } = props;
  const threadRef = scopeThreadRef(props.thread.environmentId, props.thread.id);
  const openThread = useNo3yOpenThread();
  const { thread, status, activity } = useNo3yThreadRead(threadRef);
  const offers = useNo3yOffersMerge(
    threadRef.environmentId,
    props.thread.projectId,
    link.stack === null ? [link] : [],
  );
  return (
    <TranscriptCard palette={palette}>
      <View style={{ paddingHorizontal: PADDING, paddingVertical: 12, gap: 12 }}>
        <View style={{ gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <No3yThreadMark
              environmentId={threadRef.environmentId}
              thread={thread}
              status={status}
              palette={palette}
            />
            <Text numberOfLines={1} style={{ flex: 1, ...LINE, color: palette.foreground }}>
              {props.thread.title}
            </Text>
            <PullRequestChip link={link} thread={props.thread} palette={palette} />
          </View>
          {activity === null ? null : (
            <Text numberOfLines={1} style={{ paddingLeft: 24, ...NOTE, color: palette.faintInk }}>
              {activity}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <No3yPillButton
            compact
            palette={palette}
            label="Go to thread"
            accessibilityLabel={`Go to thread: ${props.thread.title}`}
            outline={palette.faintInk}
            onPress={() => openThread(threadRef)}
          />
          {offers === true ? (
            <MergeButton
              requests={[{ threadRef, link, latestRunId: props.thread.latestRun?.runId ?? null }]}
              projectId={props.thread.projectId}
              holds={!props.ready}
              palette={palette}
            />
          ) : null}
        </View>
      </View>
    </TranscriptCard>
  );
}

const stageInk = (tone: ForkMergeLineTone, palette: FlatGlassPalette) =>
  tone === "failed" ? palette.statusFailed : tone === "now" ? palette.foreground : palette.metaInk;

/** One PR of a merge card: its chip, its thread, and where it stands or its own Merge PR. */
function MergeLine(props: {
  readonly line: ForkMergeCardLine;
  readonly now: boolean;
  /** The card lets a ready line offer its own Merge. */
  readonly offersMerge: boolean;
  readonly palette: FlatGlassPalette;
}) {
  const { line, palette } = props;
  const { threadRef, pr, stage } = line;
  const openThread = useNo3yOpenThread();
  const { thread, status } = useNo3yThreadRead(threadRef);
  const link = thread?.pullRequests.find((candidate) => candidate.url === pr.url) ?? null;
  const offers = useNo3yOffersMerge(
    threadRef.environmentId,
    thread?.projectId ?? null,
    props.offersMerge && stage.kind === "ready" && link !== null && link.stack === null
      ? [link]
      : [],
  );
  const tone = forkMergeLineTone(stage, props.now);
  const title = thread?.title ?? `#${pr.number}`;
  return (
    <View
      style={[
        {
          minHeight: NO3Y_CONTROL_SIZE,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: PADDING,
        },
        no3yCardDivider(palette, true),
      ]}
    >
      <PullRequestChip
        link={{ ...pr, snapshot: link?.snapshot ?? null }}
        thread={thread}
        palette={palette}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${forkMergeStageLabel(stage)}, ${statusAccessibilityLabel(status)}`}
        onPress={() => openThread(threadRef)}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: NO3Y_CONTROL_SIZE,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <No3yThreadMark
          environmentId={threadRef.environmentId}
          thread={thread}
          status={status}
          palette={palette}
        />
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            ...LINE,
            color: tone === "done" ? palette.metaInk : palette.foreground,
          }}
        >
          {title}
        </Text>
      </Pressable>
      {offers === true ? (
        <MergeButton
          requests={[mergeRequestOf(line)]}
          projectId={thread?.projectId ?? null}
          holds={false}
          palette={palette}
        />
      ) : (
        <Text style={{ ...NOTE, color: stageInk(tone, palette) }}>
          {forkMergeStageLabel(stage)}
        </Text>
      )}
    </View>
  );
}

/** Merge all over ready lines, and whether each line offers its own Merge PR instead: whenever
    Merge all cannot go, so a ready PR always has something to tap. Their PRs share one project. */
function useMergeAll(lines: ReadonlyArray<ForkMergeCardLine> | null) {
  const first = lines?.[0]?.threadRef ?? null;
  const projectId = useAtomValue(
    first === null ? NO_THREAD : environmentThreadShells.quietThreadShellAtom(first),
    (thread) => thread?.projectId ?? null,
  );
  const allReady = lines !== null && lines.every((line) => line.stage.kind === "ready");
  const offers = useNo3yOffersMerge(
    first?.environmentId ?? null,
    projectId,
    allReady ? lines.map((line) => line.pr) : [],
  );
  return {
    projectId,
    enabled: allReady && offers === true,
    linesMerge: !allReady || offers === false,
  };
}

/** Several PRs that merge together: what is happening, a line each in merge order, and, while they
    are all ready, Merge all. A finished queue folds to its header. */
export function No3yMergeCard(props: {
  readonly card: PlacedForkMergeCard;
  readonly palette: FlatGlassPalette;
}) {
  const { card, palette } = props;
  const { title, aside, done, now } = forkMergeCardProgress(card);
  const [open, setOpen] = useState(false);
  const mergeAll = useMergeAll(card.kind === "ready" ? card.lines : null);
  // The card holds these PRs as their own ready cards would, should checks run again.
  if (card.kind === "ready") for (const line of card.lines) readyCardsShown.add(line.pr.url);
  return (
    <TranscriptCard palette={palette}>
      <CardHeader
        title={title}
        aside={aside}
        open={open}
        onToggle={done ? () => setOpen((value) => !value) : undefined}
        palette={palette}
      />
      {done && !open
        ? null
        : card.lines.map((line) => (
            <MergeLine
              key={scopedThreadKey(line.threadRef)}
              line={line}
              now={line === now}
              offersMerge={mergeAll.linesMerge}
              palette={palette}
            />
          ))}
      {card.kind === "ready" ? (
        <CardFooter palette={palette}>
          <MergeButton
            all
            requests={card.lines.map(mergeRequestOf)}
            projectId={mergeAll.projectId}
            holds={!mergeAll.enabled}
            palette={palette}
          />
        </CardFooter>
      ) : null}
    </TranscriptCard>
  );
}

function CardHeader(props: {
  readonly title: string;
  readonly aside: string | null;
  readonly open: boolean;
  /** A finished queue's header opens and folds its lines. */
  readonly onToggle: (() => void) | undefined;
  readonly palette: FlatGlassPalette;
}) {
  const { palette, onToggle } = props;
  return (
    <Pressable
      accessibilityRole={onToggle === undefined ? "header" : "button"}
      accessibilityState={onToggle === undefined ? undefined : { expanded: props.open }}
      disabled={onToggle === undefined}
      onPress={onToggle}
      style={({ pressed }) => ({
        minHeight: NO3Y_CONTROL_SIZE,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: PADDING,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text numberOfLines={1} style={{ flex: 1, ...LINE, color: palette.foreground }}>
        {props.title}
      </Text>
      {props.aside === null ? null : (
        <Text style={{ ...NOTE, fontVariant: ["tabular-nums"], color: palette.metaInk }}>
          {props.aside}
        </Text>
      )}
      {onToggle === undefined ? null : (
        <HugeIcon
          icon={props.open ? ArrowDown01Icon : ArrowRight01Icon}
          size={16}
          color={palette.faintInk}
        />
      )}
    </Pressable>
  );
}

function CardFooter(props: { readonly palette: FlatGlassPalette; readonly children: ReactNode }) {
  return (
    <View
      style={[
        { alignItems: "flex-end", paddingHorizontal: PADDING, paddingVertical: 10 },
        no3yCardDivider(props.palette, true),
      ]}
    >
      {props.children}
    </View>
  );
}

/** Merged PRs under a reply, as one strip, a line each. */
export function No3yMergeStrip(props: {
  readonly threadRefs: ReadonlyArray<ScopedThreadRef>;
  readonly palette: FlatGlassPalette;
}) {
  return (
    <TranscriptCard palette={props.palette}>
      {props.threadRefs.map((threadRef, index) => (
        <MergeStripLine
          key={scopedThreadKey(threadRef)}
          threadRef={threadRef}
          divider={index > 0}
          palette={props.palette}
        />
      ))}
    </TranscriptCard>
  );
}

/** A merged PR: its chip, its title, then a slice of the thread that merged it. What the thread is
    up to since (its failure, its background work) takes the thread's title's place. */
function MergeStripLine(props: {
  readonly threadRef: ScopedThreadRef;
  readonly divider: boolean;
  readonly palette: FlatGlassPalette;
}) {
  const { threadRef, palette } = props;
  const openThread = useNo3yOpenThread();
  const { thread, status, activity } = useNo3yThreadRead(threadRef);
  const link = thread === null ? null : threadRowMergedPullRequest(thread);
  if (thread === null || link === null) return null;
  // A merged thread is usually archived next, which says nothing the merge doesn't.
  const note = thread.archivedAt === null ? activity : null;
  return (
    <View
      style={[
        {
          minHeight: NO3Y_CONTROL_SIZE,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: PADDING,
        },
        no3yCardDivider(palette, props.divider),
      ]}
    >
      <PullRequestChip link={link} thread={thread} palette={palette} />
      <Text numberOfLines={1} style={{ flex: 1, ...LINE, color: palette.foreground }}>
        {link.snapshot?.title ?? thread.title}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[thread.title, statusAccessibilityLabel(status), note]
          .filter((part) => part !== null)
          .join(", ")}
        onPress={() => openThread(threadRef)}
        style={({ pressed }) => ({
          maxWidth: "32%",
          minHeight: NO3Y_CONTROL_SIZE,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <No3yThreadMark
          environmentId={threadRef.environmentId}
          thread={thread}
          status={status}
          palette={palette}
        />
        <Text numberOfLines={1} style={{ flexShrink: 1, ...NOTE, color: palette.metaInk }}>
          {note ?? thread.title}
        </Text>
      </Pressable>
    </View>
  );
}
