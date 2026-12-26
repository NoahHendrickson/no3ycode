import { reviewTone, type ReviewTone } from "@t3tools/client-runtime/fork-review-status";
import type { PullRequestChecksState } from "@t3tools/contracts/pullRequest";
import { type JSX, type ReactNode, type RefObject, useRef } from "react";

// Imported through the shim's own path rather than the `lucide-react` alias.
// This file is fork-owned, so there is no upstream import site to preserve —
// the alias exists to keep *upstream's* imports untouched, not this one.
// The inset half circle is fork-only: the component set's own blocked-on-you
// mark (Figma 364:17299 exports it at 9.75px).
import { AlarmClockIcon, CircleHalfInsetIcon, PenLineIcon } from "./icons/lucide-hugeicons";
import { cn } from "~/lib/utils";
import { BEAD_RING_PERIOD, bakeBeadRingFilm } from "./beadRing";
import { useDoneCelebration } from "./doneCelebration";
import { type ForkWorkingMark, useForkWorkingMark } from "./forkWorkingMark";

/** The trailing slot of a Sidebar V2 card row's title line, and this module
    owns every status form that can land in it. Every status resolves to one
    mark so the trailing column stays optically aligned no matter which state
    a row is in — the *form* carries the meaning (falling pixels mean the
    agent is running; a static mark means it stopped), and the hue reinforces
    it. Rain while working is the phanttom Ghostty vocabulary this started
    from; the settled marks follow the component set (Figma 364:17299,
    "thread card v3"): a 10px dot for Done (blue — a finished turn you have
    not read) and Idle (muted), one amber mark for the blocked-on-you states (a
    ring with an inset filled half), and a filled
    warning circle for Failed.
    Text labels ("Working", "Approval") are gone — at 282px wide the label
    crowded out the branch name, and the row already says what it is through
    the mark plus the duration readout.

    Form now separates more than rain / dot / clock: Approval and Input
    both mean "waiting on you" and share the amber and the glyph, while Done and
    Idle share the dot and differ by hue (blue vs muted). Screen
    readers get the `role="status"` label SidebarV2 renders alongside the
    mark. */

export type SidebarV2StatusTone = "working" | "done" | "approval" | "input" | "failed";

/** The tones a *dot* can carry. `working` is excluded by construction: a working
    row always draws the rain, so a working dot is unreachable — the type is what
    keeps that true as `topStatus` in SidebarV2 grows new branches. */
export type SidebarV2DotTone = Exclude<SidebarV2StatusTone, "working">;

const TONE_TEXT_CLASS: Record<SidebarV2DotTone, string> = {
  done: "text-sidebar-v2-status-done",
  approval: "text-sidebar-v2-status-approval",
  input: "text-sidebar-v2-status-input",
  failed: "text-sidebar-v2-status-failed",
};

const REVIEW_TONE_CLASS: Record<ReviewTone, string> = {
  codex: "text-(--sidebar-v2-review-codex)",
  claude: "text-(--sidebar-v2-review-claude)",
  neon: "text-(--sidebar-v2-review-neon)",
};

/** Every settled mark draws in the same box: the rain's 14px on the tall
    axis, 12px on the wide one — the glyphs pad their 24 grid, so a 12px icon
    draws about the design's 9.75px circle, and the 10px dots centre in the
    same width — so a card's mark sits on its content edge and a slim row's
    14px slot centres it. */
const MARK_SLOT_CLASS = "flex h-3.5 w-3 shrink-0 items-center justify-center";

// Geometry from PixelSparkleView: a 3x5 grid on a 3.8px pitch with 2.85px cells
// rounded at 28% of their size. Native units land at 10.45×18.05; the mark
// scales that into the leading 14px status slot (height-bound, aspect kept)
// so the rain reads with the title text instead of hanging below its baseline.
//
// The native view runs four columns; this is three. At 16px the fourth column
// read as density rather than as a separate falling stream, and the mark is
// competing for width with the elapsed time beside it.
const ROWS = 5;
const PITCH = 3.8;
const CELL = 2.85;
/** The status slot's tall axis — the box every settled mark shares. */
const SLOT = 14;

/** Per-column clock, straight off the Swift constants: `speed` and `phase` come
    from its `frac(sin(n) * 43758.5453)` hash, one fall takes `(rows + 3) / speed`
    seconds, and `phase` becomes a negative delay. This is what keeps the columns
    permanently out of step with each other.

    These are the hash's first three outputs (n = 0, 1, 2). Dropping the *last*
    entry rather than one from the middle is what keeps them the values that
    hash actually produces, so the table can still be checked against the Swift
    source. */
const COLUMNS: ReadonlyArray<{ speed: number; phase: number }> = [
  { speed: 2.5, phase: 0 },
  { speed: 4.504345, phase: 1.961008 },
  { speed: 3.80266, phase: 2.768793 },
];

/** Derived, not declared: a hand-kept count that disagreed with the table would
    silently crop or pad the box while every drop kept rendering. */
const COLS = COLUMNS.length;

const RAIN_SPAN = ROWS + 3;

/** The alpha curve every drop follows: a bright head, an exponential trail
    above it, a sharp falloff below, with Swift's "discard anything under
    0.02" cutoff. Every frame of the rain film samples it. */
function rainAlpha(dy: number): number {
  const alpha = dy >= 0 ? Math.exp(-dy * 0.8) : Math.exp(dy * 8);
  return alpha >= 0.02 ? alpha : 0;
}

/** Seconds to rewind this row's working mark by. Native phanttom drives every tab from
    one shared wall clock, so its working tabs all fall in lockstep; here a
    sidebar full of working threads would read as a single blinking block, so
    each row gets its own offset. Hashing the thread key rather than randomizing
    is what makes the spread deterministic: the same thread always draws the same
    offset, so a re-render cannot reshuffle the row's phase, and a remount picks
    up where the row would have been (the films run on the document timeline).
    Every column moves
    by the same absolute amount, which preserves their relationship to each
    other: the row looks exactly like one that started working moments earlier. */
export function workingMarkOffsetSeconds(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  // FNV alone leaves the high bits barely moved between keys that differ only
  // in their last character, which is exactly what sequential thread ids look
  // like — the offsets then land within a second of each other and the rows
  // still read as synchronised. The murmur3 finalizer avalanches them apart.
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return ((hash >>> 0) / 0x1_0000_0000) * 32;
}

const WIDTH = (COLS - 1) * PITCH + CELL;
const HEIGHT = (ROWS - 1) * PITCH + CELL;
/** Drawn width: fit the 14px rain box on the tall axis, keep the native aspect. */
const DRAW_WIDTH = (WIDTH / HEIGHT) * SLOT;

/** Reduce Motion gets a still frame rather than nothing at all, matching the
    native view, which renders a `t = 0.6` snapshot instead of hiding the
    indicator. */
const STILL_SECONDS = 0.6;

interface FilmCell {
  readonly x: number;
  readonly y: number;
  readonly opacity: number;
}

function once<T>(make: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= make());
}

/** `seconds` folded into `[0, period)`, negatives included. */
function wrap(seconds: number, period: number): number {
  return ((seconds % period) + period) % period;
}

/** One loop of a mark baked into an SVG mask, frame under frame. `frame(index)`
    places the lit cells of that frame in frame-local units. Opacities are
    sampled at each frame's midpoint, so a stepped frame is never more than
    half a frame early or late. Stretched (`preserveAspectRatio="none"`)
    because layout rounds the strip to 1/64px, and an aspect-kept fit would
    drift the deeper frames off the clip. */
function bakeFilm(
  width: number,
  frameHeight: number,
  frames: number,
  cell: { readonly width: number; readonly height: number; readonly rx?: number },
  frame: (index: number) => Iterable<FilmCell>,
): string {
  let body = "";
  for (let index = 0; index < frames; index++) {
    for (const { x, y, opacity } of frame(index)) {
      if (opacity < 0.002) continue;
      body += `<use href='#c' x='${x.toFixed(3)}' y='${(index * frameHeight + y).toFixed(3)}' opacity='${opacity.toFixed(3)}'/>`;
    }
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${width} ${frameHeight * frames}' preserveAspectRatio='none'><defs><rect id='c' width='${cell.width.toFixed(3)}' height='${cell.height.toFixed(3)}' rx='${(cell.rx ?? 0).toFixed(3)}'/></defs>${body}</svg>`;
  // A blob URL rather than a data URI: every strip names the film in its
  // inline style, and a data URI would copy the whole SVG into each one.
  return `url("${URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }))}")`;
}

/** Every film plays at this rate, and steps on the same grid of the document
    timeline: marks out of step each woke the compositor on vsyncs of their own
    (measured in .fork/customizations.yaml#fork-working-mark). */
const FILM_FPS = 30;
const FILM_FRAME_MS = 1000 / FILM_FPS;

/** The frame count that plays a loop of `seconds` at FILM_FPS. */
function filmFrames(seconds: number): number {
  return Math.round(seconds * FILM_FPS);
}

/** One strip of a working mark: the baked film, coloured by the status token
    through the mask, stepped by a single compositor transform animation.
    The strip is `frames` clip boxes tall, so a frame is exactly the clip's
    height, and a loop lasts `frames / FILM_FPS`. `startSeconds` is how far
    into its loop the strip is at time zero; `column` masks the film to one
    column, in CSS px. The keyframe name stays in a class so
    `motion-reduce:animate-none` can still win (a class cannot override an
    inline `animation-name`); the inline transform is the still frame left
    once it does. */
function FilmStrip(props: {
  readonly film: string;
  readonly frames: number;
  readonly startSeconds: number;
  readonly column?: { readonly left: number; readonly width: number };
  readonly still?: boolean | undefined;
  /** The moving film's fill; the status working hue unless a form picks its own. */
  readonly ink?: string | undefined;
}) {
  const period = props.frames / FILM_FPS;
  // The outer modulo only catches floating-point error at the top of the range.
  const frameAt = (seconds: number) => Math.floor(wrap(seconds, period) * FILM_FPS) % props.frames;
  const still = frameAt(props.startSeconds + STILL_SECONDS);
  return (
    <span
      // A CSS animation starts on the frame it is created (mount, a hidden row shown again,
      // reduced motion turned off), off the grid; its first event moves the start onto it. The
      // delay keeps the phase, so the frames before that are already the right ones.
      onAnimationStart={(event) => {
        for (const animation of event.currentTarget.getAnimations()) animation.startTime = 0;
      }}
      className={
        props.still
          ? "absolute inset-x-0 top-0 bg-current"
          : cn(
              "absolute inset-x-0 top-0 animate-[sidebar-v2-film_linear_infinite] motion-reduce:animate-none",
              props.ink ?? "bg-sidebar-v2-status-working",
            )
      }
      style={{
        height: `${props.frames * 100}%`,
        maskImage: props.film,
        maskSize: props.column ? `${props.column.width}px 100%` : "100% 100%",
        maskPosition: props.column ? `${props.column.left}px 0` : undefined,
        maskRepeat: "no-repeat",
        transform: `translateY(${(-still / props.frames) * 100}%)`,
        // Unrounded: a rounded loop drifts off the grid over minutes.
        animationDuration: `${period}s`,
        animationTimingFunction: `steps(${props.frames})`,
        animationDelay: `${-frameAt(props.startSeconds) * FILM_FRAME_MS}ms`,
      }}
    />
  );
}

/** Mark units to CSS px: the 14px slot over the grid's native height. */
const RAIN_SCALE = SLOT / HEIGHT;

/** Every column runs the same five-row fall at its own speed, to a whole number of frames so it
    stays on the shared grid: a single-column film each, masked at its column's x. */
const RAIN_STRIPS = COLUMNS.map((column, col) => {
  const frames = filmFrames(RAIN_SPAN / column.speed);
  return {
    key: column.phase,
    frames,
    film: once(() =>
      bakeFilm(CELL, HEIGHT, frames, { width: CELL, height: CELL, rx: CELL * 0.28 }, (index) =>
        Array.from({ length: ROWS }, (_, row) => ({
          x: 0,
          y: row * PITCH,
          opacity: rainAlpha(((index + 0.5) / frames) * RAIN_SPAN - 1.5 - row),
        })),
      ),
    ),
    startSeconds: column.phase / column.speed,
    column: { left: col * PITCH * RAIN_SCALE, width: CELL * RAIN_SCALE },
  };
});

interface WorkingMarkProps {
  readonly seed: string;
  readonly still?: boolean | undefined;
}

/** Cells baked into a mask rather than positioned elements on purpose. A
    2.85px box on a 3.8px pitch never lands on a device-pixel boundary, and
    browsers snap element backgrounds to whole pixels — so the cells would
    paint at visibly different widths depending on each one's subpixel offset.
    The SVG keeps the fractional geometry and antialiases it, which is what the
    native Canvas does too, so every drop stays exactly square. */
function SidebarV2WorkingRain({ seed, still }: WorkingMarkProps) {
  const offset = workingMarkOffsetSeconds(seed);
  return (
    <span
      aria-hidden
      className="relative block h-3.5 shrink-0 overflow-hidden"
      style={{ width: DRAW_WIDTH }}
    >
      {RAIN_STRIPS.map((strip) => (
        <FilmStrip
          key={strip.key}
          film={strip.film()}
          frames={strip.frames}
          startSeconds={strip.startSeconds + offset}
          column={strip.column}
          still={still}
        />
      ))}
    </span>
  );
}

// DNA helix, from the "Sequencing" thinking chip: a 7x7 grid in a 56-unit box
// with a 2-unit gap, square cells. Two strands cross each row as sin/cos of one
// phase, and each row trails the one above it by a fixed phase step, so the
// strands twist down the grid.
//
// Drawn at 12px rather than the chip's 16/24 because the card's status box is
// 12px wide and clips; every other working slot is 14px and centres it.
const HELIX_GRID = 7;
const HELIX_BOX = 56;
const HELIX_GAP = 2;
const HELIX_CELL = (HELIX_BOX - (HELIX_GRID - 1) * HELIX_GAP) / HELIX_GRID;

/** Radians per second, and the phase each row trails the one above it by. */
const HELIX_SPEED = 3.2;
const HELIX_ROW_LAG = 0.785;
/** One film loop is a half twist (π, not 2π): moving the phase by π swaps the
    two strands along with their depth weights, which leaves the `max` in
    `helixAlpha` unchanged. Rounded to whole frames, which plays it ~1.5% fast. */
const HELIX_FRAMES = filmFrames(Math.PI / HELIX_SPEED);

/** The drawn opacity of a cell in `column` at strand phase `phase`. Each strand
    lights the cells nearest it with an exponential falloff, dimmed while it is
    on the far side of the twist; cells under 0.08 are not drawn at all, and lit
    ones sit on a 10% floor — the chip's `cellN`. Every row runs the same curve,
    only phase-shifted. */
export function helixAlpha(column: number, phase: number): number {
  const sin = Math.sin(phase);
  const cos = Math.cos(phase);
  const alpha = Math.max(
    Math.exp(-Math.abs(column - (3 + 2.45 * sin)) * 2.4) * (0.4 + 0.6 * (0.5 + 0.5 * cos)),
    Math.exp(-Math.abs(column - (3 - 2.45 * sin)) * 2.4) * (0.4 + 0.6 * (0.5 - 0.5 * cos)),
  );
  return alpha > 0.08 ? 0.1 + 0.9 * alpha : 0;
}

const helixFilm = once(() =>
  bakeFilm(HELIX_BOX, HELIX_BOX, HELIX_FRAMES, { width: HELIX_CELL, height: HELIX_CELL }, (index) =>
    Array.from({ length: HELIX_GRID * HELIX_GRID }, (_, cell) => {
      const column = cell % HELIX_GRID;
      const row = Math.floor(cell / HELIX_GRID);
      return {
        x: column * (HELIX_CELL + HELIX_GAP),
        y: row * (HELIX_CELL + HELIX_GAP),
        opacity: helixAlpha(column, ((index + 0.5) / HELIX_FRAMES) * Math.PI - row * HELIX_ROW_LAG),
      };
    }),
  ),
);

/** A baked film rather than the chip's per-frame canvas, so a working row
    costs no requestAnimationFrame loop — seeded by the shared per-thread
    offset. */
function SidebarV2WorkingHelix({ seed, still }: WorkingMarkProps) {
  return (
    <span aria-hidden className="relative block size-3 shrink-0 overflow-hidden">
      <FilmStrip
        film={helixFilm()}
        frames={HELIX_FRAMES}
        startSeconds={workingMarkOffsetSeconds(seed)}
        still={still}
      />
    </span>
  );
}

const BEAD_RING_FRAMES = filmFrames(BEAD_RING_PERIOD);
/** Baked at 3x the 15px box, so it stays sharp on any display up to 3x. */
const beadRingFilm = once(() => bakeBeadRingFilm(BEAD_RING_FRAMES, 45));

/** One film strip, as the helix: the ring is 12px across, a step past the 10px status dots, in
    a 15px box held to the 12x14 slot. */
function SidebarV2WorkingBeadRing({
  seed,
  still,
  ink,
}: WorkingMarkProps & { readonly ink?: string }) {
  return (
    <span
      aria-hidden
      // oxlint-disable-next-line shadcn/no-arbitrary-values -- optical nudges that centre the film on the 12px marks
      className="relative -mx-[1.5px] -my-[0.5px] block size-3.75 shrink-0 overflow-hidden"
    >
      <FilmStrip
        film={beadRingFilm()}
        frames={BEAD_RING_FRAMES}
        startSeconds={workingMarkOffsetSeconds(seed)}
        still={still}
        ink={ink}
      />
    </span>
  );
}

/** @public — every working form by name; Storybook's Fork/Status mark story maps over it. */
export const SIDEBAR_V2_WORKING_MARK_FORMS: Record<
  ForkWorkingMark,
  (props: WorkingMarkProps) => JSX.Element
> = {
  bead: SidebarV2WorkingBeadRing,
  // The surface's text ink: white on dark surfaces, dark where white would vanish.
  "bead-white": (props) => <SidebarV2WorkingBeadRing {...props} ink="bg-foreground" />,
  helix: SidebarV2WorkingHelix,
  rain: SidebarV2WorkingRain,
};

/** The working mark every surface draws — sidebar rows, the chat working row,
    the composer pill — in the form picked under Settings → Appearance. `still`
    draws one frame in the surrounding text colour, for using the mark as an icon. */
export function SidebarV2WorkingMark({ seed, still }: WorkingMarkProps) {
  const Form = SIDEBAR_V2_WORKING_MARK_FORMS[useForkWorkingMark()];
  return <Form seed={seed} still={still} />;
}

/** The settled counterpart to the rain. Done and Failed are the design's 10px
    dot, blue and red; the blocked-on-you states (Input and Approval) share
    one inset ring with a filled half, after Hugeicons Progress03, per Noey
    (2026-11-29), so "waiting on you" reads apart by form. It inks a ~9.75px
    circle: the same visual weight as the 10px dot. */
function SidebarV2StatusDot({
  tone,
  dotRef,
}: {
  tone: SidebarV2DotTone;
  dotRef: RefObject<HTMLSpanElement | null>;
}) {
  return (
    <span aria-hidden className={cn(MARK_SLOT_CLASS, TONE_TEXT_CLASS[tone])}>
      {tone === "approval" || tone === "input" ? (
        // Its ring is r=10 on the 24 grid; 11px inks the same 9.75px footprint as the 10px dot.
        <CircleHalfInsetIcon className="size-2.75" />
      ) : (
        <span ref={dotRef} className="size-2.5 rounded-full bg-current" />
      )}
    </span>
  );
}

/** Idle — a thread with nothing pending. The same 10px circle as Done, but
    hollow and on the muted channel, per Noey (2026-09-09): "nothing here"
    reads from both the empty form and the hue, and the slot still holds a
    mark in every state instead of switching between a mark and a string. */
export function SidebarV2IdleMark() {
  return (
    <span aria-hidden data-fork-idle-mark="" className={MARK_SLOT_CLASS}>
      <span className="size-2.5 rounded-full border border-muted-foreground" />
    </span>
  );
}

/** Woke keeps a glyph rather than a dot: it is a *modifier* on an otherwise
    settled row, not one of the five statuses, and an amber dot would be
    indistinguishable from Approval — the one state it must never be confused
    with, since Approval is blocking and Woke is not. */
function SidebarV2WokeMark() {
  return (
    <span aria-hidden className={MARK_SLOT_CLASS}>
      <AlarmClockIcon className="size-2.5 text-sidebar-v2-status-approval" />
    </span>
  );
}

/** Draft — a thread that exists only client-side until its first send. A pencil
    says "unsent, still being written", which no hue in the settled palette can.
    Muted like the idle dot, since a draft is waiting on the user and not on
    the agent. */
/** @public — part of the status-mark set the draft-rows guard asserts on. */
export function SidebarV2DraftMark() {
  return (
    <span aria-hidden className={MARK_SLOT_CLASS}>
      <PenLineIcon data-fork-draft-pencil="" className="size-2.5 text-muted-foreground/70" />
    </span>
  );
}

/** Monitoring — background watch work that is still alive but not actively
    turning. Same 10px dot in the same box as the other marks so the trailing
    column stays aligned; the slow white opacity breath (50% → 20%) is the
    signal, not a hue or a text label. Keyframes in `theme.custom.css` are
    duty-cycled and stepped so the compositor is not woken every vsync. */
function SidebarV2MonitoringMark() {
  return (
    <span aria-hidden className={MARK_SLOT_CLASS}>
      <span data-fork-monitoring-pulse className="size-2.5 rounded-full" />
    </span>
  );
}

/** Reviewing: the agent waits on a delegated review. A lens in the reviewing provider's colour,
    as wide as the working ring; its pupil fades on the monitoring breath's clock. */
function SidebarV2ReviewMark({ driver }: { readonly driver: string | null }) {
  const tone = reviewTone(driver);
  return (
    <span
      aria-hidden
      className={cn(MARK_SLOT_CLASS, tone === null ? "text-foreground" : REVIEW_TONE_CLASS[tone])}
    >
      {/* One drawing: as its own box, the pulsing pupil snaps half a pixel off the ring's centre. */}
      <svg viewBox="0 0 12 12" className="size-3 contain-paint">
        <circle cx={6} cy={6} r={5.25} fill="none" stroke="currentColor" strokeWidth={1.5} />
        <circle data-fork-review-pupil="" cx={6} cy={6} r={2.5} fill="currentColor" />
      </svg>
    </span>
  );
}

/** Working, drawn still where nothing should move (a status chip in a message): the bead
    ring's outline closed into a full ring, at its 12px size and stroke. */
export function SidebarV2StillWorkingMark() {
  return (
    <span aria-hidden className={MARK_SLOT_CLASS}>
      {/* oxlint-disable-next-line shadcn/no-arbitrary-values -- the working ring's 1.5px stroke */}
      <span className="size-3 rounded-full border-[1.5px] border-sidebar-v2-status-working" />
    </span>
  );
}

/** Waiting, drawn still: the monitoring dot at rest, in the muted ink. */
export function SidebarV2StillMonitoringMark() {
  return (
    <span aria-hidden className={cn(MARK_SLOT_CLASS, "text-muted-foreground")}>
      <span className="size-2.5 rounded-full bg-current" />
    </span>
  );
}

// Not pullRequestChecksStatePresentation's glyph tones: a 6px dot on the PR chip's pale fill needs
// the legibility-tuned -foreground ramp (700 light, 400 dark) to keep 3:1 non-text contrast.
const CHECKS_DOT_CLASS: Record<PullRequestChecksState, string> = {
  passing: "bg-success-foreground",
  pending: "bg-warning-foreground",
  failing: "bg-destructive-foreground",
};

/** A pull request's CI: green once its checks pass, amber while they run, red when one fails.
    Still while running, like every settled mark; the PR chip carries it in its CI pill. */
export function PullRequestChecksDot({ state }: { readonly state: PullRequestChecksState }) {
  return (
    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", CHECKS_DOT_CLASS[state])} />
  );
}

export type SidebarV2TopStatusMark =
  | { readonly label: string; readonly mark: "working"; readonly tone?: "working" }
  | { readonly label: string; readonly mark: "monitoring" }
  | { readonly label: string; readonly mark: "review"; readonly reviewDriver: string | null }
  | { readonly label: string; readonly mark: "woke"; readonly tone?: SidebarV2DotTone }
  | { readonly label: string; readonly mark: "dot"; readonly tone: SidebarV2DotTone };

/** A 16px icon with a status mark in the bottom-right corner. By default the mark sits on
    a surface-colored disc. The cutout masks the icon around the mark on varying backgrounds.
    Either can render alone. Idle draws a hollow dot. Callers voice the status for screen readers. */
export function SidebarV2StatusBadge(props: {
  /** The icon corner the mark sits on; "top" clears account initials along the bottom. */
  readonly markPlacement?: "top" | "bottom" | undefined;
  readonly cutout?: boolean;
  readonly children?: ReactNode;
  readonly status?:
    | {
        readonly mark: SidebarV2TopStatusMark | null;
        readonly seed: string;
        readonly celebrate?: boolean | undefined;
      }
    | undefined;
  /** Layout only. */
  readonly className?: string | undefined;
}) {
  const { status } = props;
  const mark =
    status === undefined ? null : (
      <SidebarV2StatusMark
        status={status.mark}
        seed={status.seed}
        idle="dot"
        celebrate={status.celebrate}
      />
    );
  const icon = props.children ?? null;
  return (
    <span
      aria-hidden
      className={cn("relative flex size-4 shrink-0 items-center justify-center", props.className)}
    >
      {props.cutout && icon !== null && mark !== null ? (
        <span
          className="flex size-full items-center justify-center"
          style={{
            maskImage:
              "radial-gradient(circle at 87.5% 87.5%, transparent calc(1.5 * var(--spacing)), black calc(1.625 * var(--spacing)))",
          }}
        >
          {icon}
        </span>
      ) : (
        (icon ?? mark)
      )}
      {icon === null || mark === null ? null : (
        <span
          className={cn(
            "absolute -right-1 flex size-3 items-center justify-center",
            props.markPlacement === "top" ? "-top-1" : "-bottom-1",
            !props.cutout && "rounded-full bg-background",
          )}
        >
          <span className="flex scale-75 items-center justify-center">{mark}</span>
        </span>
      )}
    </span>
  );
}

/** One mark renderer for card and slim rows so monitoring is never a second path. */
export function SidebarV2StatusMark(props: {
  readonly status: SidebarV2TopStatusMark | null;
  /** The rain's phase, and the Done celebration's key: rows pass their scoped thread key. */
  readonly seed: string;
  /** Card rows draw the idle dot; without one an idle mark draws nothing.
      Unpromoted drafts use the pencil as their idle glyph. */
  readonly idle?: "dot" | "draft";
  /** False where nothing should move: a Done dot that turns up there does not celebrate. */
  readonly celebrate?: boolean | undefined;
}) {
  const status = props.status;
  const dot = useRef<HTMLSpanElement>(null);
  useDoneCelebration(props.celebrate === false ? null : props.seed, status, dot);
  if (status === null) {
    if (props.idle === "draft") {
      return (
        <>
          <span className="sr-only">Draft</span>
          <SidebarV2DraftMark />
        </>
      );
    }
    if (props.idle === "dot") {
      return (
        <>
          <span className="sr-only">Idle</span>
          <SidebarV2IdleMark />
        </>
      );
    }
    return null;
  }
  return (
    <>
      <span role="status" className="sr-only">
        {status.label}
      </span>
      {status.mark === "monitoring" ? (
        <SidebarV2MonitoringMark />
      ) : status.mark === "review" ? (
        <SidebarV2ReviewMark driver={status.reviewDriver} />
      ) : status.mark === "working" ? (
        <SidebarV2WorkingMark seed={props.seed} />
      ) : status.mark === "woke" ? (
        <SidebarV2WokeMark />
      ) : (
        <SidebarV2StatusDot tone={status.tone} dotRef={dot} />
      )}
    </>
  );
}
