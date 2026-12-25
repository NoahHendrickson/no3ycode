/**
 * Fork guard — see `.fork/customizations.yaml#fork-popup-surface`.
 *
 * The Mac app's right-click menus are drawn in the page (contextMenuFallback.ts), apart from the
 * Menu primitive. A sync that restores its own styles there leaves them off the dropdowns' look.
 */
import "../index.css";
import "../theme.custom.css";
import "../theme.custom.split-threads.css";
import "../theme.custom.palettes.css";
import "../theme.custom.focus-rings.css";
import "../theme.custom.interface-size.css";

import { PencilIcon, Trash2Icon } from "lucide-react";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import {
  Menu,
  MenuItem,
  MenuItemDetail,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../components/ui/menu";
import { dismissContextMenu, showContextMenuFallback } from "../contextMenuFallback";
import { setActiveForkPalette } from "../custom/forkActivePalette";
import type { ForkPalette } from "../custom/forkTheme";

const SLOTS = [
  "menu-popup",
  "menu-item",
  "menu-item-detail",
  "menu-sub-trigger",
  "menu-separator",
] as const;
const PROPERTIES = [
  "background-color",
  "background-image",
  "backdrop-filter",
  "border-top-color",
  "border-top-width",
  "border-top-left-radius",
  "corner-shape",
  "color",
  "font-family",
  "font-size",
  "line-height",
  "font-weight",
  "min-height",
  "padding",
  "gap",
  "cursor",
];
const ICON_PROPERTIES = ["width", "height", "color", "opacity", "stroke-width"];

const root = document.documentElement;

function look(element: Element, properties: ReadonlyArray<string>) {
  const style = getComputedStyle(element);
  return Object.fromEntries(properties.map((name) => [name, style.getPropertyValue(name)]));
}

function menuLook(popup: Element) {
  return {
    slots: SLOTS.map((slot) => {
      const all = popup.matches(`[data-slot="${slot}"]`)
        ? [popup]
        : [...popup.querySelectorAll(`[data-slot="${slot}"]`)];
      return [slot, all.map((element) => look(element, PROPERTIES))];
    }),
    icons: [...popup.querySelectorAll("svg")].map((svg) => [
      look(svg, ICON_PROPERTIES),
      svg.innerHTML.replaceAll(/fork-icon-[\w-]+/gu, "mask"),
    ]),
  };
}

/** Where the open submenu sits against the row that opened it. */
function submenuOffset(popup: Element, submenu: Element) {
  const trigger = popup.querySelector('[data-slot="menu-sub-trigger"]')!.getBoundingClientRect();
  const { left, top } = submenu.getBoundingClientRect();
  return [Math.round(left - trigger.right), Math.round(top - trigger.top)];
}

function applyTheme(theme: ForkPalette, dark: boolean) {
  root.setAttribute("data-fork", "noahhendrickson-t3code");
  root.setAttribute("data-fork-theme", theme);
  if (theme === "inlet") root.setAttribute("data-fork-inlet-color", "cream");
  root.classList.toggle("dark", dark);
  setActiveForkPalette(theme);
  return {
    [Symbol.dispose]() {
      dismissContextMenu();
      setActiveForkPalette(null);
      root.classList.remove("dark");
      for (const name of root.getAttributeNames()) {
        if (name.startsWith("data-fork")) root.removeAttribute(name);
      }
    },
  };
}

it.each([
  { theme: "cool-darker", dark: true },
  { theme: "basic", dark: true },
  { theme: "basic", dark: false },
  { theme: "inlet", dark: true },
] as const)(
  "draws the in-page context menu as a solid dropdown: $theme, dark $dark",
  async ({ theme, dark }) => {
    await page.viewport(900, 600);
    using _theme = applyTheme(theme, dark);

    await using screen = await render(
      <Menu defaultOpen modal={false}>
        <MenuTrigger aria-label="open" />
        <MenuPopup align="start" data-fork-solid-popup="">
          <MenuItem>
            <PencilIcon />
            rename
            <MenuItemDetail>F2</MenuItemDetail>
          </MenuItem>
          <MenuSub defaultOpen>
            <MenuSubTrigger>
              <PencilIcon />
              copy
            </MenuSubTrigger>
            <MenuSubPopup>
              <MenuItem>path</MenuItem>
            </MenuSubPopup>
          </MenuSub>
          <MenuSeparator className="-mx-1" />
          <MenuItem variant="destructive">
            <Trash2Icon />
            delete
          </MenuItem>
        </MenuPopup>
      </Menu>,
    );
    await expect.element(screen.getByRole("menuitem", { name: "path" })).toBeVisible();
    const dropdown = document.querySelector('[data-slot="menu-popup"]')!;
    await Promise.all(dropdown.getAnimations({ subtree: true }).map((a) => a.finished));
    // Measured first: opening the context menu takes the focus, which closes the dropdown.
    const expected = menuLook(dropdown);
    const dropdownSubmenu = document.querySelector('[data-slot="menu-sub-content"]')!;
    // Polled: Base UI places a submenu that opens with its menu only after the menu settles.
    await expect.poll(() => submenuOffset(dropdown, dropdownSubmenu)).toEqual([0, -5]);

    // A keyboard-focused opener would light the first row.
    (document.activeElement as HTMLElement).blur();
    void showContextMenuFallback(
      [
        { id: "rename", label: "rename", icon: "pencil", detail: "F2" },
        { id: "copy", label: "copy", icon: "pencil", children: [{ id: "path", label: "path" }] },
        { id: "delete", label: "delete", icon: "trash", destructive: true, separatorBefore: true },
      ],
      { x: 250, y: 60 },
      "mouse",
    );
    const contextMenu = document.querySelector('[data-context-menu="true"]')!;
    contextMenu.querySelector<HTMLElement>('[data-slot="menu-sub-trigger"]')!.click();
    expect(menuLook(contextMenu)).toEqual(expected);
    const submenu = document.querySelector('[data-context-menu][data-slot="menu-sub-content"]')!;
    expect(submenuOffset(contextMenu, submenu)).toEqual([0, -5]);
  },
);

it("leaves a row the pointer only crosses on its way to a submenu unlit", async () => {
  using _theme = applyTheme("cool-darker", true);
  void showContextMenuFallback([{ id: "delete", label: "delete", destructive: true }]);
  const row = document.querySelector<HTMLElement>('[data-context-menu="true"] button')!;
  delete row.dataset.highlighted;
  const atRest = look(row, ["background-color", "color"]);

  await userEvent.hover(row);
  expect(look(row, ["background-color", "color"])).not.toEqual(atRest);
  // While the submenu's safe area holds the row back, it is hovered but not highlighted.
  delete row.dataset.highlighted;
  expect(row.matches(":hover")).toBe(true);
  expect(look(row, ["background-color", "color"])).toEqual(atRest);
});
