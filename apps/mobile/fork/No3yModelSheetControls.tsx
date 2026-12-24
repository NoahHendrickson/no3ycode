/** iPhone model sheet controls — see .fork/customizations.yaml#no3y-mobile-redesign. */
import ArrowLeft01Icon from "@hugeicons/core-free-icons/ArrowLeft01Icon";
import ZapIcon from "@hugeicons/core-free-icons/ZapIcon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import SlidersHorizontalIcon from "@hugeicons/core-free-icons/SlidersHorizontalIcon";
import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import type { MenuAction } from "@react-native-menu/menu";
import type { ProviderOptionDescriptor } from "@t3tools/contracts/model";
import { useGT } from "gt-react-native";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { Menu } from "../src/components/ui/Menu";
import { SegmentedControl } from "../src/components/ui/SegmentedControl";
import type { ProviderGroup } from "../src/lib/modelOptions";
import { NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import { No3yProviderMark } from "./No3yProviderMark";

const HEADER_SIZE = 48;
const iconSlot = {
  width: HEADER_SIZE,
  height: HEADER_SIZE,
  alignItems: "center",
  justifyContent: "center",
} as const;

export type ModelSheetPage = "models" | "access";

export function No3yModelSheetHeader(props: {
  readonly page: ModelSheetPage;
  readonly palette: FlatGlassPalette;
  readonly groups: ReadonlyArray<ProviderGroup>;
  readonly group: ProviderGroup | undefined;
  readonly favoritesKey: string;
  readonly optionActions: MenuAction[];
  readonly onSelectProvider: (key: string) => void;
  readonly onOption: (id: string) => void;
  readonly onBack: () => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { palette, group, optionActions } = props;
  const choice = group?.providerKey ?? props.favoritesKey;
  const choiceLabel = group?.providerLabel ?? "Favorites";
  const choiceModel = group?.models[0];
  const choices = [
    { id: props.favoritesKey, label: "Favorites" },
    ...props.groups.map((item) => ({ id: item.providerKey, label: item.providerLabel })),
  ];
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 8,
        paddingTop: 12,
        paddingBottom: 6,
      }}
    >
      {props.page === "access" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Back`}
          accessibilityValue={{ text: "Access" }}
          onPress={props.onBack}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            height: HEADER_SIZE,
            paddingHorizontal: 10,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <HugeIcon icon={ArrowLeft01Icon} size={20} color={palette.foreground} />
          <Text style={{ ...NO3Y_FONT.medium, fontSize: 18, color: palette.foreground }}>
            Access
          </Text>
        </Pressable>
      ) : (
        <Menu
          accessible
          accessibilityRole="button"
          title="Show models from"
          accessibilityLabel={`Showing ${choiceLabel}. Choose favorites or a provider`}
          style={{ flexShrink: 1 }}
          actions={choices.map((candidate) => ({
            id: candidate.id,
            title: candidate.label,
            state: candidate.id === choice ? "on" : "off",
          }))}
          onPressAction={({ nativeEvent }) => props.onSelectProvider(nativeEvent.event)}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              height: HEADER_SIZE,
              paddingHorizontal: 14,
            }}
          >
            {choiceModel ? (
              <No3yProviderMark
                provider={choiceModel.providerDriver}
                iconUrl={choiceModel.providerIconUrl}
                size={20}
              />
            ) : (
              <HugeIcon icon={StarIcon} size={19} color={palette.foreground} />
            )}
            <Text
              numberOfLines={1}
              style={{
                ...NO3Y_FONT.medium,
                fontSize: 18,
                flexShrink: 1,
                color: palette.foreground,
              }}
            >
              {choiceLabel}
            </Text>
            <HugeIcon icon={ArrowDown01Icon} size={15} color={palette.quietInk} />
          </View>
        </Menu>
      )}
      <View style={{ flex: 1 }} />
      {props.page === "models" && optionActions.length > 0 ? (
        <Menu
          accessible
          accessibilityRole="button"
          title="Options"
          accessibilityLabel="Model options"
          actions={optionActions}
          onPressAction={({ nativeEvent }) => props.onOption(nativeEvent.event)}
        >
          <View style={iconSlot}>
            <HugeIcon icon={SlidersHorizontalIcon} size={21} color={palette.foreground} />
          </View>
        </Menu>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gt`Close`}
        onPress={props.onClose}
        style={({ pressed }) => ({
          ...iconSlot,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <HugeIcon icon={Cancel01Icon} size={21} color={palette.foreground} />
      </Pressable>
    </View>
  );
}

export function No3yServiceTierSwitch(props: {
  readonly tier: Extract<ProviderOptionDescriptor, { type: "select" }>;
  readonly selected: string | null;
  readonly onSelect: (value: string) => void;
  readonly palette: FlatGlassPalette;
}) {
  const { tier, palette } = props;
  // Tier IDs are nonempty. An unmatched value gives the native control no selected segment.
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 10,
        minHeight: 48,
        paddingHorizontal: 22,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexGrow: 1 }}>
        <HugeIcon icon={ZapIcon} size={19} color={palette.foreground} />
        <Text
          style={{
            ...NO3Y_FONT.regular,
            fontSize: 16,
            color: palette.foreground,
          }}
        >
          Service tier
        </Text>
      </View>
      <View style={{ width: tier.options.length > 2 ? "100%" : 156, maxWidth: "100%" }}>
        <SegmentedControl
          options={tier.options.map((option) => ({
            value: option.id,
            label: option.label,
          }))}
          selected={props.selected ?? ""}
          onSelect={props.onSelect}
        />
      </View>
    </View>
  );
}
