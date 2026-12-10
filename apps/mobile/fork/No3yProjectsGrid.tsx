/**
 * A row of Home's Projects grid — see `.fork/customizations.yaml#no3y-projects-grid`. Each tile
 * wears its row's status at the top-right corner, set in a gap cut from the tile, and an idle
 * tile dims, as the Mac's grid does. A long press offers Rename and Archive, as the row does.
 */
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { SPRINT_TILE_ASPECT } from "@t3tools/client-runtime/fork-sprint-tile";
import { memo } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { Menu } from "../src/components/ui/Menu";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { scopedThreadKey } from "../src/lib/scopedEntities";
import { flatGlassPalette, type FlatGlassPalette } from "./flatGlassTheme";
import type { No3yHostListItem } from "./mobileStatusGrouping";
import {
  NO3Y_PROJECTS_GRID_COLUMNS,
  no3yProjectsGridIndicator,
  type No3yProjectsGridIndicator,
} from "./no3yProjectsGridItems";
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

function channels(color: string): [number, number, number, number] {
  if (color.startsWith("#")) {
    const hex = color.slice(1);
    return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)).concat(1) as [
      number,
      number,
      number,
      number,
    ];
  }
  const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b, a];
}

/** `wash` laid over the opaque `base`, as one opaque colour: the gap must hide the tile. */
function over(base: string, wash: string): string {
  const [br, bg, bb] = channels(base);
  const [wr, wg, wb, wa] = channels(wash);
  const mix = (b: number, w: number) => Math.round(b + (w - b) * wa);
  return `rgb(${mix(br, wr)}, ${mix(bg, wg)}, ${mix(bb, wb)})`;
}

function Indicator(props: {
  readonly indicator: Exclude<No3yProjectsGridIndicator, null>;
  readonly palette: FlatGlassPalette;
  readonly gapColor: string;
}) {
  const { indicator, palette } = props;
  const dot =
    indicator.kind === "mark" && indicator.mark !== "working" && indicator.mark !== "woke";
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
      <View style={{ padding: GAP, borderRadius: 999, backgroundColor: props.gapColor }}>
        {indicator.kind === "pill" ? (
          <View
            style={{
              height: PILL_HEIGHT,
              minWidth: PILL_HEIGHT,
              paddingHorizontal: 3.5,
              borderRadius: PILL_HEIGHT / 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor:
                indicator.tone === "approval" ? palette.statusAttention : palette.statusFailed,
            }}
          >
            <Text
              allowFontScaling={false}
              style={{
                fontWeight: "700",
                fontSize: 9,
                lineHeight: PILL_HEIGHT,
                fontVariant: ["tabular-nums"],
                color: indicator.tone === "approval" ? "#000000" : "#ffffff",
              }}
            >
              {indicator.text}
            </Text>
          </View>
        ) : (
          // A dot draws at 10/16 of its box, so a 19pt box draws the Mac's 12pt dot; the gap hugs
          // the dot, not the box.
          <View
            style={{
              width: dot ? 12 : 15,
              height: dot ? 12 : 15,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <No3yStatusMark kind={indicator.mark} palette={palette} size={dot ? 19 : 15} />
          </View>
        )}
      </View>
    </View>
  );
}

function accessibilityLabel(title: string, indicator: No3yProjectsGridIndicator): string {
  if (indicator === null) return title;
  if (indicator.kind === "mark") return `${title}, ${statusAccessibilityLabel(indicator.mark)}`;
  return indicator.tone === "failed" ? `${title}, failed` : `${title}, ${indicator.text} need you`;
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
  const indicator = no3yProjectsGridIndicator(host);
  return (
    <Menu
      shouldOpenOnLongPress
      actions={[
        { id: "rename", title: "Rename", image: "square.and.pencil" },
        { id: "archive", title: "Archive", image: "archivebox" },
      ]}
      onPressAction={({ nativeEvent }) => {
        if (nativeEvent.event === "rename") props.onRename(thread);
        if (nativeEvent.event === "archive") props.onArchive(thread);
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel(thread.title, indicator)}
        accessibilityState={{ selected: props.selected }}
        onPress={() => props.onOpen(thread)}
        style={({ pressed }) => ({
          height: 52,
          borderRadius: 14,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: props.selected
            ? palette.rowSelected
            : pressed
              ? palette.rowPressed
              : "transparent",
        })}
      >
        {({ pressed }) => (
          <View style={{ width: TILE_WIDTH, height: TILE_HEIGHT }}>
            <View style={{ opacity: indicator === null && !props.selected ? 0.55 : 1 }}>
              <No3ySprintTile sprint={thread} size={TILE_HEIGHT} />
            </View>
            {indicator === null ? null : (
              <Indicator
                indicator={indicator}
                palette={palette}
                gapColor={
                  props.selected
                    ? over(palette.stageBackground, palette.rowSelected)
                    : pressed
                      ? over(palette.stageBackground, palette.rowPressed)
                      : palette.stageBackground
                }
              />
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
