import { useGT } from "gt-react";
import {
  type CSSProperties,
  type FocusEvent,
  type MouseEventHandler,
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type PreviewPanelInlineSize,
  usePreviewPanelInlineSize,
} from "~/hooks/usePreviewPanelInlineSize";
import { RESIZABLE_WIDTH_PROPERTY } from "~/hooks/useResizableWidth";
import { canReturnFocusTo, workspaceAreaProps } from "../../lib/workspaceFocus";
import { cn } from "~/lib/utils";

import { RightPanelResizeHandle } from "./RightPanelResizeHandle";

export type PreviewPanelMode = "inline" | "sheet" | "sidebar" | "embedded";

/* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
type PanelSize =
  | (PreviewPanelInlineSize & { readonly fill?: true })
  | (Omit<PreviewPanelInlineSize, "observeRow"> & {
      readonly side: "left";
      readonly observeRow?: never;
    });
/* fork:end fork-sprint-thread-split */

interface PreviewPanelShellProps {
  workspaceArea?: boolean;
  workspaceFocusKey?: string;
  workspaceLabel?: string;
  mode: PreviewPanelMode;
  maximized?: boolean;
  /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
  inlineSize?: PanelSize;
  /* fork:end fork-sprint-thread-split */
  open?: boolean;
  /** Resolve the return target after unmount, when controls hidden by the panel are visible again. */
  restoreFocusOnUnmount?: (origin: HTMLElement | null) => HTMLElement | null;
  /** Use a distinct key per surface to keep remembered widths independent. */
  widthStorageKey?: string;
  defaultWidth?: number;
  onMouseDown?: MouseEventHandler<HTMLDivElement>;
  onMouseUp?: MouseEventHandler<HTMLDivElement>;
  children: ReactNode;
}

export function PreviewPanelShell(props: PreviewPanelShellProps) {
  if (props.inlineSize) {
    return <PreviewPanelShellFrame {...props} inlineSize={props.inlineSize} />;
  }

  return <ResizablePreviewPanelShell {...props} />;
}

function ResizablePreviewPanelShell(props: PreviewPanelShellProps) {
  const inlineSize = usePreviewPanelInlineSize({
    enabled: props.mode === "inline" && !props.maximized,
    widthStorageKey: props.widthStorageKey,
    defaultWidth: props.defaultWidth,
  });
  return <PreviewPanelShellFrame {...props} inlineSize={inlineSize} />;
}

// Prefers the element focus entered the panel from, falling back to the panel toggle.
function returnFocus(host: HTMLElement, origin: HTMLElement | null) {
  const { ownerDocument } = host;
  // focus() is a no-op on a disabled origin, so activeElement says whether it took.
  if (origin?.isConnected && !host.contains(origin) && canReturnFocusTo(origin)) {
    origin.focus({ preventScroll: true });
    if (ownerDocument.activeElement === origin) return true;
  }
  /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
  const toggle = ownerDocument.querySelector<HTMLButtonElement>(
    host.dataset.previewPanelSide === "left"
      ? "[data-project-chat-toggle]"
      : /* fork:begin fork-details-side-panel — see .fork/customizations.yaml#fork-details-side-panel */
        host.querySelector("[data-thread-details-panel]")
        ? "[data-thread-panel-toggle] button"
        : /* fork:end fork-details-side-panel */
          "[data-right-panel-toggle]",
  );
  /* fork:end fork-sprint-thread-split */
  toggle?.focus();
  return toggle !== null && ownerDocument.activeElement === toggle;
}

// A pointer press on the toggle takes focus from the panel before its click closes it, and
// unmounting the panel moves the toggle, which drops that focus to the body.
function holdsPanelFocus(host: HTMLElement, pressedToggle: HTMLElement | null) {
  const { activeElement, body } = host.ownerDocument;
  return (
    host.contains(activeElement) ||
    (pressedToggle !== null && (activeElement === pressedToggle || activeElement === body))
  );
}

function PreviewPanelShellFrame(
  /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
  props: PreviewPanelShellProps & { inlineSize: PanelSize },
  /* fork:end fork-sprint-thread-split */
) {
  const gt = useGT();
  const panelArea = workspaceAreaProps("panel", 4, props.workspaceLabel ?? gt`Workspace panel`);
  const isInline = props.mode === "inline";
  const collapsible = isInline && props.open !== undefined;
  const restoreFocusOnUnmount = props.restoreFocusOnUnmount ?? collapsible;
  const open = props.open ?? true;
  const maximized = props.maximized ?? false;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const returnedFocus = useRef(false);
  const focusOrigin = useRef<HTMLElement | null>(null);
  const lastBlurred = useRef<EventTarget | null>(null);
  const pressedToggle = useRef<HTMLElement | null>(null);
  /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
  const left = "side" in props.inlineSize && props.inlineSize.side === "left";
  const fill = "fill" in props.inlineSize;
  const { width, handlers, observeRow } = props.inlineSize;
  /* fork:end fork-sprint-thread-split */
  // Width animates only for an open or close. Any other width change disables
  // the transition in the same commit that changes the width, so the browser
  // never starts one; the next open or close re-enables it in its own commit,
  // so nothing waits for a paint.
  const [widthTransition, setWidthTransition] = useState(() => ({
    open,
    width,
    maximized,
    enabled: true,
  }));
  if (
    widthTransition.open !== open ||
    widthTransition.width !== width ||
    widthTransition.maximized !== maximized
  ) {
    setWidthTransition({
      open,
      width,
      maximized,
      enabled: widthTransition.open !== open,
    });
  }
  const suppressWidthTransition = collapsible && !widthTransition.enabled;
  const attachHost = (host: HTMLDivElement) => {
    hostRef.current = host;
    /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
    const stopObservingRow = observeRow?.(host);
    return () => {
      hostRef.current = null;
      stopObservingRow?.();
    };
    /* fork:end fork-sprint-thread-split */
  };
  // React focus events, unlike a listener added in attachHost, also see content that focuses
  // itself while mounting (a terminal does, from a ref that attaches before the host's).
  // Focus moving within the panel, portalled menus included, first blurs an element of it.
  const rememberFocusOrigin = (event: FocusEvent<HTMLDivElement>) => {
    const from = event.relatedTarget;
    if (from === null || from === lastBlurred.current) return;
    focusOrigin.current = from instanceof HTMLElement ? from : null;
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- on unmount, returns DOM focus to where it came from if removal dropped it on the body
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !restoreFocusOnUnmount) return;
    return () => {
      const heldFocus = holdsPanelFocus(host, pressedToggle.current);
      if (!heldFocus && !returnedFocus.current) return;
      const toggle = heldFocus ? pressedToggle.current : null;
      const origin = focusOrigin.current;
      // Unmount moves the toggle; restore focus at its committed location if removal sent focus to body.
      queueMicrotask(() => {
        const active = host.ownerDocument.activeElement;
        if (active === host.ownerDocument.body || (toggle !== null && active === toggle)) {
          returnFocus(
            host,
            typeof restoreFocusOnUnmount === "function" ? restoreFocusOnUnmount(origin) : origin,
          );
        }
      });
    };
  }, [restoreFocusOnUnmount, hostRef]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves focus out of the host and sets inert on it before a collapse paints
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const collapsed = collapsible && !open;
    if (!collapsed) returnedFocus.current = false;
    // Move focus before making its current owner inert, while the toggle is reachable.
    if (collapsed && holdsPanelFocus(host, pressedToggle.current)) {
      returnedFocus.current = returnFocus(host, focusOrigin.current);
    }
    // An origin and a press belong to one open; the next one records its own.
    if (collapsed) {
      focusOrigin.current = null;
      pressedToggle.current = null;
    }
    host.toggleAttribute("inert", collapsed);
  }, [collapsible, open, hostRef]);
  return (
    <div
      ref={attachHost}
      onFocus={rememberFocusOrigin}
      onBlur={(event) => {
        lastBlurred.current = event.target;
        const to = event.relatedTarget;
        // :active is set by the press itself, so keyboard focus on the toggle keeps it.
        pressedToggle.current =
          to instanceof HTMLElement && to.matches("[data-right-panel-toggle]:active") ? to : null;
      }}
      {...(props.workspaceArea ? panelArea : {})}
      data-workspace-focus-key={props.workspaceFocusKey}
      data-workspace-unavailable={collapsible && !open ? "true" : undefined}
      onMouseDown={props.onMouseDown}
      onMouseUp={props.onMouseUp}
      className={cn(
        "relative flex h-full min-h-0 min-w-0 max-w-full flex-col self-stretch bg-background",
        isInline
          ? maximized
            ? // Maximizing meets the sidebar border or window edge; omit the duplicate border.
              "flex-1"
            : /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
              left
              ? "order-first shrink-0 border-r border-border"
              : "shrink-0 border-l border-border"
          : /* fork:end fork-sprint-thread-split */
            "w-full",
        collapsible &&
          "[[data-panel-animations=true]_&]:transition-[width] [[data-panel-animations=true]_&]:duration-(--panel-animation-duration) [[data-panel-animations=true]_&]:ease-out",
        collapsible && open && "[[data-panel-animations=true]_&]:starting:w-0!",
        /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
        fill &&
          "[[data-panel-animations=true]_&]:transition-[width,flex-grow] [[data-panel-animations=true]_&]:starting:grow-0!",
        /* fork:end fork-sprint-thread-split */
        collapsible && !open && "pointer-events-none",
      )}
      style={
        isInline
          ? ({
              /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
              flexGrow: fill ? (open ? 1 : 0) : undefined,
              [RESIZABLE_WIDTH_PROPERTY]: `${width}px`,
              /* fork:end fork-sprint-thread-split */
              width: maximized
                ? "100%"
                : collapsible && !open
                  ? "0px"
                  : /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
                    `var(${RESIZABLE_WIDTH_PROPERTY})`,
              /* fork:end fork-sprint-thread-split */
              transitionDuration: suppressWidthTransition ? "0ms" : undefined,
            } as CSSProperties)
          : undefined
      }
      /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
      data-preview-panel-side={left ? "left" : undefined}
      data-preview-panel-fill={fill ? "" : undefined}
      data-preview-panel-mode={left ? undefined : props.mode}
      /* fork:end fork-sprint-thread-split */
      data-preview-panel-maximized={maximized ? "true" : "false"}
    >
      {/* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */}
      {isInline && !maximized ? (
        <RightPanelResizeHandle
          handlers={handlers}
          className={cn(left && "right-0 left-auto -scale-x-100")}
        />
      ) : null}
      {/* fork:end fork-sprint-thread-split */}
      {/* Content stays pinned to the outer edge, so closing uncovers the chat
          instead of sliding the tab bar under the title bar controls. The width
          is passed through explicitly because the property does not inherit. */}
      <div
        className={cn(
          "h-full min-h-0 w-full",
          collapsible && "overflow-clip",
          /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
          collapsible && !maximized && "flex [--resizable-width:inherit]",
          collapsible && !maximized && !left && "justify-end",
          /* fork:end fork-sprint-thread-split */
        )}
      >
        <div
          className={cn(
            "flex h-full min-h-0 min-w-0 flex-col",
            collapsible && !maximized && "shrink-0 [--resizable-width:inherit]",
          )}
          style={
            collapsible && !maximized
              ? /* fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split */
                { width: fill ? "100%" : `calc(var(${RESIZABLE_WIDTH_PROPERTY}) - 1px)` }
              : /* fork:end fork-sprint-thread-split */
                undefined
          }
        >
          {props.children}
        </div>
      </div>
    </div>
  );
}
