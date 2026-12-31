/**
 * The composer model menu's cascade: a short list of settings, each showing its value and opening
 * its choices in a side submenu — see `.fork/customizations.yaml#fork-model-picker`. On a narrow
 * screen, where nothing fits beside the menu, a setting's choices replace the list under a Back row.
 */
import type { KeybindingCommand } from "@t3tools/contracts/keybindings";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { T } from "gt-react";
import { type ReactNode, type Ref, useRef } from "react";

import { composerFloatingLayerProps } from "~/components/chat/composerEventScope";
import { MenuItem, MenuSub, MenuSubPopup, MenuSubTrigger } from "~/components/ui/menu";
import { useMediaQuery } from "~/hooks/useMediaQuery";

import { ChevronLeftIcon, ChevronRightIcon } from "./icons/lucide-hugeicons";
import { ROW_CLASS } from "./modelRowControl";

/** `shortcutAt`: when a shortcut opened it, so focus starts on its checked choice. */
export type MenuCascadeOpen = { readonly id: string; readonly shortcutAt?: number } | null;

export type MenuCascadeSection = {
  readonly id: string;
  readonly label: string;
  readonly value: ReactNode;
  readonly disabled?: boolean;
  /** The shortcut that opens the menu at this setting, while it has something to change. */
  readonly command?: KeybindingCommand;
  readonly popupClassName: string;
  /** On a narrow screen it is showing a list of its own, with its own way back. */
  readonly ownsBack?: boolean;
  /** `done` closes the choices and leaves the menu open, so another setting can follow. */
  readonly render: (done: () => void) => ReactNode;
};

export type MenuCascade = {
  /** The settings after Provider and Model. */
  readonly sections: ReadonlyArray<MenuCascadeSection>;
  readonly open: MenuCascadeOpen;
  /** `event`: the press or focus change that closed a submenu. */
  readonly onOpenChange: (open: MenuCascadeOpen, event?: Event) => void;
  readonly composerOwned: boolean;
  /** The model last picked on a provider, which choosing that provider brings back. */
  readonly lastUsedModel?: ((instanceId: ProviderInstanceId) => string | undefined) | undefined;
};

/** Marks the trigger the model shortcut presses, as composerEventScope's marks do for the others. */
export function markOpenToModel(trigger: HTMLElement): void {
  trigger.dataset.openToModel = "true";
}

/** Reads and clears that mark. */
export function takeOpenToModel(trigger: HTMLElement | null): boolean {
  if (!trigger?.dataset.openToModel) return false;
  delete trigger.dataset.openToModel;
  return true;
}

export function useIsCascadeNarrow() {
  return useMediaQuery("max-sm");
}

/** Lines a submenu's first row up with the row that opened it: the popup's border and padding. */
const FIRST_ROW_OFFSET = -5;

export function CascadeSubmenu(props: {
  open: boolean;
  onOpenChange: (open: boolean, event: Event) => void;
  trigger: ReactNode;
  popupClassName: string;
  composerOwned: boolean;
  takesFocus?: boolean;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  // The composer's menu stands on its trigger, so a submenu too tall for its row rises rather than
  // hang below the menu and over the composer.
  const offsetOnComposer = ({ positioner }: { positioner: { height: number } }) => {
    const menu = row.current?.closest('[data-slot="menu-popup"], [data-slot="menu-sub-content"]');
    if (!row.current || !menu) return FIRST_ROW_OFFSET;
    const { bottom } = menu.getBoundingClientRect();
    // Its scroller, no taller than the space above the menu's bottom edge.
    const scroller = body.current?.parentElement;
    if (scroller) scroller.style.maxHeight = `${Math.floor(bottom) - 8}px`;
    const room = bottom - row.current.getBoundingClientRect().top;
    return Math.min(FIRST_ROW_OFFSET, room - positioner.height);
  };
  return (
    <MenuSub
      open={props.open}
      onOpenChange={(open, details) => props.onOpenChange(open, details.event)}
    >
      <MenuSubTrigger ref={row} className={ROW_CLASS}>
        {props.trigger}
      </MenuSubTrigger>
      <MenuSubPopup
        {...(props.composerOwned
          ? {
              ...composerFloatingLayerProps,
              side: "inline-start" as const,
              alignOffset: offsetOnComposer,
            }
          : {})}
        className={props.popupClassName}
        data-model-picker-content="true"
        // One a shortcut opened would send focus back to the composer, out of the open menu. A pick has
        // dropped its focus to the page by now; one the pointer left for another row gave it to that.
        finalFocus={() => {
          const active = body.current?.ownerDocument.activeElement;
          return active === body.current?.ownerDocument.body ||
            body.current?.contains(active ?? null)
            ? row.current
            : false;
        }}
        {...(props.takesFocus
          ? {
              initialFocus: () =>
                body.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? true,
            }
          : {})}
      >
        <div ref={body} data-fork-model-picker="section">
          {props.children}
        </div>
      </MenuSubPopup>
    </MenuSub>
  );
}

/** Calls `render` only while its popup is mounted, so closed settings cost nothing. */
function SectionBody(props: { section: MenuCascadeSection; onDone: () => void }) {
  return props.section.render(props.onDone);
}

function SectionLabel({ section }: { section: MenuCascadeSection }) {
  return (
    <>
      <span className="shrink-0">{section.label}</span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5 text-muted-foreground">
        {typeof section.value === "string" ? (
          <span className="truncate">{section.value}</span>
        ) : (
          section.value
        )}
      </span>
    </>
  );
}

/** Leaves a drilled-in list for the one before it. */
export function CascadeBackItem(props: { ref?: Ref<HTMLDivElement>; onClick: () => void }) {
  return (
    <MenuItem {...props} closeOnClick={false} tone="muted" className={ROW_CLASS}>
      <ChevronLeftIcon aria-hidden />
      <T>Back</T>
    </MenuItem>
  );
}

export function ModelMenuCascade({ sections, open, onOpenChange, composerOwned }: MenuCascade) {
  const narrow = useIsCascadeNarrow();
  const page = narrow ? sections.find((section) => section.id === open?.id) : undefined;
  const close = () => onOpenChange(null);

  if (page) {
    return (
      <>
        {page.ownsBack ? null : <CascadeBackItem onClick={close} />}
        <SectionBody section={page} onDone={close} />
      </>
    );
  }
  return sections.map((section) =>
    section.disabled || narrow ? (
      <MenuItem
        key={section.id}
        disabled={section.disabled}
        closeOnClick={false}
        className={ROW_CLASS}
        onClick={() => onOpenChange({ id: section.id })}
      >
        <SectionLabel section={section} />
        {section.disabled ? null : <ChevronRightIcon aria-hidden className="-me-0.5" />}
      </MenuItem>
    ) : (
      <CascadeSubmenu
        key={section.id}
        open={open?.id === section.id}
        onOpenChange={(next, event) => {
          if (next) {
            // A row opens a beat after the pointer reaches it, by when a shortcut may have moved on.
            if (event.timeStamp < (open?.shortcutAt ?? 0)) return;
            onOpenChange({ id: section.id });
          } else if (open?.id === section.id) onOpenChange(null, event);
        }}
        trigger={<SectionLabel section={section} />}
        popupClassName={section.popupClassName}
        composerOwned={composerOwned}
        takesFocus={open?.id === section.id && open.shortcutAt !== undefined}
      >
        <SectionBody section={section} onDone={close} />
      </CascadeSubmenu>
    ),
  );
}
