/** The dropdown menu's look for the in-page context menu (contextMenuFallback.ts), which builds
    plain DOM: its classes, slots and icons — see `.fork/customizations.yaml#fork-popup-surface`. */
import { createPortal, flushSync } from "react-dom";
// oxlint-disable-next-line t3code/require-disposable-render -- the app's own root, not a test's
import { createRoot } from "react-dom/client";

import { lucideIconByName } from "../lib/lucideIconByName";
import { cn } from "../lib/utils";
import {
  forcedColorsHighlightClassName,
  forcedColorsOpenSubmenuClassName,
  menuPopupClassName,
  menuRowClassName,
  menuRowStateClassName,
} from "./menuClassNames";
import type { LucideIcon } from "./icons/lucide-hugeicons";

export function styleMenuSurface(menu: HTMLElement, level: number, placement: string): void {
  menu.className = cn(
    menuPopupClassName,
    "pointer-events-auto min-w-40 text-popover-foreground [-webkit-app-region:no-drag]",
    placement,
  );
  menu.dataset.slot = level === 0 ? "menu-popup" : "menu-sub-content";
  // Solid wherever it opens, like the Sidebar view menu (theme.custom.css).
  menu.dataset.forkSolidPopup = "";
}

export function styleMenuRow(
  button: HTMLButtonElement,
  row: {
    readonly checked: boolean | undefined;
    readonly destructive: boolean;
    readonly hasChildren: boolean;
  },
): void {
  button.className = cn(
    menuRowClassName,
    menuRowStateClassName,
    "w-full text-left data-popup-open:bg-accent data-popup-open:text-accent-foreground",
    forcedColorsHighlightClassName,
    forcedColorsOpenSubmenuClassName,
  );
  button.dataset.slot = "menu-item";
  if (row.checked !== undefined) button.dataset.slot = "menu-radio-item";
  if (row.hasChildren) button.dataset.slot = "menu-sub-trigger";
  button.dataset.variant = row.destructive ? "destructive" : "default";
  if (row.checked) button.dataset.checked = "";
  if (button.disabled) button.dataset.disabled = "";
}

const ICON_CLASS_NAMES = {
  neutral: "-mx-0.5 size-4.5 shrink-0 text-muted-foreground opacity-80 sm:size-4",
  destructive: "-mx-0.5 size-4.5 shrink-0 text-current opacity-80 sm:size-4",
  check: "size-4.5 shrink-0 sm:size-4",
  chevron: "-me-0.5 ms-auto size-4.5 shrink-0 text-muted-foreground opacity-80 sm:size-4",
} as const;

let rootCount = 0;

/** One menu level's icons: `create` makes each one's host, `render` draws them all at once and
    returns how to let them go. */
export function createMenuIcons() {
  const slots: { host: HTMLElement; Icon: LucideIcon; className: string }[] = [];
  return {
    /** Null for an icon the app's set lacks. */
    create(name: string, look: keyof typeof ICON_CLASS_NAMES): HTMLElement | null {
      const Icon = lucideIconByName(name === "trash" ? "trash-2" : name);
      if (!Icon) return null;
      const host = document.createElement("span");
      host.className = "contents";
      slots.push({ host, Icon, className: ICON_CLASS_NAMES[look] });
      return host;
    },
    render(): () => void {
      if (slots.length === 0) return () => {};
      // Filled glyphs name their masks with useId, which repeats across roots without a prefix.
      const root = createRoot(document.createElement("div"), {
        identifierPrefix: `context-menu-${++rootCount}-`,
      });
      flushSync(() =>
        root.render(
          slots.map(({ host, Icon, className }, index) =>
            createPortal(<Icon aria-hidden="true" className={className} />, host, String(index)),
          ),
        ),
      );
      // A React effect can close the menu, and React refuses to unmount a root while it commits.
      return () => queueMicrotask(() => root.unmount());
    },
  };
}
