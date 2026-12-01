/**
 * A Threads sheet row's body — see `.fork/customizations.yaml#no3y-sprint-threads-sheet` (iOS kit
 * Child row 29:309): the status mark, title and time; its pull request chips and the model with
 * its effort; then, where the mark's arm turns, its background work or thinking word.
 * No3yThreadRow's `child` variant draws it inside its swipes and menu.
 */
import {
  botThreadRowChipsShown,
  botThreadRowPullRequests,
} from "@t3tools/client-runtime/fork-bot-digest-links";
import { forkThreadEffort } from "@t3tools/client-runtime/fork-thread-effort";
import { pullRequestChipStateOf } from "@t3tools/client-runtime/fork-thread-row-live-state";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { PullRequestChecksState, ThreadPullRequestSnapshot } from "@t3tools/contracts";
import { formatModelSlugName } from "@t3tools/shared/model";
import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";

import { SymbolView } from "../src/components/ui/AppSymbol";
import { AppText as Text } from "../src/components/ui/AppText";
import { useEnvironmentServerConfig } from "../src/state/entities";
import type { ThreadPrPresentation } from "../src/state/thread-pr-presentation";
import { NO3Y_FONT, NO3Y_STATUS_MARK_SIZE, type FlatGlassPalette } from "./flatGlassTheme";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { HugeIcon } from "./HugeIcon";
import { no3yHostRowActivity } from "./no3yHostSheet";
import { NO3Y_PULL_REQUEST_GLYPHS } from "./No3yPullRequestMark";
import { no3yPullRequestTone, type No3yPullRequestTone } from "./no3yPullRequestTone";
import { No3yStatusMark } from "./No3yStatusMark";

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

function checksColor(checks: PullRequestChecksState, palette: FlatGlassPalette): string {
  switch (checks) {
    case "pending":
      return palette.statusAttention;
    case "failing":
      return palette.statusFailed;
    case "passing":
      return palette.statusWorking;
  }
}

/** Kit Row PR chip 28:279: 22pt, 8pt corners, the PR pill's tint and ink (a draft on the control
    surface), and an open PR's checks in an inset pill with 5pt corners. */
export function RowPullRequestChip(props: {
  readonly chip: RowChip;
  readonly palette: FlatGlassPalette;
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
        paddingLeft: 6,
        paddingRight: chip.checks === null ? 6 : 3,
        borderRadius: 8,
        backgroundColor: pill.tint ?? palette.controlSurface,
      }}
    >
      <HugeIcon icon={NO3Y_PULL_REQUEST_GLYPHS[chip.tone]} size={14} color={pill.ink} />
      <Text style={{ ...NO3Y_FONT.regular, fontSize: 12, lineHeight: 16, color: pill.ink }}>
        {chip.number}
      </Text>
      {chip.checks === null ? null : (
        <View
          style={{
            height: 16,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            paddingHorizontal: 4,
            borderRadius: 5,
            backgroundColor: "rgba(0, 0, 0, 0.25)",
          }}
        >
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: checksColor(chip.checks, palette),
            }}
          />
          <Text style={{ ...NO3Y_FONT.regular, fontSize: 11, lineHeight: 16, color: pill.ink }}>
            CI
          </Text>
        </View>
      )}
    </View>
  );
}

/** "Opus 5.5" in meta ink and its effort in faint ink, as the kit draws the model. */
function useModelWords(thread: EnvironmentThreadShell) {
  const config = useEnvironmentServerConfig(thread.environmentId);
  const provider = config?.providers.find(
    (candidate) =>
      candidate.instanceId ===
      (thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId),
  );
  return {
    label: formatModelSlugName(thread.modelSelection.model).replace(/^Claude /, ""),
    effort: forkThreadEffort(thread.modelSelection, provider),
  };
}

const COLUMN_GAP = 8;
const LINE_GAP = 6;
const ACTIVITY_LINE_HEIGHT = 16;
const ARM_STROKE = 1.25;
/** The arm runs this far into the text column; the activity text starts 8pt past its end. */
const ARM_OVERHANG = 2;
const ARM_TEXT_INSET = ARM_OVERHANG + 8;

/** The arm that drops from the mark past the second line and turns into the third, as web's
    sprint thread card draws it (BotThreadsRowFrame): centred on the mark, turning 3/8 of the
    third line above its end. That line grows with the system text size, so the turn does too. */
function Arm(props: { readonly color: string; readonly fontScale: number }) {
  return (
    <View
      style={{
        flex: 1,
        marginTop: LINE_GAP,
        marginBottom: ACTIVITY_LINE_HEIGHT * props.fontScale * 0.375,
        marginLeft: (NO3Y_STATUS_MARK_SIZE - ARM_STROKE) / 2,
        marginRight: -(COLUMN_GAP + ARM_OVERHANG),
        borderLeftWidth: ARM_STROKE,
        borderBottomWidth: ARM_STROKE,
        borderBottomLeftRadius: 6,
        borderColor: props.color,
      }}
    />
  );
}

const meta = { ...NO3Y_FONT.regular, fontSize: 14, lineHeight: 16 } as const;

export function No3yHostThreadRowBody(props: {
  readonly thread: EnvironmentThreadShell;
  readonly statusKind: SidebarV2CardStatusKind | null;
  /** Its last activity, or when a snoozed thread wakes. */
  readonly timeLabel: string;
  readonly pinned: boolean;
  /** The summary the home row reads, for a pull request known only by its branch. */
  readonly pr: ThreadPrPresentation | null;
  readonly palette: FlatGlassPalette;
  readonly providerMark: ReactNode;
}) {
  const { thread, palette } = props;
  const { shown, hidden } = botThreadRowChipsShown(rowChips(thread, props.pr));
  const model = useModelWords(thread);
  const activity = no3yHostRowActivity(thread, props.statusKind);
  const { fontScale } = useWindowDimensions();
  // The mark's column stretches to the row's height and the mark sits at its top, on the title's
  // line however many lines follow; the arm fills the rest.
  return (
    <View style={{ flex: 1, flexDirection: "row", gap: COLUMN_GAP }}>
      <View style={{ width: NO3Y_STATUS_MARK_SIZE }}>
        <No3yStatusMark kind={props.statusKind} palette={palette} />
        {activity === null ? null : <Arm color={palette.metaInk} fontScale={fontScale} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: LINE_GAP }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              ...NO3Y_FONT.regular,
              fontSize: 16,
              lineHeight: 20,
              color: palette.titleInk,
            }}
          >
            {thread.title}
          </Text>
          <Text
            style={{
              ...NO3Y_FONT.regular,
              fontSize: 12,
              lineHeight: 16,
              fontVariant: ["tabular-nums"],
              color: palette.faintInk,
            }}
          >
            {props.timeLabel}
          </Text>
          {props.pinned ? (
            <SymbolView name="pin" size={10} tintColor={palette.faintInk} type="monochrome" />
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, overflow: "hidden" }}>
          {shown.map((chip) => (
            <RowPullRequestChip key={chip.key} chip={chip} palette={palette} />
          ))}
          {hidden > 0 ? (
            <Text
              accessibilityLabel={`${hidden} more merged`}
              style={{ ...meta, fontSize: 12, color: palette.faintInk }}
            >
              {`+${hidden}`}
            </Text>
          ) : null}
          <View
            style={{
              flexShrink: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
            }}
          >
            {props.providerMark}
            <Text numberOfLines={1} style={{ flexShrink: 1, ...meta, color: palette.metaInk }}>
              {model.label}
              {model.effort === null ? null : (
                <Text style={{ color: palette.faintInk }}>{` ${model.effort}`}</Text>
              )}
            </Text>
          </View>
        </View>
        {activity === null ? null : (
          <Text
            numberOfLines={1}
            style={{
              paddingLeft: ARM_TEXT_INSET,
              ...NO3Y_FONT.regular,
              fontSize: 13,
              lineHeight: ACTIVITY_LINE_HEIGHT,
              color: palette.quietInk,
            }}
          >
            {activity}
          </Text>
        )}
      </View>
    </View>
  );
}
