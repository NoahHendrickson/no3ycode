/**
 * A row of Home's Projects grid — see `.fork/customizations.yaml#no3y-projects-grid`. Each tile
 * wears its row's status on its top-right corner, cut out of the tile as the Mac's grid does, and
 * an idle tile dims. A long press offers Rename and Archive, as the row does.
 */
import { MaskedView } from "@expo/ui/community/masked-view";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { SPRINT_TILE_ASPECT, sprintGridBadge } from "@t3tools/client-runtime/fork-sprint-tile";
import { memo, useId, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Defs, Mask, Rect } from "react-native-svg";

import { AppText as Text } from "../src/components/ui/AppText";
import { Menu } from "../src/components/ui/Menu";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { scopedThreadKey } from "../src/lib/scopedEntities";
import { flatGlassPalette, type FlatGlassPalette } from "./flatGlassTheme";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import { NO3Y_PROJECTS_GRID_COLUMNS, type No3yHostListItem } from "./mobileStatusGrouping";
import { NO3Y_HOST_MENU_ACTIONS } from "./No3yHostSections";
import { No3ySprintTile } from "./No3ySprintTile";
import { No3yStatusMark, statusAccessibilityLabel } from "./No3yStatusMark";

/** Four 60pt tiles fill a phone's row with about 22pt between them. */
const TILE_HEIGHT = 60;
const TILE_WIDTH = TILE_HEIGHT * SPRINT_TILE_ASPECT;
/** The header label's inset: the first tile lines up under it, the last ends at the rows' edge. */
const INSET = 18;
const ROW_GAP = 20;
/** The wash behind a pressed or selected tile reaches this far past it. */
const WASH = 6;
/** Room around the tile for its outer edge shadow, inside the masked box. */
const EDGE = 2;
/** The clear gap cut from the tile around an indicator. */
const GAP = 2.5;
const DOT = 14;
const WORKING = 17;
const PILL_HEIGHT = 18;

interface LiftedStatus {
  readonly kind: SidebarV2CardStatusKind | null;
  readonly count: number;
}

/** The status a project's tile shows: its own while it needs you, fails or works; otherwise lifted
    by its children, as the Mac's withBotWorkAttention does: the threads that need you ("failed"
    when the first of them failed), then a working child unless the project is done or woke. */
function liftedHostStatus(host: No3yHostListItem): LiftedStatus {
  const needYou = host.counts.input;
  const attention: LiftedStatus | null =
    needYou === 0
      ? null
      : {
          kind: host.tree.branches[0]?.statusKind === "failed" ? "failed" : "input",
          count: needYou,
        };
  switch (host.statusKind) {
    case "working":
    case "approval":
    case "input":
    case "request":
    case "limited":
    case "failed":
      return { kind: host.statusKind, count: Math.max(1, needYou) };
    case "done":
    case "woke":
      return attention ?? { kind: host.statusKind, count: 0 };
    case "waiting":
    case "monitoring":
    case "connection":
    case null:
      return attention ?? { kind: host.counts.working > 0 ? "working" : host.statusKind, count: 0 };
  }
}

type Badge = NonNullable<ReturnType<typeof sprintGridBadge<SidebarV2CardStatusKind>>>;

/** The indicator as drawn: the box it lays out in, and the shape it shows inside, which the cutout
    hugs. A mark's glyph draws at a share of its box (a dot 10/16, the clock 11/16). */
function indicatorGeometry(badge: Badge): {
  readonly box: { readonly width: number; readonly height: number };
  readonly shape: { readonly width: number; readonly height: number };
} {
  if (badge.kind === "pill") {
    const width = badge.text.length > 1 ? PILL_HEIGHT + 6 : PILL_HEIGHT;
    const size = { width, height: PILL_HEIGHT };
    return { box: size, shape: size };
  }
  const shape = badge.mark === "working" ? WORKING : DOT;
  const box =
    badge.mark === "working" ? WORKING : badge.mark === "woke" ? (DOT * 16) / 11 : DOT * 1.6;
  return {
    box: { width: box, height: box },
    shape: { width: shape, height: shape },
  };
}

function Indicator(props: {
  readonly badge: Badge;
  readonly palette: FlatGlassPalette;
  readonly center: { readonly x: number; readonly y: number };
}) {
  const { badge, palette, center } = props;
  const { box } = indicatorGeometry(badge);
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: center.x - box.width / 2,
        top: center.y - box.height / 2,
        width: box.width,
        height: box.height,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: badge.kind === "pill" ? PILL_HEIGHT / 2 : 0,
        backgroundColor:
          badge.kind === "pill"
            ? badge.tone === "approval"
              ? palette.statusAttention
              : palette.statusFailed
            : undefined,
      }}
    >
      {badge.kind === "pill" ? (
        <Text
          allowFontScaling={false}
          style={{
            fontWeight: "700",
            fontSize: 11,
            lineHeight: PILL_HEIGHT,
            fontVariant: ["tabular-nums"],
            color: badge.tone === "approval" ? "#000000" : "#ffffff",
          }}
        >
          {badge.text}
        </Text>
      ) : (
        <No3yStatusMark kind={badge.mark} palette={palette} size={box.width} />
      )}
    </View>
  );
}

/** The tile with a rounded hole, `GAP` wider than the indicator's shape, cut under it: whatever is
    behind the tile shows through, as on the Mac. */
function CutoutTile(props: {
  readonly hole: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly children: ReactNode;
}) {
  const maskId = useId();
  const width = TILE_WIDTH + EDGE * 2;
  const height = TILE_HEIGHT + EDGE * 2;
  const { hole } = props;
  return (
    <MaskedView
      style={{ margin: -EDGE, width, height }}
      maskElement={
        <Svg width={width} height={height}>
          <Defs>
            <Mask id={maskId}>
              <Rect width={width} height={height} fill="white" />
              <Rect
                x={EDGE + hole.x}
                y={EDGE + hole.y}
                width={hole.width}
                height={hole.height}
                rx={hole.height / 2}
                fill="black"
              />
            </Mask>
          </Defs>
          <Rect width={width} height={height} fill="white" mask={`url(#${maskId})`} />
        </Svg>
      }
    >
      {/* The native view ignores its own padding, so the edge room is a child's. */}
      <View style={{ padding: EDGE }}>{props.children}</View>
    </MaskedView>
  );
}

function accessibilityLabel(host: No3yHostListItem, status: LiftedStatus): string {
  const { title } = host.thread;
  if (status.kind === null) return title;
  // Children that need you read as a count; the project's own status reads as its mark does.
  if (status.kind === "input" && host.statusKind !== "input") {
    return `${title}, ${status.count === 1 ? "1 thread needs you" : `${status.count} threads need you`}`;
  }
  return `${title}, ${statusAccessibilityLabel(status.kind)}`;
}

function ProjectTile(props: {
  readonly host: No3yHostListItem;
  readonly selected: boolean;
  readonly palette: FlatGlassPalette;
  /** The tile's corner radius, which the wash and the indicator follow. */
  readonly radius: number;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}) {
  const { host, palette, radius } = props;
  const { thread } = host;
  const status = liftedHostStatus(host);
  const badge = sprintGridBadge(status.kind, status.count);
  // The indicator centres on the rounded corner's curve, so it reads as part of the tile.
  const inset = radius * (1 - Math.SQRT1_2);
  const center = { x: TILE_WIDTH - inset, y: inset };
  const tile = (
    <View style={{ opacity: badge === null && !props.selected ? 0.55 : 1 }}>
      <No3ySprintTile sprint={thread} size={TILE_HEIGHT} />
    </View>
  );
  let drawn = tile;
  if (badge !== null) {
    const { shape } = indicatorGeometry(badge);
    const hole = { width: shape.width + GAP * 2, height: shape.height + GAP * 2 };
    drawn = (
      <CutoutTile hole={{ ...hole, x: center.x - hole.width / 2, y: center.y - hole.height / 2 }}>
        {tile}
      </CutoutTile>
    );
  }
  return (
    <Menu
      shouldOpenOnLongPress
      actions={NO3Y_HOST_MENU_ACTIONS}
      onPressAction={({ nativeEvent }) => {
        if (nativeEvent.event === "rename") props.onRename(thread);
        if (nativeEvent.event === "archive") props.onArchive(thread);
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={badge === null ? thread.title : accessibilityLabel(host, status)}
        accessibilityState={{ selected: props.selected }}
        hitSlop={WASH}
        onPress={() => props.onOpen(thread)}
        style={{ width: TILE_WIDTH, height: TILE_HEIGHT }}
      >
        {({ pressed }) => (
          <>
            <View
              style={{
                position: "absolute",
                inset: -WASH,
                borderRadius: radius + WASH,
                backgroundColor: props.selected
                  ? palette.rowSelected
                  : pressed
                    ? palette.rowPressed
                    : "transparent",
              }}
            />
            {drawn}
            {badge === null ? null : <Indicator badge={badge} palette={palette} center={center} />}
          </>
        )}
      </Pressable>
    </Menu>
  );
}

/** Up to four project tiles; a short last row keeps the columns. */
export const No3yProjectsGridRow = memo(function No3yProjectsGridRow(props: {
  readonly hosts: ReadonlyArray<No3yHostListItem>;
  readonly selectedThreadKey: string | null;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  // No3ySprintTile's corner, from sprintTileLook.
  const radius = (themeAppearance === "dark" ? 10 : 7.2) * (TILE_HEIGHT / 32);
  return (
    // Four fixed columns spread between the header's insets; an empty slot keeps its width so a
    // short last row stays in columns.
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        paddingHorizontal: INSET,
        paddingVertical: ROW_GAP / 2,
      }}
    >
      {Array.from({ length: NO3Y_PROJECTS_GRID_COLUMNS }, (_, index) => {
        const host = props.hosts[index];
        return host === undefined ? (
          <View key={`empty:${index}`} style={{ width: TILE_WIDTH }} />
        ) : (
          <ProjectTile
            key={host.key}
            host={host}
            selected={
              scopedThreadKey(host.thread.environmentId, host.thread.id) === props.selectedThreadKey
            }
            palette={palette}
            radius={radius}
            onOpen={props.onOpen}
            onRename={props.onRename}
            onArchive={props.onArchive}
          />
        );
      })}
    </View>
  );
});
