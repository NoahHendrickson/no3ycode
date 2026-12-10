/**
 * A row of Home's Projects grid — see `.fork/customizations.yaml#no3y-projects-grid`. Each tile
 * wears its row's status at the top-right corner, set in a gap cut from the tile, and an idle
 * tile dims, as the Mac's grid does. A long press offers Rename and Archive, as the row does.
 */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { SPRINT_TILE_ASPECT, sprintGridBadge } from "@t3tools/client-runtime/fork-sprint-tile";
import { memo } from "react";
import { Pressable, View } from "react-native";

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

const TILE_HEIGHT = 32;
const TILE_WIDTH = TILE_HEIGHT * SPRINT_TILE_ASPECT;
/** Every indicator centres here, from the tile's top-left. */
const INDICATOR_X = TILE_WIDTH - 0.5;
const INDICATOR_Y = 2.5;
/** The clear gap around an indicator, painted in the cell's own colour. */
const GAP = 2;
const PILL_HEIGHT = 13;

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

function Indicator(props: {
  readonly badge: Badge;
  readonly palette: FlatGlassPalette;
  readonly wash: string;
}) {
  const { badge, palette } = props;
  const dot = badge.kind === "mark" && badge.mark !== "working" && badge.mark !== "woke";
  return (
    // A zero-size anchor at the corner point centres the indicator on it.
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: INDICATOR_X,
        top: INDICATOR_Y,
        width: 0,
        height: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* The page under the cell's wash: together they paint the gap in the cell's own colour. */}
      <View style={{ borderRadius: 999, backgroundColor: palette.stageBackground }}>
        <View style={{ padding: GAP, borderRadius: 999, backgroundColor: props.wash }}>
          {badge.kind === "pill" ? (
            <View
              style={{
                height: PILL_HEIGHT,
                minWidth: PILL_HEIGHT,
                paddingHorizontal: 3.5,
                borderRadius: PILL_HEIGHT / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor:
                  badge.tone === "approval" ? palette.statusAttention : palette.statusFailed,
              }}
            >
              <Text
                allowFontScaling={false}
                style={{
                  fontWeight: "700",
                  fontSize: 9,
                  lineHeight: PILL_HEIGHT,
                  fontVariant: ["tabular-nums"],
                  color: badge.tone === "approval" ? "#000000" : "#ffffff",
                }}
              >
                {badge.text}
              </Text>
            </View>
          ) : (
            // A dot draws at 10/16 of its box, so a 19pt box draws the Mac's 12pt dot; the gap
            // hugs the dot, not the box.
            <View
              style={{
                width: dot ? 12 : 15,
                height: dot ? 12 : 15,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <No3yStatusMark kind={badge.mark} palette={palette} size={dot ? 19 : 15} />
            </View>
          )}
        </View>
      </View>
    </View>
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
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}) {
  const { host, palette } = props;
  const { thread } = host;
  const status = liftedHostStatus(host);
  const badge = sprintGridBadge(status.kind, status.count);
  const wash = (pressed: boolean) =>
    props.selected ? palette.rowSelected : pressed ? palette.rowPressed : "transparent";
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
        onPress={() => props.onOpen(thread)}
        style={({ pressed }) => ({
          height: 52,
          borderRadius: 14,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: wash(pressed),
        })}
      >
        {({ pressed }) => (
          <View style={{ width: TILE_WIDTH, height: TILE_HEIGHT }}>
            <View style={{ opacity: badge === null && !props.selected ? 0.55 : 1 }}>
              <No3ySprintTile sprint={thread} size={TILE_HEIGHT} />
            </View>
            {badge === null ? null : (
              <Indicator badge={badge} palette={palette} wash={wash(pressed)} />
            )}
          </View>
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
  return (
    <View style={{ flexDirection: "row", gap: 2, paddingHorizontal: 10, paddingBottom: 2 }}>
      {Array.from({ length: NO3Y_PROJECTS_GRID_COLUMNS }, (_, index) => {
        const host = props.hosts[index];
        return (
          <View key={host?.key ?? `empty:${index}`} style={{ flex: 1, minWidth: 0 }}>
            {host === undefined ? null : (
              <ProjectTile
                host={host}
                selected={
                  scopedThreadKey(host.thread.environmentId, host.thread.id) ===
                  props.selectedThreadKey
                }
                palette={palette}
                onOpen={props.onOpen}
                onRename={props.onRename}
                onArchive={props.onArchive}
              />
            )}
          </View>
        );
      })}
    </View>
  );
});
