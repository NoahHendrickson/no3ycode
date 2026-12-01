/**
 * Bead ring working mark — pre-baked SVG strip shifted on React Native's native Animated driver
 * instead of Reanimated withRepeat, avoiding Fabric commit starvation (16_performance-regressions.md).
 */
import { NavigationContext } from "@react-navigation/native";
import { use, useEffect, useSyncExternalStore } from "react";
import { Animated, Easing, useAnimatedValue, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useAppActive, useReduceMotionEnabled } from "../src/lib/appState";
import {
  BEAD_RING_CELL_SIZE,
  BEAD_RING_HALF_WIDTH,
  BEAD_RING_PERIOD,
  BEAD_RING_STILL_PROGRESS,
  BEAD_RING_STRIP_FRAMES,
  beadRingPath,
  beadRingSpriteStripPath,
} from "./beadRing";

const STILL_PATH = beadRingPath(BEAD_RING_STILL_PROGRESS, 0);
const STRIP_PATH = beadRingSpriteStripPath(BEAD_RING_STRIP_FRAMES);
const STRIP_VIEWBOX = `0 0 ${BEAD_RING_CELL_SIZE * BEAD_RING_STRIP_FRAMES} ${BEAD_RING_CELL_SIZE}`;
const noSubscription = () => () => {};

/** Stepped input range for `BEAD_RING_STRIP_FRAMES` discrete frames over `[0, 1]`. */
const STRIP_INPUT_RANGE: readonly number[] = (() => {
  const eps = 1e-5;
  const range: number[] = [0];
  for (let i = 1; i < BEAD_RING_STRIP_FRAMES; i++) {
    const step = i / BEAD_RING_STRIP_FRAMES;
    range.push(step - eps, step);
  }
  range.push(1);
  return range;
})();

function stripOutputRange(size: number): number[] {
  const range: number[] = [0];
  for (let i = 1; i < BEAD_RING_STRIP_FRAMES; i++) {
    range.push(-(i - 1) * size, -i * size);
  }
  range.push(-(BEAD_RING_STRIP_FRAMES - 1) * size);
  return range;
}

/** Whether the screen hosting the mark is focused; marks outside a screen (overlays) count as on. */
function useHostScreenFocused(): boolean {
  const navigation = use(NavigationContext);
  return useSyncExternalStore(
    (onChange) => {
      if (!navigation) return noSubscription();
      const offFocus = navigation.addListener("focus", onChange);
      const offBlur = navigation.addListener("blur", onChange);
      return () => {
        offFocus();
        offBlur();
      };
    },
    () => navigation?.isFocused() ?? true,
  );
}

function AnimatedBeadRingStrip(props: { readonly color: string; readonly size: number }) {
  const progress = useAnimatedValue(0, { useNativeDriver: true });

  useEffect(() => {
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: BEAD_RING_PERIOD * 1000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [progress]);

  const translateX = progress.interpolate({
    inputRange: STRIP_INPUT_RANGE as number[],
    outputRange: stripOutputRange(props.size),
    extrapolate: "clamp",
  });

  return (
    <View style={{ width: props.size, height: props.size, overflow: "hidden" }}>
      <Animated.View
        style={{
          width: props.size * BEAD_RING_STRIP_FRAMES,
          height: props.size,
          transform: [{ translateX }],
        }}
      >
        <Svg
          width={props.size * BEAD_RING_STRIP_FRAMES}
          height={props.size}
          viewBox={STRIP_VIEWBOX}
        >
          <Path
            d={STRIP_PATH}
            stroke={props.color}
            strokeWidth={BEAD_RING_HALF_WIDTH * 2}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

export function No3yBeadRing(props: { readonly color: string; readonly size: number }) {
  const focused = useHostScreenFocused();
  const appActive = useAppActive();
  const reduceMotion = useReduceMotionEnabled();
  const running = focused && appActive && !reduceMotion;

  if (!running) {
    return (
      <Svg width={props.size} height={props.size} viewBox="0 0 56 56">
        <Path
          d={STILL_PATH}
          stroke={props.color}
          strokeWidth={BEAD_RING_HALF_WIDTH * 2}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    );
  }

  return <AnimatedBeadRingStrip color={props.color} size={props.size} />;
}
