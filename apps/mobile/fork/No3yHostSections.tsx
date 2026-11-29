/**
 * The Threads screen's Sprints and Coordinators sections, under the Petals — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`. Each row is the thread
 * card's shape with its children's counts for a meta line. No swipe: Archive is long-press only.
 */
import Package04Icon from "@hugeicons/core-free-icons/Package04Icon";
import WorkflowSquare10Icon from "@hugeicons/core-free-icons/WorkflowSquare10Icon";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { memo, useState } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { Menu } from "../src/components/ui/Menu";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import type { SidebarV2CardStatusKind } from "./forkStatusGrouping";
import type { HugeIconData } from "./HugeIcon";
import type { No3yHostChildCounts, No3yHostRowItem } from "./no3yHostThreads";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";
import { No3yStatusMark } from "./No3yStatusMark";

interface HostActions {
  readonly selectedThreadKey: string | null;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}

const COUNT_MARKS: ReadonlyArray<{
  readonly field: keyof No3yHostChildCounts;
  readonly kind: SidebarV2CardStatusKind;
  readonly label: string;
}> = [
  { field: "needsYou", kind: "input", label: "need you" },
  { field: "working", kind: "working", label: "working" },
  { field: "completed", kind: "done", label: "completed" },
];

function countsLabel(counts: No3yHostChildCounts): string {
  return COUNT_MARKS.filter(({ field }) => counts[field] > 0)
    .map(({ field, label }) => `${counts[field]} ${label}`)
    .join(", ");
}

function HostCounts(props: {
  readonly counts: No3yHostChildCounts;
  readonly palette: FlatGlassPalette;
}) {
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 16 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {COUNT_MARKS.map(({ field, kind }) =>
        props.counts[field] > 0 ? (
          <View key={field} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <No3yStatusMark kind={kind} palette={props.palette} size={16} />
            <Text
              style={{
                ...NO3Y_FONT.regular,
                fontSize: 14,
                lineHeight: 16,
                fontVariant: ["tabular-nums"],
                color: props.palette.metaInk,
              }}
            >
              {props.counts[field]}
            </Text>
          </View>
        ) : null,
      )}
    </View>
  );
}

const HostRow = memo(function HostRow(
  props: HostActions & { readonly item: No3yHostRowItem; readonly selected: boolean },
) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const { thread, counts } = props.item;
  const counted = countsLabel(counts);
  return (
    <View style={{ paddingHorizontal: 10 }}>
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
          accessibilityLabel={counted === "" ? thread.title : `${thread.title}, ${counted}`}
          accessibilityState={{ selected: props.selected }}
          onPress={() => props.onOpen(thread)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderRadius: 14,
            paddingLeft: 8,
            paddingRight: 10,
            paddingVertical: 12,
            backgroundColor: props.selected
              ? palette.rowSelected
              : pressed
                ? palette.rowPressed
                : "transparent",
          })}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
            <Text
              numberOfLines={1}
              style={{
                ...NO3Y_FONT.regular,
                fontSize: 16,
                lineHeight: 18,
                color: palette.titleInk,
              }}
            >
              {thread.title}
            </Text>
            {counted === "" ? null : <HostCounts counts={counts} palette={palette} />}
          </View>
          <No3yStatusMark kind={props.item.statusKind} palette={palette} idleMode="dot" />
        </Pressable>
      </Menu>
    </View>
  );
});

function HostSection(
  props: HostActions & {
    readonly label: string;
    readonly icon: HugeIconData;
    readonly unit: readonly [string, string];
    readonly isFirst: boolean;
    readonly rows: ReadonlyArray<No3yHostRowItem>;
  },
) {
  const [collapsed, setCollapsed] = useState(false);
  if (props.rows.length === 0) return null;
  const count = props.rows.length;
  return (
    <View>
      <No3ySectionLabel
        label={props.label}
        icon={props.icon}
        accessibilityLabel={`${props.label}, ${count} ${count === 1 ? props.unit[0] : props.unit[1]}`}
        isFirst={props.isFirst}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
      />
      {collapsed
        ? null
        : props.rows.map((item) => (
            <HostRow
              key={item.key}
              item={item}
              selected={item.key === props.selectedThreadKey}
              selectedThreadKey={props.selectedThreadKey}
              onOpen={props.onOpen}
              onRename={props.onRename}
              onArchive={props.onArchive}
            />
          ))}
    </View>
  );
}

export function No3yHostSections(
  props: HostActions & {
    readonly sprints: ReadonlyArray<No3yHostRowItem>;
    readonly coordinators: ReadonlyArray<No3yHostRowItem>;
    /** Nothing sits above the sections (no Petals). */
    readonly isFirst: boolean;
  },
) {
  return (
    <>
      <HostSection
        {...props}
        label="Sprints"
        icon={Package04Icon}
        unit={["sprint", "sprints"]}
        isFirst={props.isFirst}
        rows={props.sprints}
      />
      <HostSection
        {...props}
        label="Coordinators"
        icon={WorkflowSquare10Icon}
        unit={["coordinator", "coordinators"]}
        isFirst={props.isFirst && props.sprints.length === 0}
        rows={props.coordinators}
      />
    </>
  );
}
