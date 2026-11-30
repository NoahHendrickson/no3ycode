/**
 * The Threads screen's Sprints and Coordinators rows and headers — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`. Each row is the thread
 * card's shape with its children's counts for a meta line. No swipe: Archive is long-press only.
 */
import Package04Icon from "@hugeicons/core-free-icons/Package04Icon";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentThreadSearchMatch } from "@t3tools/client-runtime/state/thread-search";
import { memo } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { Menu } from "../src/components/ui/Menu";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { ThreadSearchMatchExcerpt } from "../src/features/threads/thread-search-match";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import type { HugeIconData } from "./HugeIcon";
import type { No3yHostListItem } from "./mobileStatusGrouping";
import { No3yCoordinatorIcon } from "./no3yCoordinatorIcon";
import {
  NO3Y_HOST_COUNT_BUCKETS,
  type No3yHostChildCounts,
  type No3yHostSectionKey,
} from "./no3yHostThreads";
import { No3ySectionLabel } from "./No3yStatusSectionHeader";
import { No3yStatusMark } from "./No3yStatusMark";

const COUNT_LABELS: Record<(typeof NO3Y_HOST_COUNT_BUCKETS)[number], string> = {
  input: "need you",
  working: "working",
  done: "completed",
};

const SECTIONS: Record<
  No3yHostSectionKey,
  { readonly label: string; readonly icon: HugeIconData; readonly unit: string }
> = {
  sprints: { label: "Sprints", icon: Package04Icon, unit: "sprint" },
  coordinators: { label: "Coordinators", icon: No3yCoordinatorIcon, unit: "coordinator" },
};

function countsLabel(counts: No3yHostChildCounts): string {
  return NO3Y_HOST_COUNT_BUCKETS.filter((bucket) => counts[bucket] > 0)
    .map((bucket) => `${counts[bucket]} ${COUNT_LABELS[bucket]}`)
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
      {NO3Y_HOST_COUNT_BUCKETS.map((bucket) =>
        props.counts[bucket] > 0 ? (
          <View key={bucket} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <No3yStatusMark kind={bucket} palette={props.palette} size={16} />
            <Text
              style={{
                ...NO3Y_FONT.regular,
                fontSize: 14,
                lineHeight: 16,
                fontVariant: ["tabular-nums"],
                color: props.palette.metaInk,
              }}
            >
              {props.counts[bucket]}
            </Text>
          </View>
        ) : null,
      )}
    </View>
  );
}

export const No3yHostSectionHeader = memo(function No3yHostSectionHeader(props: {
  readonly section: No3yHostSectionKey;
  readonly count: number;
  readonly isFirst: boolean;
  readonly collapsed: boolean;
  readonly onToggle: (section: No3yHostSectionKey) => void;
}) {
  const { label, icon, unit } = SECTIONS[props.section];
  return (
    <No3ySectionLabel
      label={label}
      icon={icon}
      accessibilityLabel={`${label}, ${props.count} ${props.count === 1 ? unit : `${unit}s`}`}
      isFirst={props.isFirst}
      collapsed={props.collapsed}
      onToggle={() => props.onToggle(props.section)}
    />
  );
});

export const No3yHostRow = memo(function No3yHostRow(props: {
  readonly item: No3yHostListItem;
  readonly selected: boolean;
  readonly searchMatch?: EnvironmentThreadSearchMatch | undefined;
  readonly searchQuery?: string | undefined;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onRename: (thread: EnvironmentThreadShell) => void;
  readonly onArchive: (thread: EnvironmentThreadShell) => void;
}) {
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
            {props.searchMatch ? (
              <ThreadSearchMatchExcerpt
                sidebar={false}
                match={props.searchMatch}
                query={props.searchQuery ?? ""}
                selected={props.selected}
              />
            ) : null}
            {counted === "" ? null : <HostCounts counts={counts} palette={palette} />}
          </View>
          <No3yStatusMark kind={props.item.statusKind} palette={palette} idleMode="dot" />
        </Pressable>
      </Menu>
    </View>
  );
});
