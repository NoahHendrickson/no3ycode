/**
 * Status section header for the iOS Threads list — see
 * `.fork/customizations.yaml#no3y-mobile-redesign`. A muted Geist label with a chevron that
 * points down while the section is open; the count stays in the accessibility label.
 */
import ChevronDownIcon from "@hugeicons/core-free-icons/ChevronDownIcon";
import { memo, type ReactNode } from "react";
import { Pressable, View, type PressableProps } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { flatGlassPalette, NO3Y_FONT } from "./flatGlassTheme";
import {
  SIDEBAR_V2_STATUS_SECTION_LABELS,
  type SidebarV2StatusHeaderKey,
} from "./forkStatusGrouping";
import { HugeIcon, type HugeIconData } from "./HugeIcon";
import { useNo3yToggleProgress } from "./no3yMotion";

/** A home section's folding label: an optional 14pt glyph (Projects) or tile (a folder), its name
    and the chevron. */
export function No3ySectionLabel(props: {
  readonly label: string;
  readonly icon?: HugeIconData | undefined;
  readonly tile?: ReactNode;
  /** What the section counts, spoken with its name: "3 threads". */
  readonly count: number;
  readonly unit: string;
  readonly isFirst: boolean;
  readonly collapsed: boolean;
  readonly disabled?: boolean | undefined;
  readonly inProjectSheet?: boolean;
  readonly onPress: PressableProps["onPress"];
  /** A wrapping long-press `Menu` sets this beside its guarded `onPress`, so opening the menu
      never folds the section. */
  readonly onTouchStart?: PressableProps["onTouchStart"];
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const open = useNo3yToggleProgress(!props.collapsed);
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(open.get() - 1) * 90}deg` }],
  }));

  return (
    <View
      style={{
        paddingTop: props.inProjectSheet ? 0 : props.isFirst ? 10 : 20,
        paddingHorizontal: 18,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${props.label}, ${props.count} ${props.count === 1 ? props.unit : `${props.unit}s`}`}
        accessibilityState={{ expanded: !props.collapsed, disabled: props.disabled }}
        disabled={props.disabled}
        hitSlop={props.inProjectSheet ? { right: 24 } : { top: 8, bottom: 8, right: 24 }}
        onTouchStart={props.onTouchStart}
        onPress={props.onPress}
        style={({ pressed }) => ({
          alignSelf: "flex-start",
          maxWidth: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
          height: props.inProjectSheet ? 46 : 24,
          opacity: pressed ? 0.65 : 1,
        })}
      >
        {props.icon ? <HugeIcon icon={props.icon} size={14} color={palette.sectionInk} /> : null}
        {props.tile ? <View style={{ marginRight: 4 }}>{props.tile}</View> : null}
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            ...NO3Y_FONT.medium,
            fontSize: 14,
            lineHeight: 16,
            color: palette.sectionInk,
          }}
        >
          {props.label}
        </Text>
        <Animated.View
          style={[
            { width: 20, height: 24, alignItems: "center", justifyContent: "center" },
            chevronStyle,
          ]}
        >
          <HugeIcon icon={ChevronDownIcon} size={14} color={palette.sectionInk} filled />
        </Animated.View>
      </Pressable>
    </View>
  );
}

export const No3yStatusSectionHeader = memo(function No3yStatusSectionHeader(props: {
  readonly section: SidebarV2StatusHeaderKey;
  readonly count: number;
  readonly isFirst: boolean;
  readonly collapsed: boolean;
  readonly disabled?: boolean;
  readonly onToggle: (section: SidebarV2StatusHeaderKey) => void;
}) {
  return (
    <No3ySectionLabel
      label={SIDEBAR_V2_STATUS_SECTION_LABELS[props.section]}
      count={props.count}
      unit="thread"
      isFirst={props.isFirst}
      collapsed={props.collapsed}
      disabled={props.disabled}
      onPress={() => props.onToggle(props.section)}
    />
  );
});
