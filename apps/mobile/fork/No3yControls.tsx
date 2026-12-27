/**
 * Small controls the no3y iOS screens share: the round glass icon button, the glass pill that
 * joins neighbouring ones, and the usage ring — see `.fork/customizations.yaml#no3y-mobile-redesign`.
 */
import { createContext, useContext, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { AppText as Text } from "../src/components/ui/AppText";
import { NO3Y_CONTROL_SIZE, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { No3yGlassLayer } from "./No3yGlass";
import { HugeIcon, type HugeIconData } from "./HugeIcon";

/** Whether a No3yButtonGroup already draws the glass behind a button. */
const ButtonGroupContext = createContext(false);

/** One glass pill behind neighbouring icon buttons; a lone button keeps its circle. */
export function No3yButtonGroup(props: { readonly children: ReactNode }) {
  return (
    <ButtonGroupContext value>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <No3yGlassLayer control radius={NO3Y_CONTROL_SIZE / 2} />
        {props.children}
      </View>
    </ButtonGroupContext>
  );
}

const SELECTED_WASH_INSET = 4;

/** Marks a button as on, inside the glass it shares with its neighbours. */
export function No3ySelectedWash(props: { readonly palette: FlatGlassPalette }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        inset: SELECTED_WASH_INSET,
        borderRadius: NO3Y_CONTROL_SIZE / 2 - SELECTED_WASH_INSET,
        backgroundColor: props.palette.circleFill,
      }}
    />
  );
}

/** A round glass button, the size and material of the native bar buttons. */
export function No3yCircleButton(props: {
  readonly palette: FlatGlassPalette;
  readonly accessibilityLabel: string;
  readonly icon?: HugeIconData;
  readonly children?: ReactNode;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  readonly onPress?: () => void;
}) {
  const { palette } = props;
  const grouped = useContext(ButtonGroupContext);
  return (
    <View
      style={{
        width: NO3Y_CONTROL_SIZE,
        height: NO3Y_CONTROL_SIZE,
        opacity: props.disabled ? 0.4 : 1,
      }}
    >
      {grouped ? null : <No3yGlassLayer control radius={NO3Y_CONTROL_SIZE / 2} />}
      {props.selected ? <No3ySelectedWash palette={palette} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.accessibilityLabel}
        accessibilityState={{ disabled: props.disabled, selected: props.selected }}
        disabled={props.disabled}
        onPress={props.onPress}
        style={({ pressed }) => ({
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: NO3Y_CONTROL_SIZE / 2,
          backgroundColor: pressed ? palette.controlFinish.neutral.pressedWash : undefined,
        })}
      >
        {props.icon ? (
          <HugeIcon icon={props.icon} size={20} color={palette.foreground} filled />
        ) : null}
        {props.children}
      </Pressable>
    </View>
  );
}

const RING_SIZE = 28;
const RING_STROKE = 2;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2 - 1.33;

/** A 28pt ring: the share of usage left as a green arc from the top, its percentage inside. */
export function No3yUsageRing(props: {
  readonly palette: FlatGlassPalette;
  readonly remainingPercent: number;
}) {
  const { palette } = props;
  const remaining = Math.max(0, Math.min(100, props.remainingPercent));
  const circumference = 2 * Math.PI * RING_RADIUS;
  return (
    <>
      <Svg width={RING_SIZE} height={RING_SIZE} style={{ position: "absolute" }}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke={palette.usageRingTrack}
          strokeWidth={RING_STROKE}
          fill="none"
        />
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke={palette.usageRingRemaining}
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          strokeDasharray={`${(remaining / 100) * circumference} ${circumference}`}
          fill="none"
          transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
        />
      </Svg>
      <Text
        style={{
          fontSize: remaining >= 100 ? 9 : 12,
          lineHeight: 14,
          ...NO3Y_FONT.medium,
          fontVariant: ["tabular-nums"],
          color: palette.foreground,
        }}
      >
        {Math.round(remaining)}
      </Text>
    </>
  );
}
