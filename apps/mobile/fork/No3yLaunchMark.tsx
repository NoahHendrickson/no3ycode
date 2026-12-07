/**
 * The no3y launch mark (`.fork/customizations.yaml#no3y-launch-mark`). It must never hold the
 * launch: it fades the moment the app is ready.
 */
import Constants from "expo-constants";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Platform, StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import { NO3Y_LAUNCH_TEAL, NO3Y_SPLASH_IMAGE_WIDTH } from "./identity";
import { createNo3yLaunchGate, NO3Y_LAUNCH_OUTRO_MS } from "./no3yLaunch";

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const OUTRO_SCALE = 1.12;

const gate = createNo3yLaunchGate();

/** Called when the app's first screen is ready (where the native splash used to hide). */
export const markNo3yLaunchReady = gate.markReady;

// The native splash only shows the mark in the no3y build on an iPhone.
const PLAYS =
  Platform.OS === "ios" &&
  !Platform.isPad &&
  (Constants.expoConfig?.ios?.bundleIdentifier ?? "").includes("no3ycode");

export function No3yLaunchMark() {
  const [playing] = useState(() => PLAYS && gate.claim());
  const [done, setDone] = useState(false);
  if (!playing || done) return null;
  return <LaunchOverlay onDone={setDone} />;
}

function LaunchOverlay(props: { readonly onDone: (done: true) => void }) {
  const reduceMotion = useReducedMotion();
  const ready = useSyncExternalStore(gate.subscribe, gate.ready);
  const opacity = useSharedValue(1);
  const outroScale = useSharedValue(1);

  // Hides the native splash under its twin.
  useEffect(() => {
    void SplashScreen.hide();
  }, []);

  const { onDone } = props;
  // Fades out as soon as the first screen is ready.
  useEffect(() => {
    if (!ready) return;
    const finish = () => onDone(true);
    opacity.set(
      withTiming(0, { duration: NO3Y_LAUNCH_OUTRO_MS, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }),
    );
    if (!reduceMotion) {
      outroScale.set(withTiming(OUTRO_SCALE, { duration: NO3Y_LAUNCH_OUTRO_MS, easing: EASE_OUT }));
    }
  }, [ready, opacity, outroScale, reduceMotion, onDone]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ scale: outroScale.get() }],
  }));
  const size = NO3Y_SPLASH_IMAGE_WIDTH;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 1000,
          backgroundColor: NO3Y_LAUNCH_TEAL,
          alignItems: "center",
          justifyContent: "center",
        },
        overlayStyle,
      ]}
    >
      <Animated.View style={[{ width: size, height: size }, markStyle]}>
        <Svg width={size} height={size} viewBox="0 0 15 15">
          <Path
            d="M0 0H3V3H0ZM3 3H6V6H9V3H12V9H9V12H12V15H3V12H6V9H3ZM12 0H15V3H12ZM3 9V12H0V9ZM12 9H15V12H12Z"
            fill="white"
          />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}
