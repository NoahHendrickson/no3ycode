/** The pill button the no3y cards answer with, in Figma's Liquid Glass button style on the app's
    own fills (`.fork/customizations.yaml#no3y-mobile-redesign`). */
import { Pressable } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import {
  type FlatGlassPalette,
  NO3Y_BUTTON_SMALL,
  NO3Y_BUTTON_TEXT,
  NO3Y_CONTROL_SIZE,
  no3yControlFinish,
} from "./flatGlassTheme";

export function No3yPillButton(props: {
  readonly palette: FlatGlassPalette;
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly primary?: boolean;
  readonly disabled?: boolean;
  /** Shorter, at a shared minimum width, for a button in a card's row. */
  readonly compact?: boolean;
  readonly onPress: () => void;
}) {
  const { palette } = props;
  const height = props.compact ? NO3Y_BUTTON_SMALL : NO3Y_CONTROL_SIZE;
  const slop = (NO3Y_CONTROL_SIZE - height) / 2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      hitSlop={{ top: slop, bottom: slop, left: 8, right: 8 }}
      onPress={props.onPress}
      style={({ pressed }) => ({
        height,
        minWidth: props.compact ? 88 : undefined,
        paddingHorizontal: props.compact ? 16 : 20,
        borderRadius: height / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: props.primary ? palette.primaryFill : palette.controlSurface,
        ...no3yControlFinish(palette, props.primary ? "primary" : "neutral", pressed),
        opacity: props.disabled ? 0.4 : 1,
      })}
    >
      <Text
        style={{
          ...(props.compact ? NO3Y_BUTTON_TEXT.small : NO3Y_BUTTON_TEXT.medium),
          color: props.primary ? palette.primaryInk : palette.foreground,
        }}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}
