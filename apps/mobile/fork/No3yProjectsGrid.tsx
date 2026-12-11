/**
 * A row of Home's Projects grid — see `.fork/customizations.yaml#no3y-projects-grid`. Each tile
 * wears its row's status on its top-right corner, cut out of the tile as the Mac's grid does, and
 * every tile keeps its full colour: the web and desktop grid dims an idle tile only until hovered,
 * and a phone has no hover to lift it. A long press offers Rename and Archive, as the row does.
 */
import { MaskedView } from "@expo/ui/community/masked-view";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  SPRINT_TILE_ASPECT,
  sprintGridBadge,
  sprintGridCutoutHole,
  sprintTileRadius,
  type SprintGridPill,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { memo, useId, useState, type ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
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
import { No3yStatusMark, statusAccessibilityLabel, statusGlyphShare } from "./No3yStatusMark";

/** A phone fits four 60pt tiles with about 22pt between them; a narrower pane shrinks them. */
const MAX_TILE_HEIGHT = 60;
/** The header label's inset: the first tile lines up under it, the last ends at the rows' edge. */
const INSET = 18;
const ROW_GAP = 20;
/** The wash behind a pressed or selected tile reaches this far past it. */
const WASH = 6;
/** The least room between tiles: two washes and some air, so neighbours' washes never meet. */
const MIN_SPACE = WASH * 2 + 4;
/** Room around the tile for its outer edge shadow, inside the masked box. */
const EDGE = 2;
/** The clear gap cut from the tile around an indicator. */
const GAP = 2.5;
const DOT = 14;
const WORKING = 17;
const PILL_HEIGHT = 18;

function tileHeightFor(rowWidth: number): number {
  const columns = NO3Y_PROJECTS_GRID_COLUMNS;
  const fit = (rowWidth - INSET * 2 - MIN_SPACE * (columns - 1)) / columns / SPRINT_TILE_ASPECT;
  return Math.min(MAX_TILE_HEIGHT, Math.floor(fit));
}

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

/** The indicator's shape, which the cutout hugs, and the box it lays out in. A mark's glyph draws
    at a share of its box, so the box grows until the glyph is the shape. */
function indicatorSize(badge: Badge): {
  readonly shape: { readonly width: number; readonly height: number };
  readonly box: { readonly width: number; readonly height: number };
} {
  if (badge.kind === "pill") {
    const width = badge.text.length > 1 ? PILL_HEIGHT + 6 : PILL_HEIGHT;
    const shape = { width, height: PILL_HEIGHT };
    return { shape, box: shape };
  }
  const size = badge.mark === "working" ? WORKING : DOT;
  const box = size / statusGlyphShare(badge.mark);
  return { shape: { width: size, height: size }, box: { width: box, height: box } };
}

function Pill(props: { readonly pill: SprintGridPill; readonly palette: FlatGlassPalette }) {
  const approval = props.pill.tone === "approval";
  return (
    <View
      style={{
        flex: 1,
        alignSelf: "stretch",
        borderRadius: PILL_HEIGHT / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: approval ? props.palette.statusAttention : props.palette.statusFailed,
      }}
    >
      <Text
        allowFontScaling={false}
        style={{
          fontWeight: "700",
          fontSize: 11,
          lineHeight: PILL_HEIGHT,
          fontVariant: ["tabular-nums"],
          color: approval ? "#000000" : "#ffffff",
        }}
      >
        {props.pill.text}
      </Text>
    </View>
  );
}

/** A tile with its indicator, if any, on the rounded corner's curve. The tile is masked with a
    rounded hole, `GAP` wider than the indicator's shape, so whatever is behind shows through, as on
    the Mac; the hole and the indicator come from the same numbers. */
function BadgedTile(props: {
  readonly badge: Badge | null;
  readonly palette: FlatGlassPalette;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly children: ReactNode;
}) {
  const maskId = useId();
  const { badge, width, height } = props;
  if (badge === null) return props.children;
  const inset = props.radius * (1 - Math.SQRT1_2);
  const center = { x: width - inset, y: inset };
  const { shape, box } = indicatorSize(badge);
  const hole = sprintGridCutoutHole({ center, shape, gap: GAP, edge: EDGE });
  const maskWidth = width + EDGE * 2;
  const maskHeight = height + EDGE * 2;
  return (
    <>
      <MaskedView
        style={{ margin: -EDGE, width: maskWidth, height: maskHeight }}
        maskElement={
          <Svg width={maskWidth} height={maskHeight}>
            <Defs>
              <Mask id={maskId}>
                <Rect width={maskWidth} height={maskHeight} fill="white" />
                <Rect {...hole} fill="black" />
              </Mask>
            </Defs>
            <Rect width={maskWidth} height={maskHeight} fill="white" mask={`url(#${maskId})`} />
          </Svg>
        }
      >
        {/* The native view ignores its own padding, so the edge room is a child's. */}
        <View style={{ padding: EDGE }}>{props.children}</View>
      </MaskedView>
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
        }}
      >
        {badge.kind === "pill" ? (
          <Pill pill={badge} palette={props.palette} />
        ) : (
          <No3yStatusMark kind={badge.mark} palette={props.palette} size={box.width} />
        )}
      </View>
    </>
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
  /** The tile's height; its width follows SPRINT_TILE_ASPECT. */
  readonly size: number;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}) {
  const { host, size } = props;
  const { thread } = host;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const radius = sprintTileRadius(themeAppearance === "dark" ? "dark" : "light", size);
  const width = size * SPRINT_TILE_ASPECT;
  const status = liftedHostStatus(host);
  const badge = sprintGridBadge(status.kind, status.count);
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
        style={{ width, height: size }}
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
            <BadgedTile badge={badge} palette={palette} width={width} height={size} radius={radius}>
              <No3ySprintTile sprint={thread} size={size} />
            </BadgedTile>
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
  // The list pane is the window on a phone; on a tablet it is narrower, so the row measures it.
  const { width: windowWidth } = useWindowDimensions();
  const [rowWidth, setRowWidth] = useState<number | null>(null);
  const size = tileHeightFor(rowWidth ?? windowWidth);
  return (
    // Four fixed columns spread between the header's insets; an empty slot keeps its width so a
    // short last row stays in columns.
    <View
      onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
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
          <View key={`empty:${index}`} style={{ width: size * SPRINT_TILE_ASPECT }} />
        ) : (
          <ProjectTile
            key={host.key}
            host={host}
            selected={
              scopedThreadKey(host.thread.environmentId, host.thread.id) === props.selectedThreadKey
            }
            size={size}
            onOpen={props.onOpen}
            onRename={props.onRename}
            onArchive={props.onArchive}
          />
        );
      })}
    </View>
  );
});
