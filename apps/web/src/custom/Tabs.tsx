/**
 * The fork's tabs: a track in the sidebar's control surface with the chosen tab raised.
 * IconTab holds one glyph, square or wide; Tab sizes to its word.
 * Both glide between choices through SegmentedTabs. Basic draws them to Figma t3-fork 740:1163
 * (theme.custom.basic.css); the other themes keep their own dressing.
 */
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";

import { SegmentedMenuTab, SegmentedMenuTabs, SegmentedTab, SegmentedTabs } from "./SegmentedTabs";

/** The strip's outer height: 28px at `sm`, 32px at `md`, 36px at `lg`. Tabs fill the track's
    inside, so a theme that insets its track (Basic, 2px) gets tabs that much smaller. */
export type TabsSize = "sm" | "md" | "lg";

const TRACK_HEIGHT = { sm: "h-7", md: "h-8", lg: "h-9" } as const satisfies Record<
  TabsSize,
  string
>;
const TRACK_SHAPE = "shrink-0 rounded-xl p-0";
const TRACK = `${TRACK_SHAPE} bg-sidebar-control-surface dark:bg-sidebar-control-surface`;
const TAB =
  "h-full rounded-xl border border-transparent text-sidebar-muted-foreground hover:text-sidebar-foreground data-pressed:border-sidebar-border data-pressed:bg-sidebar data-pressed:text-sidebar-foreground dark:data-pressed:bg-sidebar dark:data-pressed:text-sidebar-foreground";
const ICON_TAB = `aspect-square px-0 ${TAB}`;
/** A little wider than tall: 32 × 28 where the track is inset 2px at `md` (Basic, Flat Glass). */
const WIDE_ICON_TAB = `aspect-8/7 px-0 ${TAB}`;
const WORD_TAB = `px-3 ${TAB}`;

/** Set on the track, so every tab in a strip matches. `track="none"` draws no track behind the
    tabs; the chosen one keeps its look (theme.custom.palettes.css). */
export function Tabs({
  className,
  size = "sm",
  track,
  ...props
}: ComponentProps<typeof SegmentedTabs> & {
  readonly size?: TabsSize;
  readonly track?: "none" | undefined;
}) {
  return (
    <SegmentedTabs
      {...props}
      data-fork-tabs-track={track}
      className={cn(track === "none" ? TRACK_SHAPE : TRACK, TRACK_HEIGHT[size], className)}
    />
  );
}

export function Tab({ className, ...props }: ComponentProps<typeof SegmentedTab>) {
  return <SegmentedTab data-fork-tab="word" {...props} className={cn(WORD_TAB, className)} />;
}

/** A glyph alone, so it needs the name a screen reader reads (and a tooltip for sighted users). */
export function IconTab({
  className,
  shape = "square",
  ...props
}: ComponentProps<typeof SegmentedTab> & {
  readonly "aria-label": string;
  readonly shape?: "square" | "wide";
}) {
  return (
    <SegmentedTab
      data-fork-tab="icon"
      {...props}
      className={cn(shape === "wide" ? WIDE_ICON_TAB : ICON_TAB, className)}
    />
  );
}

/** Icon tabs inside a menu (the Threads menu's Group by): its items join the menu's keyboard
    navigation. The shape is a square IconTab's at `sm`, with the pick cut from the menu's own surface
    and the track showing through its border; Basic draws every strip alike. */
export function MenuTabs({
  className,
  size = "sm",
  ...props
}: ComponentProps<typeof SegmentedMenuTabs> & { readonly size?: TabsSize }) {
  return <SegmentedMenuTabs {...props} className={cn(TRACK, TRACK_HEIGHT[size], className)} />;
}

export function MenuIconTab({
  className,
  ...props
}: ComponentProps<typeof SegmentedMenuTab> & { readonly "aria-label": string }) {
  return (
    <SegmentedMenuTab
      data-fork-tab="icon"
      {...props}
      className={cn(
        ICON_TAB,
        "data-highlighted:text-sidebar-foreground data-pressed:border-transparent data-pressed:bg-popover data-pressed:bg-clip-padding dark:data-pressed:bg-popover",
        className,
      )}
    />
  );
}
