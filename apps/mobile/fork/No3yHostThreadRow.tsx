/**
 * A thread's pull request chips (iOS kit Row PR chip 28:279) — see
 * `.fork/customizations.yaml#no3y-sprint-threads-sheet`.
 */
import { botThreadRowPullRequests } from "@t3tools/client-runtime/fork-bot-digest-links";
import { pullRequestChipStateOf } from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { PullRequestChecksState } from "@t3tools/contracts/pullRequest";
import type { ThreadPullRequestSnapshot } from "@t3tools/contracts/threadPullRequest";
import { View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import type { ThreadPrPresentation } from "../src/state/thread-pr-presentation";
import { NO3Y_FONT, no3yControlFinish, type FlatGlassPalette } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import { ChecksCiPill } from "./No3yChecksMarks";
import { NO3Y_PULL_REQUEST_GLYPHS } from "./No3yPullRequestMark";
import { no3yPullRequestTone, type No3yPullRequestTone } from "./no3yPullRequestTone";

export interface RowChip {
  readonly key: string;
  readonly number: number;
  readonly tone: No3yPullRequestTone;
  readonly checks: PullRequestChecksState | null;
}

function toneOfChipState(state: ReturnType<typeof pullRequestChipStateOf>): No3yPullRequestTone {
  return state === "merged" || state === "closed" || state === "draft" ? state : "open";
}

/** One pull request's chip from its own snapshot; one not synced yet reads open. */
export function pullRequestRowChip(pr: {
  readonly url: string;
  readonly number: number;
  readonly snapshot: ThreadPullRequestSnapshot | null;
}): RowChip {
  return {
    key: pr.url,
    number: pr.number,
    tone: pr.snapshot === null ? "open" : toneOfChipState(pullRequestChipStateOf(pr.snapshot)),
    checks: pr.snapshot?.state === "open" ? (pr.snapshot.checksState ?? null) : null,
  };
}

/** The thread's own pull request (its state from its link, else the summary the home row reads),
    then its other merged ones. */
export function rowChips(
  thread: EnvironmentThreadShell,
  summary: ThreadPrPresentation | null,
): ReadonlyArray<RowChip> {
  const [own = null, ...merged] = botThreadRowPullRequests(thread);
  if (own === null) return [];
  const ownTone =
    own.snapshot !== null
      ? toneOfChipState(pullRequestChipStateOf(own.snapshot))
      : summary !== null && summary.number === own.number
        ? no3yPullRequestTone(summary)
        : "open";
  return [
    {
      key: own.url,
      number: own.number,
      tone: ownTone,
      checks: own.snapshot?.state === "open" ? (own.snapshot.checksState ?? null) : null,
    },
    ...merged.map((pr) => ({
      key: pr.url,
      number: pr.number,
      tone: "merged" as const,
      checks: null,
    })),
  ];
}

/** Kit Row PR chip 28:279, as Figma's Liquid Glass badge: 22pt, the PR pill's tint and ink (a draft
    on the control surface), the controls' lit edge, and an open PR's checks in an inset pill. */
export function RowPullRequestChip(props: {
  readonly chip: RowChip;
  readonly palette: FlatGlassPalette;
  readonly pressed?: boolean;
}) {
  const { chip, palette } = props;
  const pill = palette.prPill[chip.tone];
  return (
    <View
      style={{
        height: 22,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        borderRadius: 11,
        backgroundColor: pill.tint ?? palette.controlSurface,
        ...no3yControlFinish(palette, "chip", props.pressed),
      }}
    >
      <HugeIcon icon={NO3Y_PULL_REQUEST_GLYPHS[chip.tone]} size={14} color={pill.ink} />
      <Text style={{ ...NO3Y_FONT.regular, fontSize: 12, lineHeight: 16, color: pill.ink }}>
        {chip.number}
      </Text>
      {chip.checks === null ? null : (
        <ChecksCiPill checks={chip.checks} ink={pill.ink} palette={palette} size="row" />
      )}
    </View>
  );
}
