/**
 * The no3y launch mark (`.fork/customizations.yaml#no3y-launch-mark`). It must never hold the
 * launch: it fades the moment the app is ready.
 */
import { NO3Y_MARK_PATH } from "@t3tools/shared/forkNo3yMark";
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

import { NO3Y_ICON_MARK_COLOR, NO3Y_ICON_TILE_COLOR, NO3Y_SPLASH_IMAGE_WIDTH } from "./identity";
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
  const outro = useSharedValue(0);

  // Hides the native splash under its twin.
  useEffect(() => {
    void SplashScreen.hide();
  }, []);

  const { onDone } = props;
  // Fades out as soon as the first screen is ready.
  useEffect(() => {
    if (!ready) return;
    const finish = () => onDone(true);
    outro.set(
      withTiming(1, { duration: NO3Y_LAUNCH_OUTRO_MS, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }),
    );
  }, [ready, outro, onDone]);

  const overlayStyle = useAnimatedStyle(() => ({ opacity: 1 - outro.get() }));
  const markStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reduceMotion ? 1 : 1 + outro.get() * (OUTRO_SCALE - 1) }],
  }));
  const size = NO3Y_SPLASH_IMAGE_WIDTH;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 1000,
          backgroundColor: NO3Y_ICON_TILE_COLOR,
          alignItems: "center",
          justifyContent: "center",
        },
        overlayStyle,
      ]}
    >
      <Animated.View style={[{ width: size, height: size }, markStyle]}>
        <Svg width={size} height={size} viewBox="0 0 15 15">
          <Path d={NO3Y_MARK_PATH} fill={NO3Y_ICON_MARK_COLOR} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}
