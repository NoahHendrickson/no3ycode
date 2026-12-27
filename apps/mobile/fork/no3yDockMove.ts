import { isPresentedRootRoute } from "../src/features/layout/workspace-overlay-routes";
import { NO3Y_DOCK_BAR_GAP, NO3Y_DOCK_CARD_GAP } from "./flatGlassTheme";

type Route = { readonly name: string };

function isPresentation(route: Route) {
  return isPresentedRootRoute(route.name);
}

/** Native presentations cover the dock, including any pages pushed inside them. */
export function no3yDockRoutes<T extends Route>(routes: readonly T[]): readonly T[] {
  const first = routes.findIndex(isPresentation);
  return first < 0 ? routes : routes.slice(0, first);
}

export type No3yDock =
  | { readonly kind: "none" }
  | { readonly kind: "reserved" }
  | { readonly kind: "overlay"; readonly height: number };

// These screens measure their own bottom bars, by the gap to their lowest one. Other pages get the
// space at the stack boundary.
const overlayPageGaps = new Map([
  ["Home", NO3Y_DOCK_BAR_GAP],
  ["Thread", NO3Y_DOCK_CARD_GAP],
]);

export function no3yDockPage(name: string, height: number): No3yDock {
  return overlayPageGaps.has(name) ? { kind: "overlay", height } : { kind: "reserved" };
}

/** How far the dock's fade can rise over a page without dimming its bars or, on a reserved page, its content. */
export function no3yDockFadeHeight(name: string | undefined): number {
  return overlayPageGaps.get(name ?? "") ?? 0;
}

export function no3yDockClearance(dock: No3yDock, fallback: number, gap: number) {
  if (dock.kind === "none") return fallback;
  return dock.kind === "overlay" ? dock.height + gap : gap;
}

export function no3yDraftContentBottomInset(input: {
  readonly dock: No3yDock;
  readonly keyboardHeight: number;
  readonly overlayHeight: number;
  readonly stickyEnabled: boolean;
  readonly keyboardOffset: number;
}) {
  const { dock, keyboardHeight, overlayHeight, stickyEnabled, keyboardOffset } = input;
  const gap = 24;
  if (dock.kind !== "overlay" || keyboardHeight === 0) return keyboardHeight + overlayHeight + gap;
  // A header search covers the resting composer. The editor lifts it over the keyboard.
  return (
    gap +
    (stickyEnabled
      ? keyboardHeight + overlayHeight - keyboardOffset
      : Math.max(keyboardHeight, overlayHeight))
  );
}
