/**
 * Flat Glass visual tokens for no3y Code mobile — translated from
 * `apps/web/src/theme.custom.palettes.css` (`cool-darker`) and
 * `apps/web/src/theme.custom.css` (`sidebar-v2-status-*`).
 * See `.fork/customizations.yaml#no3y-mobile-redesign`.
 */
import { reviewTone, type ReviewTone } from "@t3tools/client-runtime/fork-review-status";

import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { NO3Y_PAGE_COLOR } from "./no3yPageColor";

export const NO3Y_DOCK_ITEM_HEIGHT = 44;
/** Space under the dock's items on a home-indicator iPhone. */
export const NO3Y_DOCK_ITEM_BOTTOM = 19;
/** The dock band, from the screen bottom to the top of its items. */
export const NO3Y_DOCK_HEIGHT = NO3Y_DOCK_ITEM_BOTTOM + NO3Y_DOCK_ITEM_HEIGHT;
/** From the dock to a question card, or to the composer's own 6pt gutter (COMPOSER_BOTTOM_GUTTER). */
export const NO3Y_DOCK_CARD_GAP = 6;
/** From the dock to a tray's bar: the card gap plus that gutter, level with the composer. */
export const NO3Y_DOCK_BAR_GAP = 12;
/** How much of the dock band sits inside the bottom safe area (the home indicator's 34pt). */
const NO3Y_DOCK_SAFE_AREA_SINK = 34;
/** The top of the soft fade behind the dock and the bottom bars. */
export const NO3Y_BOTTOM_FADE_HEIGHT = 20;

/** Round buttons and pills on the no3y screens: header buttons, filter/sort, composer controls. */
export const NO3Y_CONTROL_SIZE = 44;
/** Status marks at card size (thread cards, peeks, runs, chat rows, bot tiles, subagent sheets). */
export const NO3Y_STATUS_MARK_SIZE = 20;
/** The controls inside the composer card (+, model chip, mic, send/stop/resume): a step smaller. */
export const NO3Y_COMPOSER_CONTROL_SIZE = 40;

/** Weights for the no3y screens; the family is the app's, the system font (SF Pro) on iOS. */
export const NO3Y_FONT = {
  regular: { fontWeight: "400" },
  medium: { fontWeight: "500" },
  semibold: { fontWeight: "600" },
} as const;

/** Buttons with a label, by height: 36pt in a card's row, 44pt where a button stands alone. */
export const NO3Y_BUTTON_TEXT = {
  small: { ...NO3Y_FONT.medium, fontSize: 13, lineHeight: 16 },
  medium: { ...NO3Y_FONT.semibold, fontSize: 16, lineHeight: 20 },
} as const;
export const NO3Y_BUTTON_SMALL = 36;
/** The small pills above the composer and on New agent. */
export const NO3Y_CHIP_HEIGHT = 32;

/** How strong the edge is: on a wash, on a solid colour, on the primary button's fill, or the rim
    alone for the pull request chips, which repeat down lists and pay a layer per shadow. */
export type No3yControlTone = "neutral" | "tinted" | "primary" | "chip";

interface ControlFinish {
  /** The rim light, glow, side outline and shadow over the fill, as one box shadow. */
  readonly edge: string;
  readonly pressedWash: string;
}

/**
 * The Liquid Glass control edge from the owner's Figma file: a rim line, a tight rim and two
 * glows, the same from the top and the bottom, with a dark line down each side. Figma adds the
 * light to the fill, so here it is alpha over whatever colour the control has.
 */
function controlEdge(edge: {
  readonly light: string;
  readonly rim?: number;
  readonly tight?: number;
  readonly glow?: number;
  readonly wide?: number;
  readonly side: string;
  readonly raised?: string;
}): string {
  const fromBothEnds = (y: number, blur: number, spread: number, alpha?: number) =>
    alpha === undefined
      ? []
      : [y, -y].map(
          (offset) => `inset 0px ${offset}px ${blur}px ${spread}px rgba(${edge.light}, ${alpha})`,
        );
  return [
    ...fromBothEnds(1.1, 1, -0.6, edge.rim),
    ...fromBothEnds(6.5, 1, -6, edge.tight),
    ...fromBothEnds(6, 4, -6, edge.glow),
    ...fromBothEnds(14, 10.67, -14, edge.wide),
    `0.5px 0px 0px 0px ${edge.side}`,
    `-0.5px 0px 0px 0px ${edge.side}`,
    ...(edge.raised === undefined ? [] : [edge.raised]),
  ].join(", ");
}

/** The control's edge, and while pressed a wash over its fill (a spread wider than any control). */
export function no3yControlFinish(
  palette: FlatGlassPalette,
  tone: No3yControlTone,
  pressed = false,
): { readonly boxShadow: string } {
  const { edge, pressedWash } = palette.controlFinish[tone];
  return { boxShadow: pressed ? `${edge}, inset 0px 0px 0px 1000px ${pressedWash}` : edge };
}

export function no3yDockBottom(bottomSafeArea: number): number {
  return Math.max(bottomSafeArea - NO3Y_DOCK_SAFE_AREA_SINK, 0);
}

export interface FlatGlassPalette {
  readonly stageBackground: string;
  readonly panelTint: string;
  readonly panelFallback: string;
  readonly panelBorder: string;
  readonly hairline: string;
  /** The line down each side of the small glass pills (fork/No3yStatusPill.tsx). */
  readonly pillSides: string;
  readonly controlFinish: Readonly<Record<No3yControlTone, ControlFinish>>;
  readonly foreground: string;
  /** Every thread title, whatever its status, read state or shelf: pure white in dark. */
  readonly titleInk: string;
  readonly quietInk: string;
  readonly faintInk: string;
  readonly rowPressed: string;
  readonly rowSelected: string;
  readonly controlSurface: string;
  readonly controlBorder: string;
  readonly activePillSurface: string;
  readonly peekRing: string;
  readonly centerButtonActiveSurface: string;
  readonly centerButtonActiveInk: string;
  readonly peekBackdrop: string;
  /** Section labels. */
  readonly sectionInk: string;
  /** Thread card meta (model, project). */
  readonly metaInk: string;
  /** Pull request marks by state, the Mac's PR tones (fork/no3yPullRequestTone.ts). */
  readonly prOpen: string;
  readonly prMerged: string;
  readonly prClosed: string;
  readonly prDraft: string;
  /** The pull request pill above the composer: tinted glass and ink per state (Figma 60:2786). */
  readonly prPill: Readonly<
    Record<
      "open" | "merged" | "closed" | "draft",
      { readonly tint?: string | undefined; readonly ink: string }
    >
  >;
  /** The CI pill's wash inside a pull request chip (the Mac's black-25 dark, black-8 light). */
  readonly checksWash: string;
  /** The stacked pull request pill's purple-to-green inner glow, as a box shadow. */
  readonly prStackGlow: string;
  /** The effort slider's track. */
  readonly circleFill: string;
  /** Primary (send) button and its glyph. */
  readonly primaryFill: string;
  readonly primaryInk: string;
  readonly usageRingTrack: string;
  readonly usageRingRemaining: string;
  readonly statusWorking: string;
  readonly statusReview: Readonly<Record<ReviewTone, string>>;
  readonly statusDone: string;
  readonly statusAttention: string;
  readonly statusFailed: string;
  readonly statusMonitoring: string;
  readonly statusIdleBorder: string;
  /** The user's sent bubble: a translucent wash over the page, like the Mac's glass bubble. */
  readonly userBubble: string;
  /** A card on the page: a 4% wash. */
  readonly cardWash: string;
  /** Inline code in a reply: link-blue ink on a blue-tinted chip. */
  readonly inlineCodeInk: string;
  readonly inlineCodeWash: string;
}

const RAISED = "0px 4px 16px 0px rgba(0, 0, 0, 0.1)";
const DARK_SIDE = "rgba(0, 0, 0, 0.35)";
const LIGHT_SIDE = "rgba(20, 22, 24, 0.12)";

const DARK_FLAT_GLASS: FlatGlassPalette = {
  stageBackground: NO3Y_PAGE_COLOR,
  panelTint: "rgba(30, 30, 30, 0.72)",
  panelFallback: "rgba(24, 27, 30, 0.88)",
  panelBorder: "rgba(255, 255, 255, 0.13)",
  hairline: "rgba(255, 255, 255, 0.12)",
  pillSides: `0.5px 0px 0px 0px ${DARK_SIDE}, -0.5px 0px 0px 0px ${DARK_SIDE}`,
  controlFinish: {
    neutral: {
      edge: controlEdge({
        light: "255, 255, 255",
        rim: 0.23,
        tight: 0.12,
        glow: 0.07,
        wide: 0.075,
        side: DARK_SIDE,
      }),
      pressedWash: "rgba(255, 255, 255, 0.12)",
    },
    chip: {
      edge: controlEdge({ light: "255, 255, 255", rim: 0.3, side: DARK_SIDE }),
      pressedWash: "rgba(255, 255, 255, 0.12)",
    },
    tinted: {
      edge: controlEdge({
        light: "255, 255, 255",
        rim: 0.45,
        tight: 0.22,
        glow: 0.16,
        wide: 0.1,
        side: DARK_SIDE,
        raised: RAISED,
      }),
      pressedWash: "rgba(255, 255, 255, 0.12)",
    },
    // White has no lighter rim, so the glow is a shade and the fill itself is the rim line.
    primary: {
      edge: controlEdge({
        light: "25, 24, 23",
        glow: 0.16,
        wide: 0.14,
        side: DARK_SIDE,
        raised: RAISED,
      }),
      pressedWash: "rgba(25, 24, 23, 0.14)",
    },
  },
  foreground: "#E8E8E8",
  titleInk: "#FFFFFF",
  quietInk: "rgba(255, 255, 255, 0.65)",
  faintInk: "rgba(255, 255, 255, 0.42)",
  rowPressed: "rgba(255, 255, 255, 0.05)",
  rowSelected: "rgba(255, 255, 255, 0.08)",
  controlSurface: "rgba(255, 255, 255, 0.08)",
  controlBorder: "rgba(255, 255, 255, 0.12)",
  activePillSurface: "rgba(255, 255, 255, 0.12)",
  peekRing: "#2498FE",
  centerButtonActiveSurface: "#FFFFFF",
  centerButtonActiveInk: "#141618",
  peekBackdrop: "rgba(0, 0, 0, 0.28)",
  sectionInk: "#737373",
  metaInk: "#8A8A8A",
  // Tailwind emerald-300/90, violet-300/90, red-300/90, zinc-400/80 (the Mac's dark PR tones).
  prOpen: "rgba(94, 233, 181, 0.9)",
  prMerged: "rgba(196, 180, 255, 0.9)",
  prClosed: "rgba(255, 162, 162, 0.9)",
  prDraft: "rgba(159, 159, 169, 0.8)",
  prPill: {
    open: { tint: "rgba(14, 127, 82, 0.6)", ink: "#75F1A1" },
    merged: { tint: "rgba(51, 38, 116, 0.6)", ink: "#A38FFA" },
    closed: { tint: "rgba(127, 29, 29, 0.6)", ink: "#FFA2A2" },
    draft: { ink: "rgba(159, 159, 169, 0.8)" },
  },
  checksWash: "rgba(0, 0, 0, 0.25)",
  prStackGlow:
    "inset -1px -1px 2px 0px rgba(18, 199, 69, 0.2), inset 1px 1px 2px 0px rgba(119, 56, 236, 0.7), inset -1px -1px 12px 0px rgba(9, 183, 61, 0.6), inset 1px 1px 12px 1px rgba(87, 35, 185, 0.8)",
  circleFill: "rgba(255, 255, 255, 0.1)",
  primaryFill: "#FFFFFF",
  primaryInk: "#191817",
  usageRingTrack: "rgba(255, 255, 255, 0.145)",
  usageRingRemaining: "#29F086",
  statusWorking: "#24FE8A",
  statusReview: { codex: "#8680FF", claude: "#D97757", neon: "#14B8A6" },
  statusDone: "#2498FE",
  statusAttention: "#FFCD59",
  statusFailed: "#FF6B60",
  statusMonitoring: "rgba(255, 255, 255, 0.45)",
  statusIdleBorder: "rgba(255, 255, 255, 0.55)",
  userBubble: "rgba(255, 255, 255, 0.09)",
  cardWash: "rgba(255, 255, 255, 0.04)",
  inlineCodeInk: "#7CC2FF",
  inlineCodeWash: "rgba(36, 152, 254, 0.16)",
};

const LIGHT_FLAT_GLASS: FlatGlassPalette = {
  stageBackground: "#F5F6F8",
  panelTint: "rgba(248, 249, 251, 0.78)",
  panelFallback: "rgba(248, 249, 251, 0.92)",
  panelBorder: "rgba(20, 22, 24, 0.10)",
  hairline: "rgba(20, 22, 24, 0.10)",
  pillSides: `0.5px 0px 0px 0px ${LIGHT_SIDE}, -0.5px 0px 0px 0px ${LIGHT_SIDE}`,
  controlFinish: {
    neutral: {
      edge: controlEdge({
        light: "255, 255, 255",
        rim: 0.9,
        tight: 0.5,
        glow: 0.35,
        wide: 0.3,
        side: LIGHT_SIDE,
      }),
      pressedWash: "rgba(20, 22, 24, 0.08)",
    },
    chip: {
      edge: controlEdge({ light: "255, 255, 255", rim: 0.9, side: LIGHT_SIDE }),
      pressedWash: "rgba(20, 22, 24, 0.08)",
    },
    tinted: {
      edge: controlEdge({
        light: "255, 255, 255",
        rim: 0.5,
        tight: 0.25,
        glow: 0.18,
        wide: 0.12,
        side: LIGHT_SIDE,
        raised: RAISED,
      }),
      pressedWash: "rgba(255, 255, 255, 0.16)",
    },
    primary: {
      edge: controlEdge({
        light: "255, 255, 255",
        rim: 0.4,
        tight: 0.18,
        glow: 0.12,
        wide: 0.1,
        side: LIGHT_SIDE,
        raised: RAISED,
      }),
      pressedWash: "rgba(255, 255, 255, 0.16)",
    },
  },
  foreground: "#141618",
  titleInk: "#141618",
  quietInk: "rgba(20, 22, 24, 0.60)",
  faintInk: "rgba(20, 22, 24, 0.40)",
  rowPressed: "rgba(20, 22, 24, 0.04)",
  rowSelected: "rgba(20, 22, 24, 0.07)",
  controlSurface: "rgba(20, 22, 24, 0.06)",
  controlBorder: "rgba(20, 22, 24, 0.10)",
  activePillSurface: "rgba(20, 22, 24, 0.09)",
  peekRing: "#2498FE",
  centerButtonActiveSurface: "#141618",
  centerButtonActiveInk: "#FFFFFF",
  peekBackdrop: "rgba(0, 0, 0, 0.16)",
  sectionInk: "rgba(20, 22, 24, 0.50)",
  metaInk: "rgba(20, 22, 24, 0.55)",
  // Emerald, violet and red 600 and zinc 500 (the Mac's light PR tones).
  prOpen: "#059669",
  prMerged: "#7f22fe",
  prClosed: "#e7000b",
  prDraft: "#71717b",
  prPill: {
    open: { tint: "rgba(5, 150, 105, 0.16)", ink: "#059669" },
    merged: { tint: "rgba(127, 34, 254, 0.12)", ink: "#7f22fe" },
    closed: { tint: "rgba(231, 0, 11, 0.10)", ink: "#e7000b" },
    draft: { ink: "#71717b" },
  },
  checksWash: "rgba(0, 0, 0, 0.08)",
  prStackGlow:
    "inset -1px -1px 2px 0px rgba(18, 199, 69, 0.2), inset 1px 1px 2px 0px rgba(119, 56, 236, 0.45), inset -1px -1px 10px 0px rgba(9, 183, 61, 0.25), inset 1px 1px 10px 0px rgba(87, 35, 185, 0.3)",
  circleFill: "rgba(20, 22, 24, 0.07)",
  primaryFill: "#141618",
  primaryInk: "#FFFFFF",
  usageRingTrack: "rgba(20, 22, 24, 0.12)",
  usageRingRemaining: "#059669",
  statusWorking: "#059669",
  statusReview: { codex: "#8680FF", claude: "#D97757", neon: "#0F766E" },
  statusDone: "#2498FE",
  statusAttention: "#D97706",
  statusFailed: "#DC2626",
  statusMonitoring: "rgba(20, 22, 24, 0.40)",
  statusIdleBorder: "rgba(20, 22, 24, 0.42)",
  userBubble: "rgba(20, 22, 24, 0.06)",
  cardWash: "rgba(20, 22, 24, 0.04)",
  inlineCodeInk: "#0A64C2",
  inlineCodeWash: "rgba(36, 152, 254, 0.12)",
};

export function flatGlassPalette(appearance: "dark" | "light"): FlatGlassPalette {
  return appearance === "dark" ? DARK_FLAT_GLASS : LIGHT_FLAT_GLASS;
}

/** Reviewing takes its reviewer's colour, or the text ink for a driver without one. */
export function flatGlassReviewColor(driver: string | null, palette: FlatGlassPalette): string {
  const tone = reviewTone(driver);
  return tone === null ? palette.foreground : palette.statusReview[tone];
}

export function flatGlassStatusColor(
  kind: Exclude<SidebarV2CardStatusKind, "review"> | null,
  palette: FlatGlassPalette,
): string {
  switch (kind) {
    case "working":
      return palette.statusWorking;
    case "done":
      return palette.statusDone;
    case "approval":
    case "input":
    case "action":
    case "request":
    case "limited":
    case "woke":
      return palette.statusAttention;
    case "failed":
      return palette.statusFailed;
    case "waiting":
    case "monitoring":
      return palette.statusMonitoring;
    case "connection":
    case null:
      return palette.statusIdleBorder;
  }
}
