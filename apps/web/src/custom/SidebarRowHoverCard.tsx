/**
 * Shared hover card for sidebar thread rows (`.fork/customizations.yaml#fork-sidebar-row-hover-card`).
 * Replaces per-row Base UI `<Tooltip>` roots with one popup whose anchor and content swap in place.
 */
import {
  createContext,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Tooltip, useTooltipScrollTracker } from "~/components/ui/tooltip";

// Matches Sidebar.tsx's `<TooltipProvider delay={150} closeDelay={0} timeout={400}>`.
const OPEN_DELAY_MS = 150;
const REOPEN_WINDOW_MS = 400;

export interface SidebarRowHoverCardEntry {
  readonly render: () => ReactNode;
  readonly onOpenSplitPair: boolean;
}

interface ActiveHoverCard extends SidebarRowHoverCardEntry {
  readonly anchor: HTMLElement;
  readonly open: boolean;
}

interface SidebarRowHoverCardApi {
  hover(anchor: HTMLElement, entry: SidebarRowHoverCardEntry, onHover: () => void): void;
  show(anchor: HTMLElement, entry: SidebarRowHoverCardEntry, immediate: boolean): void;
  refresh(anchor: HTMLElement, entry: SidebarRowHoverCardEntry): void;
  hide(anchor: HTMLElement): void;
  dismiss(anchor: HTMLElement): void;
  release(anchor: HTMLElement): void;
}

export interface SidebarRowHoverCardPopupRenderProps {
  readonly id: string;
  readonly anchor: HTMLElement;
  readonly onOpenSplitPair: boolean;
  readonly children: ReactNode;
}

function setAriaDescribedBy(element: HTMLElement, id: string, present: boolean) {
  const tokens = (element.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  const next = present
    ? tokens.includes(id)
      ? tokens
      : [...tokens, id]
    : tokens.filter((token) => token !== id);
  if (next.length > 0) element.setAttribute("aria-describedby", next.join(" "));
  else element.removeAttribute("aria-describedby");
}

// Mirrors Base UI TooltipTrigger's nested-trigger suppression so hovering a child tooltip
// (Snooze, Woke, Unsent draft, slim-row action) never stacks two popups at once.
function isNestedTooltipTrigger(target: EventTarget | null, row: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const nested = target.closest("[data-base-ui-tooltip-trigger]");
  return nested !== null && nested !== row && row.contains(nested);
}

const SidebarRowHoverCardContext = createContext<SidebarRowHoverCardApi | null>(null);

/** Mounts a single hover-card tooltip for all sidebar thread rows inside `children`. */
export function SidebarRowHoverCardProvider(props: {
  readonly renderPopup: (popupProps: SidebarRowHoverCardPopupRenderProps) => ReactNode;
  readonly children: ReactNode;
}) {
  const popupId = useId();
  const [state, setState] = useState<ActiveHoverCard | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<ActiveHoverCard | null>(null);
  const current = useRef<ActiveHoverCard | null>(null);
  const lastClosedAt = useRef(-Infinity);

  const [api] = useState<SidebarRowHoverCardApi>(() => {
    const clearTimer = () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      pending.current = null;
    };
    const commit = (next: ActiveHoverCard | null) => {
      current.current = next;
      setState(next);
    };
    const show: SidebarRowHoverCardApi["show"] = (anchor, entry, immediate) => {
      clearTimer();
      const next: ActiveHoverCard = {
        ...entry,
        anchor,
        open: true,
      };
      const isOpen = current.current?.open === true;
      const withinReopenWindow = performance.now() - lastClosedAt.current < REOPEN_WINDOW_MS;
      if (immediate || isOpen || withinReopenWindow) {
        commit(next);
        return;
      }
      pending.current = next;
      timer.current = setTimeout(() => {
        const queued = pending.current;
        pending.current = null;
        timer.current = null;
        if (queued !== null) commit(queued);
      }, OPEN_DELAY_MS);
    };
    const hide: SidebarRowHoverCardApi["hide"] = (anchor) => {
      if (pending.current?.anchor === anchor) {
        clearTimer();
        return;
      }
      if (current.current?.anchor !== anchor || !current.current.open) return;
      clearTimer();
      lastClosedAt.current = performance.now();
      commit({ ...current.current, open: false });
    };
    const dismiss: SidebarRowHoverCardApi["dismiss"] = (anchor) => {
      if (pending.current?.anchor === anchor) clearTimer();
      if (current.current?.anchor !== anchor || !current.current.open) return;
      clearTimer();
      lastClosedAt.current = -Infinity;
      commit({ ...current.current, open: false });
    };
    return {
      hover(anchor, entry, onHover) {
        show(anchor, entry, false);
        onHover();
      },
      show,
      refresh(anchor, entry) {
        if (pending.current?.anchor === anchor) {
          pending.current = { ...pending.current, ...entry };
        }
        const active = current.current;
        if (active === null || active.anchor !== anchor || !active.open) return;
        commit({ ...active, ...entry });
      },
      hide,
      dismiss,
      release(anchor) {
        if (pending.current?.anchor === anchor) clearTimer();
        if (current.current?.anchor === anchor && current.current.open) {
          clearTimer();
          commit({ ...current.current, open: false });
        }
      },
    };
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancels any pending hover timer when the sidebar unmounts
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
      pending.current = null;
    },
    [],
  );

  const activeAnchor = state?.open ? state.anchor : null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors Base UI TooltipTrigger's data-popup-open and aria-describedby in layout so Inlet's joined-tab fill moves on the same frame as Floating UI
  useLayoutEffect(() => {
    if (activeAnchor === null) return;
    activeAnchor.setAttribute("data-popup-open", "");
    setAriaDescribedBy(activeAnchor, popupId, true);
    return () => {
      activeAnchor.removeAttribute("data-popup-open");
      setAriaDescribedBy(activeAnchor, popupId, false);
    };
  }, [activeAnchor, popupId]);

  return (
    <SidebarRowHoverCardContext value={api}>
      {props.children}
      {state !== null ? (
        <Tooltip
          open={state.open}
          onOpenChange={(open) => {
            if (!open) api.dismiss(state.anchor);
          }}
        >
          {props.renderPopup({
            id: popupId,
            anchor: state.anchor,
            onOpenSplitPair: state.onOpenSplitPair,
            children: state.render(),
          })}
        </Tooltip>
      ) : null}
    </SidebarRowHoverCardContext>
  );
}

export interface SidebarRowHoverCardTriggerProps {
  readonly onPointerEnter: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerOver: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerLeave: (event: PointerEvent<HTMLElement>) => void;
  readonly onFocus: (event: FocusEvent<HTMLElement>) => void;
  readonly onBlur: (event: FocusEvent<HTMLElement>) => void;
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

/** Trigger handlers for one sidebar thread row; no-op outside `SidebarRowHoverCardProvider`. */
export function useSidebarRowHoverCard(
  entry: SidebarRowHoverCardEntry,
  disabled: boolean,
): SidebarRowHoverCardTriggerProps | null {
  const api = use(SidebarRowHoverCardContext);
  const scrollTracker = useTooltipScrollTracker();
  const anchorRef = useRef<HTMLElement | null>(null);
  const nestedHoveredRef = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- refreshes the single shared popup when this row is the active one, or closes it when disabled
  useEffect(() => {
    const anchor = anchorRef.current;
    if (api === null || anchor === null) return;
    if (disabled) api.release(anchor);
    else api.refresh(anchor, entry);
  }, [api, disabled, entry]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the shared popup if the hovered row unmounts without firing pointerleave
  useEffect(
    () => () => {
      if (api !== null && anchorRef.current !== null) api.release(anchorRef.current);
    },
    [api],
  );

  if (api === null) return null;
  const openForRow = (trigger: HTMLElement) => {
    anchorRef.current = trigger;
    api.hover(trigger, entry, () => scrollTracker?.hover(trigger, api, () => api.dismiss(trigger)));
  };
  return {
    onPointerEnter: (event) => {
      if (event.pointerType === "touch" || disabled) return;
      const trigger = event.currentTarget;
      const overNested = isNestedTooltipTrigger(event.target, trigger);
      nestedHoveredRef.current = overNested;
      if (overNested) return;
      openForRow(trigger);
    },
    onPointerOver: (event) => {
      if (event.pointerType === "touch" || disabled) return;
      const trigger = event.currentTarget;
      const overNested = isNestedTooltipTrigger(event.target, trigger);
      if (overNested === nestedHoveredRef.current) return;
      nestedHoveredRef.current = overNested;
      if (overNested) api.hide(trigger);
      else openForRow(trigger);
    },
    onPointerLeave: (event) => {
      nestedHoveredRef.current = false;
      api.hide(event.currentTarget);
    },
    onFocus: (event) => {
      if (
        !disabled &&
        event.target === event.currentTarget &&
        event.currentTarget.matches(":focus-visible")
      ) {
        anchorRef.current = event.currentTarget;
        api.show(event.currentTarget, entry, true);
      }
    },
    onBlur: (event) => api.hide(event.currentTarget),
    onPointerDown: (event) => api.dismiss(event.currentTarget),
  };
}
