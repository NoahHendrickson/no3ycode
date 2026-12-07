/** Shared swipe-row viewport activation for virtualized fork thread lists (`.fork/customizations.yaml#fork-perf-optimizations`). */
import type { LegendListRef } from "@legendapp/list/react-native";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { GestureResponderEvent, NativeScrollEvent, NativeSyntheticEvent } from "react-native";

import { createSwipeRowActivation } from "../src/features/home/swipe-row-activation";
import { useSwipeableScrollGate } from "../src/features/home/thread-swipe-actions";

const SWIPE_ACTIVATION_DELAY_MS = 200;

export function useNo3ySwipeRowActivation<Item extends { readonly key: string }>(options: {
  readonly listRef: RefObject<LegendListRef | null>;
  readonly items: ReadonlyArray<Item>;
  readonly onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  readonly onScrollBeginDrag?: () => void;
}) {
  const { listRef, items, onScroll, onScrollBeginDrag } = options;
  const [swipeRowActivation] = useState(createSwipeRowActivation);
  const activationTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(activationTimerRef.current), []);

  const activateVisibleRows = (rows: ReadonlyArray<Item>) => {
    const state = listRef.current?.getState();
    if (state === undefined || !(state.end >= 0)) return;
    swipeRowActivation.activate(
      rows.slice(Math.max(0, state.start - 2), state.end + 3).map((row) => row.key),
    );
  };

  const handleListScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onScroll?.(event);
    clearTimeout(activationTimerRef.current);
    activationTimerRef.current = setTimeout(
      () => activateVisibleRows((listRef.current?.getState().data as ReadonlyArray<Item>) ?? []),
      SWIPE_ACTIVATION_DELAY_MS,
    );
  };

  const trackListTouches = (event: GestureResponderEvent, started: boolean) => {
    const { changedTouches, touches } = event.nativeEvent;
    swipeRowActivation.trackTouches(
      started ? changedTouches.map((touch) => String(touch.identifier)) : [],
      touches.map((touch) => String(touch.identifier)),
    );
  };

  const { swipeEnabled, scrollGateHandlers } = useSwipeableScrollGate({
    onScroll: handleListScroll,
    onScrollBeginDrag,
  });

  useEffect(() => {
    if (swipeEnabled) activateVisibleRows(items);
  }, [activateVisibleRows, swipeEnabled, items]);

  return {
    swipeEnabled,
    swipeRowActivation,
    activateVisibleRows,
    listHandlers: {
      ...scrollGateHandlers,
      onTouchStart: (event: GestureResponderEvent) => trackListTouches(event, true),
      onTouchEnd: (event: GestureResponderEvent) => trackListTouches(event, false),
      onTouchCancel: (event: GestureResponderEvent) => trackListTouches(event, false),
    },
  };
}
