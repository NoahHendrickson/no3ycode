/**
 * Whether the no3y dock layout is on — see `.fork/customizations.yaml#no3y-mobile-redesign`.
 * Where the compact workspace tabs would be (useCompactWorkspaceTabs). Kept apart from that
 * module and the dock so screens that only branch on it skip their native glass imports.
 */
import { createContext, use } from "react";
import { Platform } from "react-native";

import { useAdaptiveWorkspaceLayout } from "../src/features/layout/adaptive-workspace-context";
import { isDuoDevice } from "../src/lib/device-type";
import { useDeviceType } from "../src/native/native-layout-metrics";
import type { No3yDock } from "./no3yDockMove";
import { NO3Y_WORK_TEXT_CLASS } from "./no3yTranscriptSpacing";

export const No3yDockContext = createContext<No3yDock>({ kind: "none" });

export function useNo3yDock() {
  return use(No3yDockContext);
}

export function useNo3yBottomNavEnabled(): boolean {
  const deviceType = useDeviceType();
  const { layout } = useAdaptiveWorkspaceLayout();
  return (
    Platform.OS === "ios" &&
    deviceType !== "pad" &&
    !layout.usesSplitView &&
    !isDuoDevice(deviceType)
  );
}

/** Tool row labels match the reply's paragraph size on the no3y layout (fork/no3yTranscriptSpacing.ts). */
export function useNo3yWorkTextClass(): string | undefined {
  return useNo3yBottomNavEnabled() ? NO3Y_WORK_TEXT_CLASS : undefined;
}
