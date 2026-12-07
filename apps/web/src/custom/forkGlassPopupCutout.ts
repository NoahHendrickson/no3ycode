/**
 * Fork glass popup cutout — see `.fork/customizations.yaml#fork-glass-popup-cutout`.
 *
 * Under Glass the blur is the OS's own material, drawn behind a transparent
 * window, and no CSS filter can sample it. The composer's control row still
 * reads as glass because nothing in the page paints behind it: the transcript
 * is masked off above the composer, so its white wash lands straight on the
 * native material. Popups get the same treatment, except they open anywhere.
 * While one is open this masks a popup-shaped hole out of everything painted
 * beneath it, so the popup's own tint (theme.custom.palettes.css) sits
 * directly on the glass.
 *
 * "Beneath" is #root plus any portal opened before the popup — a menu over
 * the Usage panel, a select inside a dialog — that paints at or below its
 * z-index, so a toast stays above the Settings modal. Popups portal into
 * <body> in the order they open, and a portal opened from inside another
 * nests in its node, after the opener's backdrop and positioner. An empty-box
 * portal node cannot carry the mask for its fixed children, so the walk
 * follows the nesting and the mask goes on what each node paints
 * (positioners, backdrops, viewports), only on those a hole actually touches.
 *
 * The new-agent draft is the exception (fork-glass-new-agent-stage): its card
 * paints the portrait over the glass, and a hole would cut the picture away
 * too. A popup that opens wholly inside the card gets no hole; it is stamped
 * data-fork-glass-frost with the card's box relative to itself, and
 * theme.custom.glass.css lays the stage's baked frost under it, the way the
 * composer's pills carry it. An opaque Settings picture drawn instead
 * (BasicNewAgentBackdrop) is the same exception: a popup wholly inside one is
 * stamped data-fork-glass-over-picture and blurs the picture itself
 * (theme.custom.palettes.css).
 *
 * Masks exist only while a popup is open. With none open, all that runs is a
 * childList observer on <body> and on the portal containers, to notice one
 * mounting (Base UI mounts the container before rendering into it, so body
 * alone would see an empty div). Attribute and size observers attach only to
 * containers that hold an open popup.
 */

import { FORK_GLASS_PICTURE_OFF_ATTRIBUTE } from "./forkGlassNewAgentPicture";
import { FORK_PANEL_LIQUID_GLASS_ATTRIBUTE } from "./forkPanelLiquidGlass";
import { isForkSidebarLiquidGlassApplied } from "./forkSidebarVibrancy";

/** The root while a new agent's picture is switched off. */
const PICTURE_OFF = `[${FORK_GLASS_PICTURE_OFF_ATTRIBUTE}="off"]`;

/** Base UI's portal node, which nests a portal opened from inside it. */
const PORTAL_SELECTOR = "[data-base-ui-portal]";

/** A portal opened from a dialog or sheet, whose popups sit on that surface, not on the sidebar's
    glass or a draft's picture. theme.custom.css paints them solid through the same selector. A
    nested sheet or command dialog renders no backdrop, and a route modal's viewport has no slot. */
export const MODAL_CHILD_PORTAL_SELECTOR = `:is([data-slot$="dialog-backdrop"], [data-slot$="dialog-viewport"], [data-slot="sheet-viewport"]) ~ ${PORTAL_SELECTOR}`;
/** The theme editor is a solid dialog inside #root, so its popups carry its own attribute. */
export const NOT_OPENED_FROM_MODAL = `:not(${MODAL_CHILD_PORTAL_SELECTOR} *, [data-theme-editor-panel])`;

/** The Settings and Usage route modals (AppRouteModal). */
const ROUTE_MODAL_ARM = '[data-slot="dialog-popup"][data-app-modal]';

const POPUP_ARMS = [
  ':is([data-slot="menu-popup"], [data-slot="menu-sub-content"], [data-slot="popover-popup"], [data-slot="tooltip-popup"]).dropdown-glass',
  '[data-slot="select-popup"] > .dropdown-glass',
  '.dropdown-glass:has(> [data-slot="combobox-popup"])',
  // The thread details card, popover-presented where nothing is frosted: the
  // portaled wrapper carries data-fork-popup outside a new agent's draft, and
  // the root attribute stands in for it while the picture is switched off.
  `[data-thread-details-panel="popover"]:is([data-fork-popup], ${PICTURE_OFF} *) > [data-thread-details-card].dropdown-glass`,
];

/** The command palette and every other dialog, on dialog-glass. */
const DIALOG_ARM = '.dialog-glass[data-slot$="dialog-popup"]';

/** Where each primitive puts `dropdown-glass` — the arms of the popup rule. */
export const FORK_GLASS_POPUP_SELECTOR = [...POPUP_ARMS, DIALOG_ARM, ROUTE_MODAL_ARM].join(", ");

/** Sidebar mode also takes plain tooltips, so one over the docked sidebar wears its glass too. It
    leaves out dialogs, route modals and popups opened from a modal (all solid there); glass row
    hover cards stay matched so one over a native-glass Threads panel still stamps solid, while
    sidebar-side holes are skipped. */
const ROW_HOVER_CARD_ATTRIBUTE = "data-fork-row-hover-card";
const SIDEBAR_MODE_POPUP_SELECTOR = `:is(${[
  ...POPUP_ARMS,
  `[data-slot="tooltip-popup"]:not(.dropdown-glass):not([${ROW_HOVER_CARD_ATTRIBUTE}])`,
].join(", ")})${NOT_OPENED_FROM_MODAL}`;

/**
 * ChatView's root while its composer is a new-agent draft: the picture card's
 * host. Not while a desktop tab floats over it, when the card drops its
 * stacking context and with it the picture (theme.custom.glass.css), nor
 * while another background replaces the picture (forkGlassNewAgentPicture.ts).
 */
const DRAFT_CARD_SELECTOR = `:root:not(${PICTURE_OFF}) [data-chat-column-maximized-away]:has([data-chat-composer-overlay="true"][data-draft-hero]):not(:has([data-preview-mini-player] [data-browser-surface-slot]))`;

/** Each opaque Settings picture drawn in place of the portrait, one per draft that shows one. */
const OPAQUE_PICTURE_SELECTOR = `:root${PICTURE_OFF} [data-fork-opaque-backdrop]`;

/* Liquid Glass sits behind the docked sidebar and, on a new agent's draft, behind each popup the
   draft glass took (forkDraftLiquidGlass.ts). A popup over either is cut through to it ("glass");
   one reaching past the sidebar, or over a glass Threads panel (uncut, so its rows would show),
   paints the sidebar's colour. */
const SIDEBAR_GLASS_SELECTOR =
  '[data-slot="sidebar-wrapper"]:not([data-fork-sidebar-overlay="true"]) [data-slot="sidebar-container"][data-sidebar-version="v2"]';
const FORK_LIQUID_GLASS_POPUP_ATTRIBUTE = "data-fork-liquid-glass-popup";
/** Stamped by forkDraftLiquidGlass.ts on a popup it puts a native glass card behind. */
const DRAFT_GLASS_POPUP_ATTRIBUTE = "data-fork-draft-glass-popup";

/** Stamped on a popup that frosts over the draft card instead of cutting it. */
const FORK_GLASS_FROST_ATTRIBUTE = "data-fork-glass-frost";
/** Stamped instead over a draft showing another picture. */
const FORK_GLASS_OVER_PICTURE_ATTRIBUTE = "data-fork-glass-over-picture";

/** What a popup over a new agent's draft lands on, and the stamp that says so. */
type DraftStage = { readonly rect: Rect; readonly attribute: string };

/** The attributes Base UI moves on a popup's subtree when it closes or repositions. */
const POPUP_ATTRIBUTES = [
  "style",
  "hidden",
  "data-ending-style",
  "data-side",
  "data-align",
  DRAFT_GLASS_POPUP_ATTRIBUTE,
];

/**
 * Frames a popup must hold still before frame tracking stops. Tooltip and
 * popover positioners transition top/left/transform when they hop between
 * triggers; the one style write that starts the transition is the only
 * mutation it makes, so the hole follows the rest frame by frame.
 */
const SETTLED_FRAMES = 3;

/** Reaches past a lower surface's border box to the popup shadows around it. */
const SHADOW_REACH = 48;

const FROST_PROPERTIES = [
  "--fork-glass-frost-x",
  "--fork-glass-frost-y",
  "--fork-glass-frost-width",
  "--fork-glass-frost-height",
];

const MASK_PROPERTIES = [
  "mask-image",
  "mask-composite",
  "mask-position",
  "mask-size",
  "mask-repeat",
  "mask-clip",
];

type Rect = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type CutoutHole = Rect & {
  readonly radius: number;
  /** DOM order of the painted layer the popup lives in; higher opened later. */
  readonly layer: number;
  /** That layer's z-index. */
  readonly z: number;
};

/** Something that may paint under a popup: #root (layer -1) or a portal's painted layer. */
export type CutoutSurface<Key> = {
  readonly key: Key;
  readonly layer: number;
  readonly z: number;
  readonly rect: Rect;
};

/** What a body container paints, in DOM order, following portals nested inside it. */
function paintLayers(parent: Element): Array<HTMLElement> {
  return Array.from(parent.children).flatMap((child) => {
    if (!(child instanceof HTMLElement)) return [];
    if (child.matches(PORTAL_SELECTOR)) return paintLayers(child);
    return [child];
  });
}

/** A layer's z-index, or its first child's when it sets none (the anchored toast viewport). */
function paintZ(layer: HTMLElement): number {
  for (const node of [layer, layer.firstElementChild]) {
    const z = node === null ? Number.NaN : Number.parseInt(getComputedStyle(node).zIndex, 10);
    if (!Number.isNaN(z)) return z;
  }
  return 0;
}

export const round = (value: number) => Math.round(value * 2) / 2;

/**
 * Closing, in either element split: menu, popover, tooltip and dialog stamp
 * `data-ending-style` on the popup or an ancestor, combobox on the child the
 * matched wrapper holds. A closing popup gives its hole back at once and fades
 * over the content like a cross-fade, rather than fading over a hole.
 */
function isClosing(popup: HTMLElement): boolean {
  return (
    popup.closest("[data-ending-style]") !== null ||
    popup.querySelector(":scope > [data-ending-style]") !== null
  );
}

type MeasuredHole = Omit<CutoutHole, "z">;

function measure(popup: HTMLElement, layer: number): MeasuredHole | null {
  if (isClosing(popup)) return null;
  const rect = popup.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  const style = getComputedStyle(popup);
  if (style.visibility === "hidden") return null;
  return {
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
    radius: Number.parseFloat(style.borderTopLeftRadius) || 0,
    layer,
  };
}

function touches(rect: Rect, hole: Rect): boolean {
  return (
    rect.x - SHADOW_REACH < hole.x + hole.width &&
    rect.x + rect.width + SHADOW_REACH > hole.x &&
    rect.y - SHADOW_REACH < hole.y + hole.height &&
    rect.y + rect.height + SHADOW_REACH > hole.y
  );
}

/**
 * Which holes each surface carries: only popups opened after it (a higher
 * layer) that paint at or above it, and only those that reach it. Surfaces
 * that carry none are absent.
 */
export function planCutout<Key>(
  surfaces: ReadonlyArray<CutoutSurface<Key>>,
  holes: ReadonlyArray<CutoutHole>,
): Map<Key, Array<CutoutHole>> {
  const plan = new Map<Key, Array<CutoutHole>>();
  for (const surface of surfaces) {
    const cut = holes.filter(
      (hole) => hole.layer > surface.layer && hole.z >= surface.z && touches(surface.rect, hole),
    );
    if (cut.length > 0) plan.set(surface.key, cut);
  }
  return plan;
}

/**
 * A hole as its own small image, keyed on size and radius only. SVG clamps rx
 * and ry to each half separately, so an unclamped pill radius goes elliptical.
 */
export function roundedHoleImage(width: number, height: number, radius: number): string {
  const rx = round(Math.min(radius, width / 2, height / 2));
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${round(width)}' height='${round(height)}'><rect width='100%' height='100%' rx='${rx}'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/**
 * Where a popup over the draft card puts its frost: the card's box relative
 * to the popup's padding box, which its absolute frost layer is placed in.
 * Null when the popup reaches outside the card, where it cuts a hole instead.
 */
export function frostPlacement(
  popup: Rect & { readonly borderLeft: number; readonly borderTop: number },
  card: Rect,
): Record<string, string> | null {
  const inside =
    popup.x >= card.x &&
    popup.y >= card.y &&
    popup.x + popup.width <= card.x + card.width &&
    popup.y + popup.height <= card.y + card.height;
  if (!inside) return null;
  return {
    "--fork-glass-frost-x": `${round(card.x - popup.x - popup.borderLeft)}px`,
    "--fork-glass-frost-y": `${round(card.y - popup.y - popup.borderTop)}px`,
    "--fork-glass-frost-width": `${round(card.width)}px`,
    "--fork-glass-frost-height": `${round(card.height)}px`,
  };
}

/** Every opaque picture's box, then the draft card's (the chat view inset by its own inset). */
function draftStages(appRoot: HTMLElement): Array<DraftStage> {
  const stages = Array.from(appRoot.querySelectorAll(OPAQUE_PICTURE_SELECTOR), (picture) => {
    const rect = picture.getBoundingClientRect();
    return {
      rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      attribute: FORK_GLASS_OVER_PICTURE_ATTRIBUTE,
    };
  });
  const card = draftCard(appRoot);
  return card === null ? stages : [...stages, card];
}

function draftCard(appRoot: HTMLElement): DraftStage | null {
  const view = appRoot.querySelector<HTMLElement>(DRAFT_CARD_SELECTOR);
  if (view === null) return null;
  const style = getComputedStyle(view);
  const inset = Number.parseFloat(style.getPropertyValue("--fork-glass-card-inset")) || 0;
  // A docked sidebar brings the card's left side closer
  // (theme.custom.glass-stage.css).
  const left = Number.parseFloat(style.getPropertyValue("--fork-glass-card-inset-left")) || 0;
  const rect = view.getBoundingClientRect();
  return {
    rect: {
      x: rect.left + left,
      y: rect.top + inset,
      width: rect.width - left - inset,
      height: rect.height - inset * 2,
    },
    attribute: FORK_GLASS_FROST_ATTRIBUTE,
  };
}

/**
 * The mask a surface wears: a solid layer the size of the viewport with every
 * hole subtracted, the holes unioned beneath it. Each hole is a separate
 * layer placed by mask-position, so a popup that moves changes positions only
 * and never mints a new image to decode. no-clip keeps a lower popup's shadow,
 * which sits outside its border box.
 */
export function cutoutMaskStyle(
  surface: Rect,
  holes: ReadonlyArray<CutoutHole>,
  viewport: { readonly width: number; readonly height: number },
): Record<string, string> {
  const at = (x: number, y: number) => `${round(x - surface.x)}px ${round(y - surface.y)}px`;
  return {
    "mask-image": [
      "linear-gradient(#000, #000)",
      ...holes.map((hole) => roundedHoleImage(hole.width, hole.height, hole.radius)),
    ].join(", "),
    "mask-composite": ["subtract", ...holes.map(() => "add")].join(", "),
    "mask-position": [at(0, 0), ...holes.map((hole) => at(hole.x, hole.y))].join(", "),
    "mask-size": [
      `${viewport.width}px ${viewport.height}px`,
      ...holes.map((hole) => `${round(hole.width)}px ${round(hole.height)}px`),
    ].join(", "),
    "mask-repeat": "no-repeat",
    "mask-clip": "no-clip",
  };
}

function sidebarGlassRect(appRoot: HTMLElement): Rect | null {
  const sidebar = appRoot.querySelector(SIDEBAR_GLASS_SELECTOR);
  if (sidebar === null) return null;
  const rect = sidebar.getBoundingClientRect();
  return rect.width < 1
    ? null
    : { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

/** A docked Threads panel once its native glass is behind it. */
function panelGlassRect(appRoot: HTMLElement): Rect | null {
  const panel = appRoot.querySelector(`[${FORK_PANEL_LIQUID_GLASS_ATTRIBUTE}]`);
  if (panel === null) return null;
  const rect = panel.getBoundingClientRect();
  return rect.width < 1
    ? null
    : { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

function within(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** "window": the whole window is glass, and popups cut through to it. "sidebar": the Glass palette
    without it, where popups over the docked sidebar are cut or stamped while its Liquid Glass is
    on. */
type CutoutMode = "window" | "sidebar";

function startCutout(body: HTMLElement, appRoot: HTMLElement, mode: CutoutMode): () => void {
  const popupSelector =
    mode === "sidebar" ? SIDEBAR_MODE_POPUP_SELECTOR : FORK_GLASS_POPUP_SELECTOR;
  /** Element → the mask it carries, as written, so unchanged frames write nothing. */
  const masked = new Map<HTMLElement, string>();
  /** Popup → the frost placement it carries, as written. */
  const frosted = new Map<HTMLElement, string>();
  /** Set by frost() during one apply(). */
  let frostChanged = false;
  let containers: Array<Element> = [];
  let popups: Array<HTMLElement> = [];
  let layers: Array<HTMLElement> = [];
  /** Each open popup with the index of the layer it lives in. */
  let placed: Array<{ readonly popup: HTMLElement; readonly layer: number }> = [];
  let frame = 0;
  let stillFrames = 0;

  const clearMask = (element: HTMLElement) => {
    for (const property of MASK_PROPERTIES) element.style.removeProperty(property);
  };

  const clearFrost = (popup: HTMLElement) => {
    popup.removeAttribute(FORK_GLASS_FROST_ATTRIBUTE);
    popup.removeAttribute(FORK_GLASS_OVER_PICTURE_ATTRIBUTE);
    for (const property of FROST_PROPERTIES) popup.style.removeProperty(property);
  };

  /**
   * Frosts the popup if it sits inside the draft card; true if it does. A
   * closing popup keeps whatever it had, so it fades out on the same frost.
   */
  const frost = (popup: HTMLElement, hole: Rect, stages: Array<DraftStage>): boolean => {
    const box = { ...hole, borderLeft: popup.clientLeft, borderTop: popup.clientTop };
    let stage: DraftStage | null = null;
    let placement: Record<string, string> | null = null;
    for (const candidate of stages) {
      placement = frostPlacement(box, candidate.rect);
      if (placement !== null) {
        stage = candidate;
        break;
      }
    }
    if (stage === null || placement === null) {
      if (frosted.delete(popup)) {
        clearFrost(popup);
        frostChanged = true;
      }
      return false;
    }
    const written = [stage.attribute, ...Object.values(placement)].join("|");
    if (frosted.get(popup) !== written) {
      if (frosted.has(popup)) clearFrost(popup);
      frosted.set(popup, written);
      popup.setAttribute(stage.attribute, "");
      for (const [property, value] of Object.entries(placement)) {
        popup.style.setProperty(property, value);
      }
      frostChanged = true;
    }
    return true;
  };

  /** Writes every mask for the current popups; true if anything changed. */
  const apply = (): boolean => {
    frostChanged = false;
    for (const popup of frosted.keys()) {
      if (!popup.isConnected) frosted.delete(popup);
    }
    if (placed.length === 0 && masked.size === 0) return false;
    const measuredHoles: Array<MeasuredHole> = [];
    if (placed.length > 0) {
      let stages: Array<DraftStage> | undefined;
      const sidebar =
        mode === "sidebar" && isForkSidebarLiquidGlassApplied() ? sidebarGlassRect(appRoot) : null;
      const panel = mode === "sidebar" ? panelGlassRect(appRoot) : null;
      for (const { popup, layer } of placed) {
        const hole = measure(popup, layer);
        // A closing popup keeps its stamp and gives its hole back, as in window mode.
        if (hole === null) continue;
        if (mode === "sidebar") {
          const isRowHoverCard = popup.hasAttribute(ROW_HOVER_CARD_ATTRIBUTE);
          const stamp = popup.hasAttribute(DRAFT_GLASS_POPUP_ATTRIBUTE)
            ? "glass"
            : !isRowHoverCard && sidebar !== null && within(hole, sidebar)
              ? "glass"
              : (!isRowHoverCard && sidebar !== null && overlaps(hole, sidebar)) ||
                  (panel !== null && overlaps(hole, panel))
                ? "solid"
                : null;
          if (popup.getAttribute(FORK_LIQUID_GLASS_POPUP_ATTRIBUTE) !== stamp) {
            if (stamp === null) popup.removeAttribute(FORK_LIQUID_GLASS_POPUP_ATTRIBUTE);
            else popup.setAttribute(FORK_LIQUID_GLASS_POPUP_ATTRIBUTE, stamp);
            frostChanged = true;
          }
          if (stamp === "glass") measuredHoles.push(hole);
          continue;
        }
        stages ??= draftStages(appRoot);
        // The frost layer paints only on dropdown-glass (theme.custom.glass.css).
        const frosts = popup.matches(`.dropdown-glass${NOT_OPENED_FROM_MODAL}`);
        if (!frost(popup, hole, frosts ? stages : [])) measuredHoles.push(hole);
      }
    }

    const surfaces: Array<CutoutSurface<HTMLElement>> = [];
    const holes: Array<CutoutHole> = [];
    if (measuredHoles.length > 0) {
      const zs = layers.map(paintZ);
      for (const hole of measuredHoles) {
        holes.push({ ...hole, z: zs[hole.layer] ?? 0 });
      }
      const toRect = (element: Element): Rect => {
        const rect = element.getBoundingClientRect();
        return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
      };
      surfaces.push({ key: appRoot, layer: -1, z: 0, rect: toRect(appRoot) });
      layers.forEach((element, layer) =>
        surfaces.push({ key: element, layer, z: zs[layer] ?? 0, rect: toRect(element) }),
      );
    }
    const plan = planCutout(surfaces, holes);

    const viewport = {
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight,
    };
    let changed = frostChanged;
    for (const surface of surfaces) {
      const cut = plan.get(surface.key);
      if (cut === undefined) continue;
      const style = cutoutMaskStyle(surface.rect, cut, viewport);
      const written = Object.values(style).join("|");
      if (masked.get(surface.key) === written) continue;
      masked.set(surface.key, written);
      for (const [property, value] of Object.entries(style)) {
        surface.key.style.setProperty(property, value);
      }
      changed = true;
    }
    for (const element of masked.keys()) {
      if (plan.has(element)) continue;
      masked.delete(element);
      clearMask(element);
      changed = true;
    }
    return changed;
  };

  const structure = new MutationObserver(() => refresh());
  const moves = new MutationObserver(() => refresh());
  const sizes = new ResizeObserver(() => refresh());
  let resizeFrame = 0;

  const sameElements = (a: ReadonlyArray<Element>, b: ReadonlyArray<Element>) =>
    a.length === b.length && a.every((element, index) => element === b[index]);

  // Re-observes rather than accumulating, so a portal that unmounts is dropped.
  const rewatchContainers = (next: Array<Element>) => {
    containers = next;
    structure.disconnect();
    structure.observe(body, { childList: true });
    for (const container of containers) {
      structure.observe(container, { childList: true, subtree: true });
    }
  };

  const rewatchPopups = (next: Array<HTMLElement>) => {
    popups = next;
    moves.disconnect();
    sizes.disconnect();
    const observedContainers = new Set<Element>();
    for (const popup of popups) {
      const container = containers.find((candidate) => candidate.contains(popup));
      if (container !== undefined && !observedContainers.has(container)) {
        observedContainers.add(container);
        moves.observe(container, {
          subtree: true,
          attributes: true,
          attributeFilter: POPUP_ATTRIBUTES,
        });
      }
      sizes.observe(popup);
    }
    // The panel's glass can land or leave under an open, settled popup.
    if (mode === "sidebar" && popups.length > 0) {
      moves.observe(appRoot, {
        subtree: true,
        attributes: true,
        attributeFilter: [FORK_PANEL_LIQUID_GLASS_ATTRIBUTE],
      });
    }
  };

  const applyGuarded = (): boolean => {
    const changed = apply();
    // Discard the popup attribute records our own writes queued so `moves` never re-triggers. `structure`
    // sees only child lists, which apply() never touches, so its records are always real.
    moves.takeRecords();
    return changed;
  };

  // Follows popups frame by frame only while they move, then stops.
  const track = () => {
    frame = 0;
    stillFrames = applyGuarded() ? 0 : stillFrames + 1;
    if (popups.length > 0 && stillFrames < SETTLED_FRAMES) frame = requestAnimationFrame(track);
  };

  // Runs in the observer callbacks, before paint, so a hole lands in the same
  // frame as the popup that needs it.
  function refresh() {
    const nextContainers = Array.from(body.children).filter((child) => child !== appRoot);
    if (!sameElements(containers, nextContainers)) rewatchContainers(nextContainers);
    layers = containers.flatMap(paintLayers);
    placed = layers.flatMap((element, layer) =>
      Array.from(element.querySelectorAll<HTMLElement>(popupSelector), (popup) => ({
        popup,
        layer,
      })),
    );
    const nextPopups = placed.map(({ popup }) => popup);
    if (!sameElements(popups, nextPopups)) rewatchPopups(nextPopups);
    stillFrames = 0;
    applyGuarded();
    if (popups.length > 0 && frame === 0) frame = requestAnimationFrame(track);
  }

  const onResize = () => {
    if (resizeFrame !== 0) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      refresh();
    });
  };

  window.addEventListener("resize", onResize);
  rewatchContainers(Array.from(body.children).filter((child) => child !== appRoot));
  refresh();

  return () => {
    structure.disconnect();
    moves.disconnect();
    sizes.disconnect();
    if (resizeFrame !== 0) cancelAnimationFrame(resizeFrame);
    window.removeEventListener("resize", onResize);
    if (frame !== 0) cancelAnimationFrame(frame);
    for (const element of masked.keys()) clearMask(element);
    masked.clear();
    for (const popup of frosted.keys()) clearFrost(popup);
    frosted.clear();
    for (const popup of body.querySelectorAll(`[${FORK_LIQUID_GLASS_POPUP_ATTRIBUTE}]`)) {
      popup.removeAttribute(FORK_LIQUID_GLASS_POPUP_ATTRIBUTE);
    }
  };
}

let stop: (() => void) | null = null;
let running: CutoutMode | null = null;

/**
 * Called with where the glass is: the whole window, the docked sidebar alone, or nowhere.
 * Idempotent: a palette sync that leaves it where it was keeps the running cutout instead of
 * tearing it down.
 */
export function syncForkGlassPopupCutout(mode: CutoutMode | null): void {
  if (mode === running) return;
  stop?.();
  stop = null;
  running = null;
  if (mode === null || typeof document === "undefined") return;
  const appRoot = document.getElementById("root");
  if (appRoot === null) return;
  stop = startCutout(document.body, appRoot, mode);
  running = mode;
}
