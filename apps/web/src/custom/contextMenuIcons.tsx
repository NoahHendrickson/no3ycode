/** The app's icons for the in-page context menu, which builds plain DOM — see
    `.fork/customizations.yaml#fork-popup-surface`. */
import { createPortal, flushSync } from "react-dom";
// oxlint-disable-next-line t3code/require-disposable-render -- the app's own root, not a test's
import { createRoot } from "react-dom/client";

import {
  ArchiveIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  ClockIcon,
  CodeIcon,
  CopyIcon,
  FolderIcon,
  FolderPlusIcon,
  FolderTreeIcon,
  GitBranchIcon,
  HashIcon,
  ListTreeIcon,
  type LucideIcon,
  MailOpenIcon,
  MessageSquareIcon,
  MessageSquarePlusIcon,
  MessageSquareTextIcon,
  MonitorUpIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  RefreshCwIcon,
  SettingsIcon,
  SquareArrowDownLeftIcon,
  SquareArrowOutUpRightIcon,
  TextSearchIcon,
  TimerIcon,
  Trash2Icon,
  UngroupIcon,
  UserPlusIcon,
} from "./icons/lucide-hugeicons";

const ICONS: Readonly<Record<string, LucideIcon>> = {
  archive: ArchiveIcon,
  check: CheckIcon,
  "chevron-right": ChevronRightIcon,
  "circle-check": CircleCheckIcon,
  clock: ClockIcon,
  code: CodeIcon,
  copy: CopyIcon,
  folder: FolderIcon,
  "folder-plus": FolderPlusIcon,
  "folder-tree": FolderTreeIcon,
  "git-branch": GitBranchIcon,
  hash: HashIcon,
  "list-tree": ListTreeIcon,
  "mail-open": MailOpenIcon,
  "message-square": MessageSquareIcon,
  "message-square-plus": MessageSquarePlusIcon,
  "message-square-text": MessageSquareTextIcon,
  "monitor-up": MonitorUpIcon,
  pencil: PencilIcon,
  pin: PinIcon,
  "pin-off": PinOffIcon,
  "refresh-cw": RefreshCwIcon,
  settings: SettingsIcon,
  "square-arrow-down-left": SquareArrowDownLeftIcon,
  "square-arrow-out-up-right": SquareArrowOutUpRightIcon,
  "text-search": TextSearchIcon,
  timer: TimerIcon,
  trash: Trash2Icon,
  ungroup: UngroupIcon,
  "user-plus": UserPlusIcon,
};

export interface ContextMenuIconSlot {
  readonly host: HTMLElement;
  readonly name: string;
  readonly className: string;
}

export function hasContextMenuIcon(name: string): boolean {
  return Object.hasOwn(ICONS, name);
}

let rootCount = 0;

/** Draws each icon into its host at once, and returns how to let them go. */
export function renderContextMenuIcons(slots: ReadonlyArray<ContextMenuIconSlot>): () => void {
  if (slots.length === 0) return () => {};
  // Filled glyphs name their masks with useId, which repeats across roots without a prefix.
  const root = createRoot(document.createElement("div"), {
    identifierPrefix: `context-menu-${++rootCount}-`,
  });
  flushSync(() =>
    root.render(
      slots.map(({ host, name, className }, index) => {
        const Icon = ICONS[name];
        return Icon
          ? createPortal(<Icon aria-hidden="true" className={className} />, host, String(index))
          : null;
      }),
    ),
  );
  // A React effect can close the menu, and React refuses to unmount a root while it commits.
  return () => queueMicrotask(() => root.unmount());
}
