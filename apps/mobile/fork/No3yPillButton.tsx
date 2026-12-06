/** The filled or hairline-outlined pill the no3y cards answer with
    (`.fork/customizations.yaml#no3y-mobile-redesign`). */
import { Pressable, StyleSheet } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { type FlatGlassPalette, NO3Y_CONTROL_SIZE, NO3Y_FONT } from "./flatGlassTheme";

const COMPACT_HEIGHT = 36;

export function No3yPillButton(props: {
  readonly palette: FlatGlassPalette;
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly primary?: boolean;
  readonly disabled?: boolean;
  /** Shorter, at a shared minimum width, for a button in a card's row. */
  readonly compact?: boolean;
  readonly outline: string;
  readonly onPress: () => void;
}) {
  const { palette } = props;
  const height = props.compact ? COMPACT_HEIGHT : NO3Y_CONTROL_SIZE;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      hitSlop={(NO3Y_CONTROL_SIZE - height) / 2}
      onPress={props.onPress}
      style={({ pressed }) => ({
        height,
        minWidth: props.compact ? 88 : undefined,
        paddingHorizontal: props.compact ? 16 : 20,
        borderRadius: height / 2,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: props.primary ? 0 : StyleSheet.hairlineWidth,
        borderColor: props.outline,
        backgroundColor: props.primary ? palette.primaryFill : "transparent",
        opacity: props.disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Text
        style={{
          ...NO3Y_FONT.medium,
          fontSize: 15,
          color: props.primary ? palette.primaryInk : palette.foreground,
        }}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}
