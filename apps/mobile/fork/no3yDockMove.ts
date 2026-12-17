import { isPresentedRootRoute } from "../src/features/layout/workspace-overlay-routes";

type Route = { readonly name: string };

function isPresentation(route: Route) {
  return isPresentedRootRoute(route.name);
}

/** Native presentations cover the dock, including any pages pushed inside them. */
export function no3yDockRoutes<T extends Route>(routes: readonly T[]): readonly T[] {
  const first = routes.findIndex(isPresentation);
  return first < 0 ? routes : routes.slice(0, first);
}

/** Dock destinations all open through Threads. Leave pushed pickers, but keep native sheets. */
export function no3yDockTapOverlays<T extends Route>(tab: string, overlays: readonly T[]) {
  return tab === "threads" && !overlays.some(isPresentation) ? [] : overlays;
}

export type No3yDock =
  | { readonly kind: "none" }
  | { readonly kind: "reserved" }
  | { readonly kind: "overlay"; readonly height: number };

// These screens measure their own bottom bars. Other pages get the space at the stack boundary.
const overlayPages = new Set(["Home", "Thread"]);

export function no3yDockPage(name: string, height: number): No3yDock {
  return overlayPages.has(name) ? { kind: "overlay", height } : { kind: "reserved" };
}

export function no3yDockClearance(dock: No3yDock, fallback: number, gap = 8) {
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
