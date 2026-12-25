/**
 * Flat Glass status marks matching the Mac sidebar's `SidebarV2StatusIndicator.tsx` — see
 * `.fork/customizations.yaml#no3y-mobile-redesign`. One mark per status in a fixed square box so
 * titles stay aligned; drawn for 16pt and scaled whole. Working is the bead ring (No3yBeadRing.tsx).
 */
import { pendingReviewDriver } from "@t3tools/client-runtime/fork-review-status";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { SymbolView } from "../src/components/ui/AppSymbol";
import {
  flatGlassReviewColor,
  flatGlassStatusColor,
  NO3Y_STATUS_MARK_SIZE,
  type FlatGlassPalette,
} from "./flatGlassTheme";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { No3yBeadRing } from "./No3yBeadRing";

/** The Mac sidebar's blocked-on-you mark (a ring around an inset filled half), shared by
    every amber state. */
function ProgressMark(props: { readonly color: string; readonly size: number }) {
  return (
    <Svg width={props.size} height={props.size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={9.5} stroke={props.color} strokeWidth={2.6} fill="none" />
      <Path d="M12 6.75 A5.25 5.25 0 0 1 12 17.25 Z" fill={props.color} />
    </Svg>
  );
}

/** The Mac sidebar's Reviewing lens, still: a ring around a pupil. */
function ReviewLens(props: { readonly color: string; readonly size: number }) {
  return (
    <Svg width={props.size} height={props.size} viewBox="0 0 12 12">
      <Circle cx={6} cy={6} r={5.25} stroke={props.color} strokeWidth={1.5} fill="none" />
      <Circle cx={6} cy={6} r={2.5} fill={props.color} />
    </Svg>
  );
}

export function statusAccessibilityLabel(
  kind: SidebarV2CardStatusKind | null,
  idleMode?: "dot" | "draft",
): string {
  switch (kind) {
    case "working":
      return "Working";
    case "waiting":
      return "Waiting";
    case "review":
      return "Reviewing";
    case "approval":
      return "Needs approval";
    case "input":
      return "Needs input";
    case "action":
      return "Needs you";
    case "request":
      return "Message request";
    case "limited":
      return "Usage limit reached";
    case "failed":
      return "Failed";
    case "woke":
      return "Woke from snooze";
    case "done":
      return "Completed";
    case "monitoring":
      return "Monitoring";
    case "connection":
      return "Reconnecting";
    case null:
      return idleMode === "draft" ? "Draft" : "Idle";
  }
}

/** The share of its box a mark's glyph draws at: the bead ring fills it, the rest are drawn for a
    16pt box. */
export function statusGlyphShare(
  kind: SidebarV2CardStatusKind | null,
  idleMode?: "dot" | "draft",
): number {
  switch (kind) {
    case "working":
      return 1;
    case "review":
      return 12 / 16;
    case "approval":
    case "input":
    case "action":
    case "request":
    case "limited":
      return 13 / 16;
    case "woke":
      return 11 / 16;
    case "done":
    case "failed":
    case "monitoring":
    case "waiting":
      return 10 / 16;
    case "connection":
    case null:
      return idleMode === "draft" ? 11 / 16 : 10 / 16;
  }
}

function statusGlyph(
  kind: SidebarV2CardStatusKind | null,
  idleMode: "dot" | "draft" | undefined,
  color: string,
  size: number,
  palette: FlatGlassPalette,
) {
  // Each mark is drawn for a 16pt box; scaling every measure keeps strokes in proportion.
  const scale = size / 16;
  const glyph = size * statusGlyphShare(kind, idleMode);
  switch (kind) {
    case "working":
      return <No3yBeadRing color={color} size={glyph} />;
    case "approval":
    case "input":
    case "action":
    case "request":
    case "limited":
      return <ProgressMark color={color} size={glyph} />;
    case "review":
      return <ReviewLens color={color} size={glyph} />;
    case "woke":
      return (
        <SymbolView
          name="clock"
          size={glyph}
          tintColor={color}
          type="monochrome"
          weight="semibold"
        />
      );
    case "done":
    case "failed":
    case "monitoring":
    case "waiting":
      return (
        <View
          style={{
            width: glyph,
            height: glyph,
            borderRadius: glyph / 2,
            backgroundColor: color,
          }}
        />
      );
    case "connection":
    case null:
      return idleMode === "draft" ? (
        <SymbolView
          name="pencil"
          size={glyph}
          tintColor={palette.quietInk}
          type="monochrome"
          weight="medium"
        />
      ) : (
        <View
          style={{
            width: glyph,
            height: glyph,
            borderRadius: glyph / 2,
            borderWidth: 1.25 * scale,
            borderColor: palette.statusIdleBorder,
          }}
        />
      );
  }
}

/** Reviewing takes its reviewer's colour, so a kind that can be it comes with its thread, null
    while that loads. */
type No3yStatusMarkSubject =
  | { readonly kind: Exclude<SidebarV2CardStatusKind, "review"> | null; readonly thread?: null }
  | {
      readonly kind: SidebarV2CardStatusKind | null;
      readonly thread: Pick<EnvironmentThreadShell, "pendingBackgroundTasks"> | null;
    };

export function No3yStatusMark(
  props: No3yStatusMarkSubject & {
    readonly palette: FlatGlassPalette;
    readonly idleMode?: "dot" | "draft";
    /** The box; defaults to card size. */
    readonly size?: number;
  },
) {
  const color =
    props.kind === "review"
      ? flatGlassReviewColor(props.thread && pendingReviewDriver(props.thread), props.palette)
      : flatGlassStatusColor(props.kind, props.palette);
  const label = statusAccessibilityLabel(props.kind, props.idleMode);
  const size = props.size ?? NO3Y_STATUS_MARK_SIZE;
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {statusGlyph(props.kind, props.idleMode, color, size, props.palette)}
    </View>
  );
}
