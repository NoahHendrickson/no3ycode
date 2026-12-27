/** The dropdown menu's class strings, shared by components/ui/menu.tsx and the in-page
    context menu (custom/contextMenuDom.tsx) and custom/ListItem.tsx, so none can drift from the others.
    Imports nothing: the context menu loads while lib/utils is still loading (via localApi). */
export const menuPopupClassName =
  "dropdown-glass relative flex origin-(--transform-origin) rounded-(--fork-menu-radius,var(--radius-lg)) shadow-[0_16px_40px_-18px_rgb(0_0_0/55%)] outline-none focus:outline-none dark:shadow-[0_18px_44px_-18px_rgb(0_0_0/80%)]";

export const menuRowClassName =
  "[&>svg]:-mx-0.5 flex min-h-8 cursor-pointer select-none items-center gap-2 rounded-(--fork-menu-row-radius,var(--radius-sm)) px-2 py-1 text-base text-foreground outline-none data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&>svg:not([class*='opacity-'])]:opacity-80 [&>svg:not([class*='size-'])]:size-4.5 sm:[&>svg:not([class*='size-'])]:size-4 [&>svg:not([class*='text-'])]:text-muted-foreground [&>svg]:pointer-events-none [&>svg]:shrink-0";

// A muted label (the model picker's legacy toggle, ListItem's muted rows).
export const menuRowToneClassName = { default: "", muted: "text-muted-foreground" } as const;

export const menuRowStateClassName =
  "data-highlighted:bg-accent data-disabled:hover:bg-transparent data-inset:ps-8 data-[variant=destructive]:text-destructive-foreground data-highlighted:text-accent-foreground data-[variant=destructive]:[&>svg:not([class*='text-'])]:text-current";

export const forcedColorsHighlightClassName =
  "forced-colors:data-highlighted:bg-[Highlight]! forced-colors:data-highlighted:text-[HighlightText]! forced-colors:data-highlighted:forced-color-adjust-none forced-colors:data-highlighted:[&_*]:text-[HighlightText]! forced-colors:data-highlighted:[&_[data-slot=kbd]]:bg-transparent!";

export const forcedColorsOpenSubmenuClassName =
  "forced-colors:data-popup-open:bg-[Highlight]! forced-colors:data-popup-open:text-[HighlightText]! forced-colors:data-popup-open:forced-color-adjust-none forced-colors:data-popup-open:[&_*]:text-[HighlightText]! forced-colors:data-popup-open:[&_[data-slot=kbd]]:bg-transparent!";
