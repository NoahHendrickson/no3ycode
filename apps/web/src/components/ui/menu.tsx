import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { CheckIcon, ChevronRightIcon, SearchIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "~/lib/utils";
/* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
import {
  forcedColorsHighlightClassName,
  forcedColorsOpenSubmenuClassName,
  menuPopupClassName,
  menuRowClassName,
  menuRowStateClassName,
  menuRowToneClassName,
} from "~/custom/menuClassNames";
/* fork:end fork-design-primitives */
import { buttonVariants } from "./button";
import { renderClosingPositioner } from "./closing-positioner";
import { Input, type InputProps } from "./input";
/* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
/* fork:end fork-sidebar-chrome */
import { Spinner } from "./spinner";
import { OpenPopupRegistration, PopupActionsProvider, usePopupActionsRef } from "./open-popups";
import { usePortalContainer } from "./portal-container";

function Menu<Payload>(props: MenuPrimitive.Root.Props<Payload>) {
  const actionsRef = usePopupActionsRef(props.actionsRef);
  return (
    <PopupActionsProvider value={actionsRef}>
      <MenuPrimitive.Root {...props} actionsRef={actionsRef} />
    </PopupActionsProvider>
  );
}

function MenuTrigger({ className, children, ...props }: MenuPrimitive.Trigger.Props) {
  return (
    <MenuPrimitive.Trigger className={className} data-slot="menu-trigger" {...props}>
      {children}
    </MenuPrimitive.Trigger>
  );
}

function MenuPopup({
  children,
  className,
  sideOffset = 4,
  align = "center",
  alignOffset,
  side = "bottom",
  collisionAvoidance,
  anchor,
  keepMounted = false,
  width = "default",
  ...props
}: MenuPrimitive.Popup.Props & {
  align?: MenuPrimitive.Positioner.Props["align"];
  sideOffset?: MenuPrimitive.Positioner.Props["sideOffset"];
  alignOffset?: MenuPrimitive.Positioner.Props["alignOffset"];
  side?: MenuPrimitive.Positioner.Props["side"];
  collisionAvoidance?: MenuPrimitive.Positioner.Props["collisionAvoidance"];
  anchor?: MenuPrimitive.Positioner.Props["anchor"];
  keepMounted?: boolean;
  width?: "default" | "content";
}) {
  return (
    <MenuPrimitive.Portal container={usePortalContainer()} keepMounted={keepMounted}>
      {/* A kept-mounted portal stays mounted while closed, so it cannot tell when it is open. */}
      {keepMounted ? null : <OpenPopupRegistration />}
      <MenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        collisionAvoidance={collisionAvoidance}
        className="z-[130] data-anchor-hidden:pointer-events-none data-anchor-hidden:opacity-0"
        data-slot="menu-positioner"
        render={renderClosingPositioner}
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          className={cn(
            /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
            menuPopupClassName,
            /* fork:end fork-design-primitives */
            // Electron drag hit-testing ignores z-index; opt portaled menus out to keep overlapping rows
            // hoverable.
            "[-webkit-app-region:no-drag]",
            "max-w-[calc(100vw-2rem)]",
            width === "content" ? "w-max min-w-0" : "min-w-[min(10rem,calc(100vw-2rem))]",
            className,
          )}
          data-slot="menu-popup"
          {...props}
        >
          <div className="max-h-(--available-height) w-full overflow-y-auto p-1">{children}</div>
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

/* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
// The forced-colors class strings are in custom/menuClassNames, which the in-page context menu shares.
/* fork:end fork-design-primitives */

/** A menu's filter field, drawn like `ComboboxSearchInput` so every searchable popup matches. */
function MenuSearchInput({
  busy = false,
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
  boxed = false,
  /* fork:end fork-sidebar-chrome */
  onKeyDown,
  ...props
}: Omit<InputProps, "className" | "size" | "unstyled" | "nativeInput"> & {
  busy?: boolean;
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome
     Draws the app's ordinary bordered search box in place of the underlined field. */
  boxed?: boolean;
  /* fork:end fork-sidebar-chrome */
}) {
  /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
  const handleKeyDown: InputProps["onKeyDown"] = (event) => {
    // Menu typeahead would otherwise take the letters; arrows still reach the items.
    const { key, shiftKey, ctrlKey, altKey, metaKey } = event;
    const emptyHorizontal =
      (key === "ArrowLeft" || key === "ArrowRight") &&
      !(shiftKey || ctrlKey || altKey || metaKey) &&
      event.currentTarget.value === "";
    if (!emptyHorizontal && key !== "ArrowDown" && key !== "ArrowUp" && key !== "Escape") {
      event.stopPropagation();
    }
    onKeyDown?.(event);
  };
  if (boxed) {
    return (
      <div className="shrink-0 pb-1">
        {/* Focused whenever the menu opens, so it takes the popover fields' quiet focus border; its
            corners and icon follow the rows below. */}
        <InputGroup
          data-fork-menu-search
          className="h-8 rounded-(--fork-menu-row-radius,var(--control-radius)) before:rounded-[inherit] has-[input:focus-visible,textarea:focus-visible]:border-[color-mix(in_srgb,var(--contrast-foreground)_18%,transparent)] has-[input:focus-visible,textarea:focus-visible]:ring-0"
        >
          <InputGroupAddon className="ps-[calc(--spacing(2.5)-1px)]">
            {busy ? (
              <Spinner aria-hidden="true" size="md" tone="muted" />
            ) : (
              <SearchIcon aria-hidden />
            )}
          </InputGroupAddon>
          <InputGroupInput {...props} size="sm" onKeyDown={handleKeyDown} />
        </InputGroup>
      </div>
    );
  }
  /* fork:end fork-sidebar-chrome */
  return (
    <label className="block min-w-0 shrink-0 cursor-text px-2 pt-1.5 pb-1">
      <div
        className={cn(
          /* fork:begin fork-full-width-search-divider — see .fork/customizations.yaml#fork-full-width-search-divider
             The underline stays divider-coloured on focus, like ComboboxSearchInput. */
          "relative -translate-y-px border-b border-border/70 pb-1.5",
          /* fork:end fork-full-width-search-divider */
        )}
      >
        {busy ? (
          <Spinner
            aria-hidden="true"
            size="md"
            tone="muted"
            className="pointer-events-none absolute top-1.5 left-0"
          />
        ) : (
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 left-0 size-4 shrink-0 text-muted-foreground/55"
          />
        )}
        <Input
          {...props}
          className="rounded-none bg-transparent text-sm [&_input]:h-6.5 [&_input]:pl-5 [&_input]:font-sans [&_input]:leading-6.5"
          size="sm"
          unstyled
          /* fork:begin fork-sidebar-chrome — see .fork/customizations.yaml#fork-sidebar-chrome */
          onKeyDown={handleKeyDown}
          /* fork:end fork-sidebar-chrome */
        />
      </div>
    </label>
  );
}

function MenuGroup(props: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="menu-group" {...props} />;
}

function MenuItem({
  className,
  inset,
  density = "default",
  variant = "default",
  /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
  tone = "default",
  /* fork:end fork-design-primitives */
  ...props
}: MenuPrimitive.Item.Props & {
  inset?: boolean;
  density?: "default" | "touch";
  variant?: "default" | "destructive" | "ghost";
  /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
  tone?: keyof typeof menuRowToneClassName;
  /* fork:end fork-design-primitives */
}) {
  return (
    <MenuPrimitive.Item
      className={cn(
        /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
        menuRowClassName,
        menuRowStateClassName,
        /* fork:end fork-design-primitives */
        variant === "ghost" &&
          buttonVariants({
            variant: "ghost",
            size: "compact",
            className: "h-auto min-h-7 w-full sm:text-xs",
          }),
        density === "touch" && "min-h-10 sm:min-h-10",
        /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
        menuRowToneClassName[tone],
        /* fork:end fork-design-primitives */
        className,
        forcedColorsHighlightClassName,
      )}
      data-density={density}
      data-inset={inset}
      data-slot="menu-item"
      data-variant={variant}
      {...props}
    />
  );
}

function MenuItemLabel({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="menu-item-label"
      className={cn(
        "min-w-0 truncate in-data-[density=touch]:[text-box:trim-both_cap_alphabetic] supports-[text-box:trim-both_cap_alphabetic]:in-data-[density=touch]:py-[0.5em]",
        className,
      )}
      {...props}
    />
  );
}

function MenuCheckboxItem({
  className,
  children,
  checked,
  variant = "default",
  indicatorPlacement = "start",
  ...props
}: MenuPrimitive.CheckboxItem.Props & {
  variant?: "default" | "icon" | "switch";
  indicatorPlacement?: "start" | "end";
}) {
  const trailingIndicator = variant !== "switch" && indicatorPlacement === "end";
  return (
    <MenuPrimitive.CheckboxItem
      checked={checked}
      className={cn(
        /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
        "grid min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-pointer items-center gap-2 rounded-(--fork-menu-row-radius,var(--radius-sm)) py-1 ps-2 text-base text-foreground outline-none data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-(--fork-menu-row-min-height,--spacing(7)) sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        /* fork:end fork-design-primitives */
        variant === "switch"
          ? "grid-cols-[1fr_auto] gap-4 pe-1.5"
          : trailingIndicator
            ? "grid-cols-[minmax(0,1fr)_1rem] gap-3 pe-2"
            : "grid-cols-[1rem_minmax(0,1fr)] pe-4",
        variant === "icon" && !trailingIndicator && "grid-cols-[0.625rem_minmax(0,1fr)]",
        className,
        forcedColorsHighlightClassName,
      )}
      data-slot="menu-checkbox-item"
      {...props}
    >
      {variant === "switch" ? (
        <>
          <span className="col-start-1">{children}</span>
          <MenuPrimitive.CheckboxItemIndicator
            className="inset-shadow-[0_1px_--theme(--color-black/4%)] inline-flex h-[calc(var(--thumb-size)+2px)] w-[calc(var(--thumb-size)*2-2px)] shrink-0 items-center rounded-full p-px outline-none transition-[background-color,box-shadow] duration-200 [--thumb-size:--spacing(4)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background data-checked:bg-primary data-unchecked:bg-input data-disabled:opacity-64 sm:[--thumb-size:--spacing(3)]"
            keepMounted
          >
            <span className="pointer-events-none block aspect-square h-full in-[[data-slot=menu-checkbox-item][data-checked]]:origin-[var(--thumb-size)_50%] origin-left in-[[data-slot=menu-checkbox-item][data-checked]]:translate-x-[calc(var(--thumb-size)-4px)] in-[[data-slot=menu-checkbox-item]:active]:not-data-disabled:scale-x-110 in-[[data-slot=menu-checkbox-item]:active]:rounded-[var(--thumb-size)/calc(var(--thumb-size)*1.10)] rounded-(--thumb-size) bg-background shadow-sm/5 [transition:translate_.15s,border-radius_.15s,scale_.1s_.1s,transform-origin_.15s]" />
          </MenuPrimitive.CheckboxItemIndicator>
        </>
      ) : (
        <>
          <MenuPrimitive.CheckboxItemIndicator
            className={cn(
              trailingIndicator ? "col-start-2 flex items-center justify-center" : "col-start-1",
              variant === "icon" && !trailingIndicator && "-mx-0.5",
            )}
          >
            <svg
              className={variant === "icon" ? "size-3.5" : undefined}
              fill="none"
              height="24"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.75"
              viewBox="0 0 24 24"
              width="24"
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* fork:begin phosphor-duotone-icons — see .fork/customizations.yaml#phosphor-duotone-icons */}
              <path d="M5 13.2592L7.58583 15.9568C8.2525 16.6523 8.58583 17 9.00004 17C9.41425 17 9.74759 16.6523 10.4143 15.9568L19 7" />
              {/* fork:end phosphor-duotone-icons */}
            </svg>
          </MenuPrimitive.CheckboxItemIndicator>
          <span className={trailingIndicator ? "col-start-1 row-start-1" : "col-start-2"}>
            {children}
          </span>
        </>
      )}
    </MenuPrimitive.CheckboxItem>
  );
}

function MenuRadioGroup(props: MenuPrimitive.RadioGroup.Props) {
  return <MenuPrimitive.RadioGroup data-slot="menu-radio-group" {...props} />;
}

function MenuRadioItem({
  className,
  children,
  hideIndicator: _hideIndicator = false,
  ...props
}: MenuPrimitive.RadioItem.Props & {
  hideIndicator?: boolean;
}) {
  return (
    <MenuPrimitive.RadioItem
      className={cn(
        /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
        "[&_svg]:-mx-0.5 flex min-h-8 in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)] cursor-pointer items-center rounded-(--fork-menu-row-radius,var(--radius-sm)) px-2 py-1 text-base text-foreground outline-none data-checked:bg-foreground/[0.08] data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-64 sm:min-h-(--fork-menu-row-min-height,--spacing(7)) sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        /* fork:end fork-design-primitives */
        className,
        forcedColorsHighlightClassName,
      )}
      data-slot="menu-radio-item"
      {...props}
    >
      <span className="min-w-0 flex-1">{children}</span>
    </MenuPrimitive.RadioItem>
  );
}

function MenuRadioItemIndicator({
  className,
  children,
  ...props
}: MenuPrimitive.RadioItemIndicator.Props) {
  return (
    <MenuPrimitive.RadioItemIndicator
      aria-hidden
      className={cn("flex shrink-0", className)}
      data-slot="menu-radio-item-indicator"
      {...props}
    >
      {children ?? <CheckIcon className="size-3.5" />}
    </MenuPrimitive.RadioItemIndicator>
  );
}

function MenuGroupLabel({
  className,
  inset,
  ...props
}: MenuPrimitive.GroupLabel.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.GroupLabel
      className={cn(
        "px-2 py-1.5 font-medium text-muted-foreground text-xs data-inset:ps-9 sm:data-inset:ps-8",
        className,
      )}
      data-inset={inset}
      data-slot="menu-label"
      {...props}
    />
  );
}

function MenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      className={cn("mx-2 my-1 h-px bg-border forced-colors:bg-[GrayText]", className)}
      data-slot="menu-separator"
      {...props}
    />
  );
}

function MenuShortcut({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "ms-auto font-medium font-sans text-secondary-label text-xs tracking-widest",
        className,
      )}
      data-slot="menu-shortcut"
      {...props}
    />
  );
}

// Trailing value on a menu row, such as the time a snooze preset wakes at.
// Reads as text at the row's size; MenuShortcut is only for key chords.
function MenuItemDetail({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn("ms-auto shrink-0 ps-4 text-secondary-label tabular-nums", className)}
      data-slot="menu-item-detail"
      {...props}
    />
  );
}

function MenuSub(props: MenuPrimitive.SubmenuRoot.Props) {
  const actionsRef = usePopupActionsRef(props.actionsRef);
  return (
    <PopupActionsProvider value={actionsRef}>
      <MenuPrimitive.SubmenuRoot data-slot="menu-sub" {...props} actionsRef={actionsRef} />
    </PopupActionsProvider>
  );
}

function MenuSubTrigger({
  className,
  inset,
  density = "default",
  children,
  ...props
}: MenuPrimitive.SubmenuTrigger.Props & {
  inset?: boolean;
  density?: "default" | "touch";
}) {
  return (
    <MenuPrimitive.SubmenuTrigger
      className={cn(
        // Exclude the last SVG so leading-icon margin rules cannot remove the chevron's ms-auto alignment.
        /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
        "[&>svg:not(:last-child)]:-mx-0.5 flex min-h-8 cursor-pointer items-center gap-2 rounded-(--fork-menu-row-radius,var(--radius-sm)) px-2 py-1 text-base text-foreground outline-none data-disabled:cursor-not-allowed data-disabled:pointer-events-none data-highlighted:bg-accent data-popup-open:bg-accent data-inset:ps-8 data-highlighted:text-accent-foreground data-popup-open:text-accent-foreground data-disabled:opacity-64 sm:min-h-7 sm:text-sm [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground [&>svg:not(:last-child):not([class*='opacity-'])]:opacity-80 [&_svg]:pointer-events-none [&>svg]:shrink-0",
        /* fork:end fork-design-primitives */
        density === "touch" && "min-h-10 sm:min-h-10",
        className,
        forcedColorsHighlightClassName,
        forcedColorsOpenSubmenuClassName,
      )}
      data-density={density}
      data-inset={inset}
      data-slot="menu-sub-trigger"
      {...props}
    >
      {children}
      <ChevronRightIcon className="-me-0.5 ms-auto opacity-80" />
    </MenuPrimitive.SubmenuTrigger>
  );
}

function MenuSubPopup({
  className,
  /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives
     A 4px gap between a menu and its submenu, never an overlap: the row that opens it sits 5px
     inside the menu's edge. */
  sideOffset = 9,
  side = "inline-end",
  /* fork:end fork-design-primitives */
  alignOffset,
  align = "start",
  ...props
}: MenuPrimitive.Popup.Props & {
  /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
  side?: MenuPrimitive.Positioner.Props["side"];
  /* fork:end fork-design-primitives */
  align?: MenuPrimitive.Positioner.Props["align"];
  sideOffset?: MenuPrimitive.Positioner.Props["sideOffset"];
  alignOffset?: MenuPrimitive.Positioner.Props["alignOffset"];
}) {
  const defaultAlignOffset = align !== "center" ? -5 : undefined;

  return (
    <MenuPopup
      align={align}
      alignOffset={alignOffset ?? defaultAlignOffset}
      className={className}
      data-slot="menu-sub-content"
      /* fork:begin fork-design-primitives — see .fork/customizations.yaml#fork-design-primitives */
      side={side}
      /* fork:end fork-design-primitives */
      sideOffset={sideOffset}
      {...props}
    />
  );
}

export {
  Menu,
  Menu as DropdownMenu,
  MenuTrigger,
  MenuTrigger as DropdownMenuTrigger,
  MenuPopup,
  MenuPopup as DropdownMenuContent,
  MenuSearchInput,
  MenuGroup,
  MenuGroup as DropdownMenuGroup,
  MenuItem,
  MenuItemLabel,
  MenuItem as DropdownMenuItem,
  MenuCheckboxItem,
  MenuCheckboxItem as DropdownMenuCheckboxItem,
  MenuRadioGroup,
  MenuRadioGroup as DropdownMenuRadioGroup,
  MenuRadioItem,
  MenuRadioItem as DropdownMenuRadioItem,
  MenuRadioItemIndicator,
  MenuGroupLabel,
  MenuGroupLabel as DropdownMenuLabel,
  MenuSeparator,
  MenuSeparator as DropdownMenuSeparator,
  MenuItemDetail,
  MenuShortcut,
  MenuShortcut as DropdownMenuShortcut,
  MenuSub,
  MenuSub as DropdownMenuSub,
  MenuSubTrigger,
  MenuSubTrigger as DropdownMenuSubTrigger,
  MenuSubPopup,
  MenuSubPopup as DropdownMenuSubContent,
};
