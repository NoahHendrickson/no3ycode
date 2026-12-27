import { resolveSubagentPillSegment } from "@t3tools/client-runtime/state/thread-subagents";
import { useMessages } from "gt-react-native";
/**
 * The no3y pills above the composer (`.fork/customizations.yaml#no3y-mobile-redesign`): a row of
 * small glass pills, one per thing going on (status, the thread's pull request, background work,
 * Pi status, previews). Two or more kinds of background work share one pill. The status and
 * background pills open the half-height No3yStatusSheet.tsx with every item and its actions.
 */
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon";
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import ArrowShrink02Icon from "@hugeicons/core-free-icons/ArrowShrink02Icon";
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
import BotMessageSquareIcon from "@hugeicons/core-free-icons/BotMessageSquareIcon";
import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon";
import ComputerActivityIcon from "@hugeicons/core-free-icons/ComputerActivityIcon";
import ComputerTerminal01Icon from "@hugeicons/core-free-icons/ComputerTerminal01Icon";
import GitPullRequestIcon from "@hugeicons/core-free-icons/GitPullRequestIcon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import GitMergeIcon from "@hugeicons/core-free-icons/GitMergeIcon";
import Globe02Icon from "@hugeicons/core-free-icons/Globe02Icon";
import Layers01Icon from "@hugeicons/core-free-icons/Layers01Icon";
import ListChecksIcon from "@hugeicons/core-free-icons/ListChecksIcon";
import Queue01Icon from "@hugeicons/core-free-icons/Queue01Icon";
import PuzzleIcon from "@hugeicons/core-free-icons/PuzzleIcon";
import Robot01Icon from "@hugeicons/core-free-icons/Robot01Icon";
import Rocket01Icon from "@hugeicons/core-free-icons/Rocket01Icon";
import SmartPhone01Icon from "@hugeicons/core-free-icons/SmartPhone01Icon";
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
import SquareStackIcon from "@hugeicons/core-free-icons/SquareStackIcon";
import Target02Icon from "@hugeicons/core-free-icons/Target02Icon";
import ViewIcon from "@hugeicons/core-free-icons/ViewIcon";
import WifiDisconnected02Icon from "@hugeicons/core-free-icons/WifiDisconnected02Icon";
import { StackActions, useFocusEffect, useNavigation } from "@react-navigation/native";
import type { PickedComposerNextStep } from "@t3tools/client-runtime/fork-composer-next-step";
import { pullRequestChecksRefreshIntervalMs } from "@t3tools/client-runtime/pull-request-checks";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { PendingBackgroundWorkPresentation } from "@t3tools/client-runtime/state/thread-execution";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadPullRequestLink } from "@t3tools/contracts/threadPullRequest";
import { useGT } from "gt-react-native";
import { useEffect, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { ChecksCiPill } from "./No3yChecksMarks";
import { AppActivityIndicator } from "../src/components/ui/AppActivityIndicator";
import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import type { FloatingWorkingControl } from "../src/features/threads/floating-working-control";
import { useThreadTurnSubagents } from "../src/features/threads/ThreadAgentsSheet";
import { usePullRequestConnected } from "../src/features/pull-requests/usePullRequestConnected";
import { useOpenThreadPullRequests } from "../src/features/threads/use-open-thread-pull-requests";
import { useReconciledThreadPullRequests } from "../src/state/pull-request-observations";
import { useOpenLinkedThread } from "../src/features/threads/useOpenLinkedThread";
import { scopedThreadKey } from "../src/lib/scopedEntities";
import { useChildThreadInputs, useEnvironmentServerConfig } from "../src/state/entities";
import { composerPullRequests } from "../src/state/pull-requests";
import { useEnvironmentQuery } from "../src/state/query";
import type { ThreadPrPresentation } from "../src/state/use-thread-pr";
import { NATIVE_LIQUID_GLASS_SUPPORTED } from "../src/native/native-glass";
import {
  flatGlassPalette,
  NO3Y_BUTTON_SMALL,
  NO3Y_BUTTON_TEXT,
  NO3Y_CHIP_HEIGHT,
  type FlatGlassPalette,
} from "./flatGlassTheme";
import { HugeIcon, type HugeIconData } from "./HugeIcon";
import { No3yBeadRing } from "./No3yBeadRing";
import { No3yGlassLayer } from "./No3yGlass";
import type { No3yPillStatus } from "./no3yPillStatus";
import {
  no3yPullRequestPill,
  no3yWatcherChecksState,
  type No3yPullRequestPill,
} from "./no3yPullRequestTone";
import { no3yStatusSegments, type No3yStatusSegment } from "./no3yStatusSegments";
import { publishNo3yStatusSheet, type No3yStatusSheetModel } from "./no3yStatusSheetStore";
import { NO3Y_GLASS_IN, NO3Y_LAYOUT } from "./no3yMotion";
import { forgetNo3yComposerHabit } from "./no3yComposerHabits";
import type { No3yWaiting } from "./No3yWaiting";

const NO_LINKS: ReadonlyArray<ThreadPullRequestLink> = [];
const PILL_HEIGHT = NO3Y_CHIP_HEIGHT;
const PILL_RADIUS = PILL_HEIGHT / 2;
const SCROLL_BUTTON_SIZE = NO3Y_BUTTON_SMALL;
/** Between the pills and the composer card below them. */
const ROW_GAP = 12;
// The composer card starts this far below the overlay's anchor (upstream's COMPOSER_CAPSULE_INSET).
const COMPOSER_CAPSULE_INSET = 6;
// The no3y composer card's side inset (ThreadComposer's no3y padding).
const CARD_SIDE_INSET = 16;
/** The pills and the scroll button sit this far in from the card's edges, clear of its corners. */
const ROW_INSET = 24;
/** Room above and below the pills inside the scrolling row, so their shadow is not clipped. */
const SHADOW_ROOM = 4;
const ICON_SIZE = 16;
/** How far the pills' top sits above the composer overlay's anchor. */
const PILL_OVERLAY_OFFSET = PILL_HEIGHT + ROW_GAP - COMPOSER_CAPSULE_INSET;
/** Room between the transcript's last row and the pills, so the working row does not crowd them. */
const TRANSCRIPT_GAP = 24;

/** The transcript's clearance above the status row; in-flow question layout keeps upstream's. */
export function no3yFeedStatusCoverage(upstreamCoverage: number, no3yLayout: boolean) {
  return no3yLayout ? PILL_OVERLAY_OFFSET + TRANSCRIPT_GAP : upstreamCoverage;
}

type UpstreamProps = ComponentProps<typeof FloatingWorkingControl>;

export function useNo3yPillAgents(detailRef: ScopedThreadRef | null) {
  const turn = useThreadTurnSubagents(detailRef);
  const agents = resolveSubagentPillSegment(turn, useMessages());
  return agents === null || turn === null ? null : { agents, turn };
}

interface No3yPillExtras {
  readonly pillAgents: ReturnType<typeof useNo3yPillAgents>;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly backgroundWork: PendingBackgroundWorkPresentation | null;
  /** The loaded thread detail the upstream agents segment reads, or null before it loads. */
  readonly detailRef: ScopedThreadRef | null;
  /** The pill's own status: upstream's, plus the states upstream moved into the feed. */
  readonly no3yStatus: No3yPillStatus | null;
  readonly thread: EnvironmentThreadShell;
  /** The thread's pull request as useThreadPr resolves it; the screen keeps the feed clear of it. */
  readonly pullRequest: ThreadPrPresentation | null;
  /** What still waits on the owner further up the chat (No3yWaiting.tsx); first in the row. */
  readonly waiting: No3yWaiting | null;
  /** The thread's next step (useNo3yNextStep.ts), sent on tap; last in the row. */
  readonly nextStep: PickedComposerNextStep | null;
  readonly onSendNextStep: () => void;
}

/**
 * Draws the no3y pill in place of the upstream control it wraps while the redesign is on, from
 * the same props, so the upstream call site stays as it is.
 */
export function No3yStatusPillSwap(
  props: No3yPillExtras & {
    readonly enabled: boolean;
    readonly children: ReactElement<UpstreamProps>;
  },
) {
  if (!props.enabled) return props.children;
  return (
    <No3yStatusPill
      {...props.children.props}
      environmentId={props.environmentId}
      threadId={props.threadId}
      backgroundWork={props.backgroundWork}
      detailRef={props.detailRef}
      pillAgents={props.pillAgents}
      no3yStatus={props.no3yStatus}
      thread={props.thread}
      pullRequest={props.pullRequest}
      waiting={props.waiting}
      nextStep={props.nextStep}
      onSendNextStep={props.onSendNextStep}
    />
  );
}

function No3yStatusPill(props: UpstreamProps & No3yPillExtras) {
  const navigation = useNavigation();
  const openLinkedThread = useOpenLinkedThread();
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const threadRef = { environmentId: props.environmentId, threadId: props.threadId };
  const threadKey = scopedThreadKey(props.environmentId, props.threadId);
  const agents = props.pillAgents?.agents ?? null;
  const turn = props.pillAgents?.turn ?? null;
  const onOpenAgents = props.onOpenAgents;
  const childInputs = useChildThreadInputs(threadRef);
  const status = props.no3yStatus;
  const extension =
    status?.kind === "extension"
      ? { label: status.label, onPress: status.onPress }
      : (props.extensionStatus ?? null);
  const backgroundItems = props.backgroundWork?.items ?? [];
  const turnSubagents = agents !== null ? (turn?.subagents ?? []) : [];
  const openPullRequests = useOpenThreadPullRequests();
  const pills = no3yStatusSegments({
    status,
    pullRequest: props.pullRequest !== null,
    backgroundKinds: backgroundItems.map((item) => item.kind),
    userActionKinds: backgroundItems
      .filter((item) => item.needsUserAction)
      .map((item) => item.kind),
    subagents:
      agents !== null && turn !== null
        ? { live: turn.liveCount, total: turn.subagents.length }
        : null,
    childInputCount: childInputs.length,
    extension: extension !== null,
    // Queued messages live in the banner above the composer (No3yQueuedRunsBanner.tsx).
    queuedCount: 0,
    deviceCount: props.devicePreview?.count ?? 0,
    browserCount: props.browserPreview?.count ?? 0,
  });

  const model: No3yStatusSheetModel = {
    environmentId: props.environmentId,
    status,
    extension,
    background:
      backgroundItems.length === 0
        ? null
        : {
            items: backgroundItems,
            // The upstream Stop interrupts the turn, so it is only offered while no turn runs.
            stop: status?.kind === "background" ? status.action : null,
            onOpenDetails: () =>
              navigation.navigate("ThreadBackgroundWork", {
                environmentId: props.environmentId,
                threadId: props.threadId,
              }),
          },
    subagents:
      turnSubagents.length > 0 && props.detailRef !== null
        ? { thread: props.detailRef, list: turnSubagents, onOpenAll: onOpenAgents }
        : null,
    childInputs: childInputs.map((child) => ({
      id: child.id,
      title: child.title,
      needs: child.hasPendingApprovals ? "approval" : "input",
      onOpen: () => openLinkedThread({ environmentId: child.environmentId, threadId: child.id }),
    })),
    queue: null,
    devicePreview: props.devicePreview,
    browserPreview: props.browserPreview,
  };
  // Hands the status sheet route this render's status and fresh action closures.
  useEffect(() => {
    publishNo3yStatusSheet(threadKey, model);
  });
  useEffect(() => () => publishNo3yStatusSheet(threadKey, null), [threadKey]);

  const pullRequestLinks = useReconciledThreadPullRequests(
    props.thread.environmentId,
    props.thread.pullRequests ?? NO_LINKS,
  );
  const lift = props.lift;
  const liftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -(lift?.value ?? 0) }],
  }));

  const { nextStep } = props;
  const waiting = props.waiting?.kind === "pill" ? props.waiting : null;
  const hasPills = pills.length > 0 || nextStep !== null || waiting !== null;
  if (!hasPills && !props.showScrollToEnd) return null;

  const openSheet = () => {
    Keyboard.dismiss();
    navigation.dispatch(StackActions.push("No3yThreadStatus", { threadKey }));
  };
  const targets: PillTargets = {
    sheet: openSheet,
    agents: agents !== null ? onOpenAgents : null,
    agentsLabel: agents?.accessibilityLabel,
    extension,
    devices: props.devicePreview?.onPress ?? null,
    browser: props.browserPreview?.onPress ?? null,
  };
  const { pullRequest } = props;
  const renderPill = (segment: No3yStatusSegment) => {
    if (segment.kind === "pullRequest") {
      return pullRequest === null ? null : (
        <PullRequestPill
          key={segment.kind}
          pr={pullRequest}
          thread={props.thread}
          look={no3yPullRequestPill(pullRequest, pullRequestLinks)}
          palette={palette}
          onPress={() => openPullRequests(props.thread, pullRequest)}
        />
      );
    }
    const spec = pillSpec(segment, targets);
    const ink = spec.quiet ? palette.quietInk : palette.foreground;
    return (
      <Pill
        key={segment.kind}
        accessibilityLabel={`${spec.accessibilityLabel}${spec.needsYou ? ", needs you" : ""}`}
        accessibilityHint={spec.onPress === openSheet ? "Opens the thread's activity" : undefined}
        onPress={spec.onPress}
        palette={palette}
      >
        {spec.icon === null ? (
          segment.kind === "status" ? (
            <No3yStatusGlyph status={segment.status} palette={palette} />
          ) : null
        ) : (
          <HugeIcon icon={spec.icon} filled={spec.filled} size={ICON_SIZE} color={ink} />
        )}
        <PillText color={ink}>{spec.text}</PillText>
        {spec.chevron ? <HugeIcon icon={ArrowDown01Icon} size={ICON_SIZE} color={ink} /> : null}
        {spec.needsYou ? <NeedsYouDot palette={palette} /> : null}
      </Pill>
    );
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        {
          position: "absolute",
          left: 0,
          right: 0,
          top: -PILL_OVERLAY_OFFSET - SHADOW_ROOM,
          zIndex: 20,
          flexDirection: "row",
          alignItems: "center",
        },
        liftStyle,
      ]}
    >
      {/* Only as wide as its pills, and only there with pills, so the transcript takes touches. */}
      {hasPills ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{
            alignItems: "center",
            gap: 8,
            paddingLeft: CARD_SIDE_INSET + ROW_INSET,
            paddingRight: 8,
            paddingVertical: SHADOW_ROOM,
          }}
        >
          {waiting === null ? null : (
            <Pill
              key="waiting"
              accessibilityLabel={`${waiting.label}, needs you`}
              onPress={waiting.onPress}
              palette={palette}
            >
              {waiting.isNextStep ? (
                <HugeIcon icon={ListChecksIcon} size={ICON_SIZE} color={palette.foreground} />
              ) : (
                <NeedsYouDot palette={palette} />
              )}
              <PillText color={palette.foreground}>{waiting.label}</PillText>
            </Pill>
          )}
          {pills.map(renderPill)}
          {nextStep === null ? null : (
            <NextStepPill
              key={`next-step:${nextStep.prompt}`}
              step={nextStep}
              palette={palette}
              onSend={props.onSendNextStep}
            />
          )}
        </ScrollView>
      ) : null}
      {props.showScrollToEnd ? (
        <Animated.View
          entering={NO3Y_GLASS_IN}
          layout={NO3Y_LAYOUT}
          style={{
            width: SCROLL_BUTTON_SIZE,
            height: SCROLL_BUTTON_SIZE,
            marginLeft: "auto",
            marginRight: CARD_SIDE_INSET + ROW_INSET,
            boxShadow: NATIVE_LIQUID_GLASS_SUPPORTED ? palette.pillSides : undefined,
            borderRadius: SCROLL_BUTTON_SIZE / 2,
          }}
        >
          <No3yGlassLayer control radius={SCROLL_BUTTON_SIZE / 2} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scroll to end"
            hitSlop={5}
            onPressIn={props.onScrollToEnd}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: SCROLL_BUTTON_SIZE / 2,
              backgroundColor: pressed ? palette.controlFinish.neutral.pressedWash : undefined,
            })}
          >
            <HugeIcon icon={ArrowDown01Icon} size={ICON_SIZE} color={palette.foreground} />
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/**
 * The thread ThreadDetailScreen resolves its pull request from (useThreadPr) for the pills: the
 * thread itself on the no3y layout, and elsewhere the thread without pull request references, so
 * the upstream layouts start no pull request read of their own.
 */
export function no3yPullRequestThread(
  thread: EnvironmentThreadShell,
  enabled: boolean,
): EnvironmentThreadShell {
  if (enabled) return thread;
  const { linkedPullRequest: _linked, branchPullRequest: _branch, ...rest } = thread;
  return { ...rest, pullRequests: NO_PULL_REQUESTS };
}

const NO_PULL_REQUESTS: EnvironmentThreadShell["pullRequests"] = [];

/** One pill, Figma's chip: glass (tinted for a pull request), a 16pt icon, 13pt text. */
function Pill(props: {
  readonly accessibilityLabel: string;
  readonly accessibilityHint?: string | undefined;
  readonly onPress: () => void;
  readonly palette: FlatGlassPalette;
  readonly tint?: string | undefined;
  /** An inner glow, as a box shadow: the stacked pull request's purple-to-green. */
  readonly glow?: string | undefined;
  /** A second button in the same glass, after the first: the learned next step's ×. */
  readonly trailing?: ReactNode;
  /** Caps the first button's width, so a long label truncates. */
  readonly maxWidth?: number;
  readonly children: ReactNode;
}) {
  const split = props.trailing !== undefined;
  return (
    <Animated.View
      entering={NO3Y_GLASS_IN}
      layout={NO3Y_LAYOUT}
      style={{
        height: PILL_HEIGHT,
        borderRadius: PILL_RADIUS,
        boxShadow: NATIVE_LIQUID_GLASS_SUPPORTED ? props.palette.pillSides : undefined,
        ...(split ? { flexDirection: "row" as const } : {}),
      }}
    >
      <No3yGlassLayer control radius={PILL_RADIUS} tint={props.tint} />
      {props.glow === undefined ? null : (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: PILL_RADIUS, boxShadow: props.glow }]}
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.accessibilityLabel}
        accessibilityHint={props.accessibilityHint}
        hitSlop={6}
        onPress={props.onPress}
        style={({ pressed }) => ({
          ...(split ? { paddingLeft: 12, paddingRight: 4 } : { flex: 1, paddingHorizontal: 12 }),
          ...(props.maxWidth === undefined ? {} : { maxWidth: props.maxWidth }),
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          borderRadius: PILL_RADIUS,
          ...(split ? { borderTopRightRadius: 0, borderBottomRightRadius: 0 } : {}),
          backgroundColor: pressed ? props.palette.controlFinish.neutral.pressedWash : undefined,
        })}
      >
        {props.children}
      </Pressable>
      {props.trailing}
    </Animated.View>
  );
}

const NEXT_STEP_ICON: Record<PickedComposerNextStep["kind"], HugeIconData> = {
  "open-pr": GitPullRequestIcon,
  babysit: ViewIcon,
  merge: GitMergeIcon,
  release: Rocket01Icon,
  learned: SparklesIcon,
};

/** The next step, sent on tap; a learned one carries an × that stops suggesting it. */
function NextStepPill(props: {
  readonly step: PickedComposerNextStep;
  readonly palette: FlatGlassPalette;
  readonly onSend: () => void;
}) {
  const { step, palette } = props;
  const { habit } = step;
  return (
    <Pill
      accessibilityLabel={`Send ${step.prompt}`}
      accessibilityHint={habit === null ? undefined : "You usually send this next"}
      onPress={props.onSend}
      palette={palette}
      maxWidth={220}
      trailing={
        habit === null ? undefined : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop suggesting this"
            hitSlop={6}
            onPress={() => forgetNo3yComposerHabit(habit)}
            style={({ pressed }) => ({
              alignItems: "center",
              justifyContent: "center",
              paddingLeft: 2,
              paddingRight: 12,
              borderTopRightRadius: PILL_RADIUS,
              borderBottomRightRadius: PILL_RADIUS,
              backgroundColor: pressed ? palette.controlFinish.neutral.pressedWash : undefined,
            })}
          >
            <HugeIcon icon={Cancel01Icon} size={14} color={palette.quietInk} />
          </Pressable>
        )
      }
    >
      <HugeIcon icon={NEXT_STEP_ICON[step.kind]} size={ICON_SIZE} color={palette.foreground} />
      {/* Shrinks so a long learned message truncates inside the max width. */}
      <View style={{ flexShrink: 1 }}>
        <PillText color={palette.foreground}>{step.label}</PillText>
      </View>
    </Pill>
  );
}

function PillText(props: { readonly color: string; readonly children: ReactNode }) {
  return (
    <Text
      numberOfLines={1}
      style={{
        ...NO3Y_BUTTON_TEXT.small,
        fontVariant: ["tabular-nums"],
        color: props.color,
      }}
    >
      {props.children}
    </Text>
  );
}

function NeedsYouDot(props: { readonly palette: FlatGlassPalette }) {
  return (
    <View
      style={{
        width: 6,
        height: 6,
        borderRadius: 3,
        marginLeft: 2,
        backgroundColor: props.palette.statusAttention,
      }}
    />
  );
}

/** Where the pills go when tapped, from the upstream control's props. */
interface PillTargets {
  /** The thread's activity sheet (No3yStatusSheet.tsx). */
  readonly sheet: () => void;
  readonly agents: (() => void) | null;
  readonly agentsLabel: string | undefined;
  readonly extension: { readonly label: string; readonly onPress: () => void } | null;
  readonly devices: (() => void) | null;
  readonly browser: (() => void) | null;
}

interface PillSpec {
  /** Null for the status pill, which draws its status glyph. */
  readonly icon: HugeIconData | null;
  readonly filled: boolean;
  readonly text: string;
  readonly accessibilityLabel: string;
  readonly onPress: () => void;
  /** The background group's chevron: it opens into the activity sheet. */
  readonly chevron: boolean;
  readonly needsYou: boolean;
  readonly quiet: boolean;
}

function counted(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** Every pill but the pull request's: its icon, words and target, decided once per kind. */
function pillSpec(
  segment: Exclude<No3yStatusSegment, { readonly kind: "pullRequest" }>,
  targets: PillTargets,
): PillSpec {
  const spec = (
    icon: HugeIconData | null,
    text: string,
    onPress: () => void,
    extra: Partial<Pick<PillSpec, "filled" | "chevron" | "accessibilityLabel">> = {},
  ): PillSpec => ({
    icon,
    text,
    onPress,
    accessibilityLabel: extra.accessibilityLabel ?? text,
    filled: extra.filled ?? false,
    chevron: extra.chevron ?? false,
    needsYou: segment.kind === "extension" ? false : segment.needsYou,
    quiet: segment.kind === "extension" || segment.kind === "status" ? false : segment.quiet,
  });
  switch (segment.kind) {
    case "status": {
      const { status } = segment;
      const text =
        status.kind === "compacting"
          ? "Compacting"
          : status.kind === "working"
            ? "Working"
            : status.label;
      return spec(null, text, targets.sheet);
    }
    case "extension":
      return spec(
        PuzzleIcon,
        targets.extension?.label ?? "Pi",
        targets.extension?.onPress ?? targets.sheet,
      );
    case "subagents":
      return spec(
        BotMessageSquareIcon,
        counted(segment.count, "subagent", "subagents"),
        // A child request can come from an earlier turn or a side chat, which only Activity lists.
        segment.needsYou || targets.agents === null ? targets.sheet : targets.agents,
        targets.agentsLabel === undefined ? {} : { accessibilityLabel: targets.agentsLabel },
      );
    case "processes":
      return spec(
        ComputerTerminal01Icon,
        counted(segment.count, "process", "processes"),
        targets.sheet,
      );
    case "monitors":
      return spec(
        ComputerActivityIcon,
        segment.count === 1 ? "Monitoring" : `${segment.count} monitors`,
        targets.sheet,
      );
    case "backgroundGroup":
      return spec(
        SquareStackIcon,
        counted(segment.count, "background task", "background tasks"),
        targets.sheet,
        { filled: true, chevron: true },
      );
    case "queue":
      return spec(Queue01Icon, `${segment.count} queued`, targets.sheet);
    case "devices":
      return spec(
        SmartPhone01Icon,
        segment.count === 1 ? "Device" : `${segment.count} devices`,
        targets.devices ?? targets.sheet,
      );
    case "browser":
      return spec(
        Globe02Icon,
        segment.count === 1 ? "Browser" : `${segment.count} tabs`,
        targets.browser ?? targets.sheet,
      );
  }
}

/**
 * The thread's pull request on its state's tinted glass (palette.prPill), a stack or several as
 * the layers glyph with how many more, and an open one's CI pill at its end.
 */
function PullRequestPill(props: {
  readonly pr: ThreadPrPresentation;
  readonly thread: EnvironmentThreadShell;
  readonly look: No3yPullRequestPill;
  readonly palette: FlatGlassPalette;
  readonly onPress: () => void;
}) {
  const { pr, look, palette } = props;
  const colors = look.several ? { ink: palette.foreground } : palette.prPill[look.tone];
  const gt = useGT();
  const checksState = useWatcherChecksState(props.thread, look);
  const checks =
    checksState === null
      ? null
      : {
          passing: gt`checks passing`,
          failing: gt`checks failing`,
          pending: gt`checks pending`,
        }[checksState];
  return (
    <Pill
      accessibilityLabel={
        checks === null ? pr.accessibilityLabel : `${pr.accessibilityLabel}, ${checks}`
      }
      onPress={props.onPress}
      palette={palette}
      tint={colors.tint}
      glow={look.several ? palette.prStackGlow : undefined}
    >
      <HugeIcon
        icon={look.several ? Layers01Icon : GitPullRequestIcon}
        filled={look.several}
        size={ICON_SIZE}
        color={colors.ink}
      />
      <PillText color={colors.ink}>{pr.number}</PillText>
      {look.several && look.more > 0 ? (
        <PillText color={colors.ink}>{`${look.more}+`}</PillText>
      ) : null}
      {checksState === null ? null : (
        <ChecksCiPill checks={checksState} ink={colors.ink} palette={palette} size="pill" />
      )}
    </Pill>
  );
}

/**
 * The snapshot's checks state is GitHub's rollup of every check; while it is not passing, the
 * pill rereads the checks one by one so it gates on required ones, as the PR watcher does.
 */
function useWatcherChecksState(thread: EnvironmentThreadShell, look: No3yPullRequestPill) {
  const link = look.checksLink;
  const connected = usePullRequestConnected(thread.environmentId);
  const supported =
    useEnvironmentServerConfig(thread.environmentId)?.environment.capabilities.pullRequestChecks ===
    true;
  // A passing rollup, or none, reads the same with or without the required gate.
  const gated =
    supported && link !== null && (look.checks === "pending" || look.checks === "failing");
  const live = useEnvironmentQuery(
    gated
      ? composerPullRequests.checks({
          environmentId: thread.environmentId,
          input: {
            projectId: thread.projectId,
            host: link.host,
            repository: link.repository,
            number: link.number,
          },
        })
      : null,
  );
  const intervalMs = pullRequestChecksRefreshIntervalMs(live.data?.checks ?? []);
  const { refresh } = live;
  useFocusEffect(() => {
    // A host that answers "no checks" (null) is not asked again.
    if (!gated || !connected || (live.isSuccess && live.data === null)) return;
    const timer = setInterval(refresh, intervalMs);
    return () => clearInterval(timer);
  });
  return no3yWatcherChecksState(look.checks, gated ? live.data : null, link);
}

function StatusIcon(props: { readonly icon: HugeIconData; readonly color: string }) {
  return <HugeIcon icon={props.icon} size={ICON_SIZE} color={props.color} />;
}

/** The mark for a transient status: the bead ring while working, a spinner while waiting on it. */
export function No3yStatusGlyph(props: {
  readonly status: No3yPillStatus;
  readonly palette: FlatGlassPalette;
}) {
  const { status, palette } = props;
  const ink = palette.foreground;
  switch (status.kind) {
    case "working":
      return <No3yBeadRing color={palette.statusWorking} size={16} />;
    case "compacting":
      return <StatusIcon icon={ArrowShrink02Icon} color={ink} />;
    case "connection":
      return status.tone === "reconnecting" ? (
        <Spinner />
      ) : (
        <StatusIcon icon={WifiDisconnected02Icon} color={ink} />
      );
    case "stop":
      return status.unresponsive ? (
        <StatusIcon icon={Alert02Icon} color={palette.statusAttention} />
      ) : (
        <Spinner />
      );
    case "lifecycle":
      return (
        <StatusIcon
          icon={status.state === "settled" ? CheckmarkCircle02Icon : Clock01Icon}
          color={ink}
        />
      );
    case "goal":
      return <StatusIcon icon={Target02Icon} color={ink} />;
    case "extension":
      return <StatusIcon icon={PuzzleIcon} color={ink} />;
    case "background":
      return <StatusIcon icon={ComputerTerminal01Icon} color={ink} />;
    case "child-input":
      return <StatusIcon icon={Robot01Icon} color={ink} />;
    case "preparing":
      return <Spinner />;
  }
}

function Spinner() {
  return (
    <View style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}>
      <AppActivityIndicator
        size="small"
        colorClassName="accent-icon-muted"
        style={{ transform: [{ scale: 0.7 }] }}
      />
    </View>
  );
}
