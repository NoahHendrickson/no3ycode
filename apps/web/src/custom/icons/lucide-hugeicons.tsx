/**
 * fork: lucide-react -> Hugeicons (free, Stroke Rounded).
 *
 * `lucide-react` is aliased to this module in `apps/web/vite.config.ts` and
 * `apps/web/tsconfig.json`, so every upstream import site keeps saying
 * `from "lucide-react"` and renders Hugeicons instead: one additive file plus
 * two low-churn config edits, not a rewrite of every hot component.
 *
 * Each row names its policy: `stroke` never fills, `themed` follows the icon
 * style picked in Appearance (forkIconStyle.ts; unpicked, it fills under the
 * fork palettes), `styled` follows it too but fills under every theme until
 * one is picked. The free set
 * ships outlines only, so the fill is derived (hugeiconsFill.ts); a guard
 * checks that every `themed` and `styled` row can actually fill. A caller can pin
 * a glyph with `weight="stroke"` or `weight="fill"`; a pinned fill stays under
 * the Outline style, so pin one only where the fill means something (pinned).
 *
 * Adding an icon: if an upstream sync introduces a lucide import this module
 * does not export, the build fails naming that icon. Add a line to the table.
 *
 * Bundle cost, measured on the production web build (2026-11-18), Phosphor at
 * a8e56e60c9 against this table: the icon chunk went from 705,152 raw /
 * 152,733 gzip to 246,537 / 63,744, and all JS from 38,785,393 / 10,295,799
 * to 38,294,461 / 10,202,296. The namespace import tree-shakes (one module per
 * glyph, sideEffects: false). Re-measure if the icon count moves materially.
 *
 * See .fork/customizations.yaml#phosphor-duotone-icons (the id predates the
 * Hugeicons swap).
 */
import * as Hg from "@hugeicons/core-free-icons";
import type { FC, ReactElement, SVGProps } from "react";
import { createElement, useId } from "react";

import { type ForkIconFill, useForkIconFills } from "../forkIconStyle";
import { GLYPH_STROKE, glyphDrawing, type IconSvgElement } from "./hugeiconsFill";

/** A caller pins a glyph to its outline or its fill. */
export type IconWeight = "stroke" | "fill";

/**
 * Upstream assigns lucide icons into slots typed `React.FC<SVGProps<SVGSVGElement>>`
 * (see `~/components/Icons.tsx`), so the props stay assignable from plain SVG props under
 * `exactOptionalPropertyTypes`.
 */
type LucideCompatProps = SVGProps<SVGSVGElement> & {
  alt?: string | undefined;
  size?: string | number | undefined;
  weight?: IconWeight | undefined;
};

/**
 * Upstream writes `React.ComponentProps<typeof SomeIcon>` and annotates icon
 * slots as `LucideIcon`, so both names have to keep resolving.
 */
export type LucideIcon = FC<LucideCompatProps>;
export type LucideProps = LucideCompatProps;

/**
 * lucide's `icons` record, left empty. Only upstream's
 * `lib/lucideIconByName.ts` reads it, and the fork shadows that module with a
 * lookup over this shim's `*Icon` exports, so this only keeps upstream's import
 * type-correct.
 */
export const icons: Record<string, LucideIcon> = {};

/** lucide also stamps the name re-kebabed from PascalCase, which glues a
 *  trailing digit on ("mouse-pointer-2" → "lucide-mouse-pointer2"). */
function withPascalKebabClass(classes: string, lucideName: string): string {
  const pascalKebab = lucideName.replace(/-(\d)/g, "$1");
  return pascalKebab === lucideName ? classes : `${classes} lucide-${pascalKebab}`;
}

const draw = ([tag, attrs]: IconSvgElement[number]): ReactElement => createElement(tag, attrs);

function MaskedHugeGlyph({
  bodies,
  knockouts,
  holes,
  plain,
  size,
  alt,
  props,
}: {
  bodies: IconSvgElement;
  knockouts: IconSvgElement;
  holes: IconSvgElement;
  plain: IconSvgElement;
  size: LucideCompatProps["size"];
  alt: LucideCompatProps["alt"];
  props: Omit<LucideCompatProps, "weight" | "size" | "alt">;
}) {
  const maskId = `fork-icon-${useId().replace(/[^\w-]/g, "")}`;
  const mask = (suffix: string, content: IconSvgElement) => (
    <mask id={maskId + suffix} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
      {/* oxlint-disable-next-line shadcn/no-raw-colors -- mask luminance: white keeps the glyph */}
      <rect width="24" height="24" fill="white" stroke="none" />
      {content.map(draw)}
    </mask>
  );
  let body: ReactElement | ReactElement[] = bodies.map(draw);
  if (holes.length > 0) body = <g mask={`url(#${maskId}-h)`}>{body}</g>;
  if (knockouts.length > 0) body = <g mask={`url(#${maskId}-k)`}>{body}</g>;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size ?? "1em"}
      height={size ?? "1em"}
      viewBox="0 0 24 24"
      fill="none"
      {...GLYPH_STROKE}
      {...props}
    >
      {alt ? <title>{alt}</title> : null}
      <defs>
        {knockouts.length > 0 ? mask("-k", knockouts) : null}
        {holes.length > 0 ? mask("-h", holes) : null}
      </defs>
      {body}
      {plain.map(draw)}
    </svg>
  );
}

/** One Hugeicons glyph, stroked or filled. The stroke is set on the <svg>, so a caller's
    stroke props reach every part. */
export function HugeGlyph({
  data,
  filled,
  size,
  alt,
  ...props
}: Omit<LucideCompatProps, "weight"> & { data: IconSvgElement; filled: boolean }) {
  const { bodies, knockouts, holes, plain } = glyphDrawing(data, filled);
  if (knockouts.length > 0 || holes.length > 0) {
    return (
      <MaskedHugeGlyph
        bodies={bodies}
        knockouts={knockouts}
        holes={holes}
        plain={plain}
        size={size}
        alt={alt}
        props={props}
      />
    );
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size ?? "1em"}
      height={size ?? "1em"}
      viewBox="0 0 24 24"
      fill="none"
      {...GLYPH_STROKE}
      {...props}
    >
      {alt ? <title>{alt}</title> : null}
      {bodies.map(draw)}
      {plain.map(draw)}
    </svg>
  );
}

/**
 * One table row: the glyph under lucide's name and the row's fill policy, which a caller's
 * `weight` overrides. `lucideName` reproduces the `lucide lucide-<name>` classes lucide stamps
 * on every icon; theme.custom.css reads them, and upstream tests assert them to identify which
 * icon rendered (e.g. `lucide-x` in MessagesTimeline.test.tsx). Names are the lucide export
 * kebab-cased. A lucide alias re-exports its canonical row, so a glyph can't drift between names.
 * @param filledData Drawn as is for the filled weight, instead of a fill derived from `data`.
 */
function icon(
  lucideName: string,
  data: IconSvgElement,
  policy: ForkIconFill,
  filledData?: IconSvgElement,
): LucideIcon {
  const lucideClasses = withPascalKebabClass(`lucide lucide-${lucideName}`, lucideName);
  const Wrapped: LucideIcon =
    policy !== "stroke"
      ? ({ weight, className, ...props }) => {
          const fills = useForkIconFills(policy);
          const filled = weight ? weight === "fill" : fills;
          return (
            <HugeGlyph
              {...props}
              data={filled && filledData ? filledData : data}
              filled={filled && !filledData}
              className={className ? `${lucideClasses} ${className}` : lucideClasses}
            />
          );
        }
      : ({ weight, className, ...props }) => {
          const filled = weight === "fill";
          return (
            <HugeGlyph
              {...props}
              data={filled && filledData ? filledData : data}
              filled={filled && !filledData}
              className={className ? `${lucideClasses} ${className}` : lucideClasses}
            />
          );
        };
  Wrapped.displayName = `Hugeicon(${lucideName})`;
  return Wrapped;
}

// Hugeicons Progress03 with its half pulled in from r=7.5 to 6.5: at 11px the antialiased ring
// reads thicker than its 1.5 units, so the gap needs more room to look as wide as the ring.
const CircleHalfInset: IconSvgElement = [
  [
    "circle",
    { cx: "12", cy: "12", r: "10", stroke: "currentColor", strokeWidth: "1.5", key: "ring" },
  ],
  ["path", { d: "M12 5.5a6.5 6.5 0 0 1 0 13z", fill: "currentColor", key: "half" }],
];

export const ChevronDownIcon = icon("chevron-down", Hg.ChevronDownIcon, "stroke");
export const ChevronDown = ChevronDownIcon;
export const ChevronUpIcon = icon("chevron-up", Hg.ChevronUpIcon, "stroke");
export const ChevronLeftIcon = icon("chevron-left", Hg.ChevronLeftIcon, "stroke");
export const ChevronRightIcon = icon("chevron-right", Hg.ChevronRightIcon, "stroke");
export const ChevronRight = ChevronRightIcon;
export const ChevronsUpDownIcon = icon("chevrons-up-down", Hg.UnfoldMoreIcon, "stroke");
export const ChevronsDownUpIcon = icon("chevrons-down-up", Hg.ChevronsDownUpIcon, "stroke");
export const ChevronsLeftRightEllipsisIcon = icon(
  "chevrons-left-right-ellipsis",
  Hg.ChevronsLeftRightEllipsisIcon,
  "stroke",
);
export const XIcon = icon("x", Hg.XIcon, "stroke");
export const X = XIcon;
export const CircleXIcon = icon("circle-x", Hg.CircleXIcon, "themed");
export const BanIcon = icon("ban", Hg.BanIcon, "stroke");
export const CheckIcon = icon("check", Hg.CheckIcon, "stroke");
export const Check = CheckIcon;
export const CircleCheckIcon = icon("circle-check", Hg.CircleCheckIcon, "themed");
export const CircleIcon = icon("circle", Hg.CircleIcon, "themed");
export const CircleDashedIcon = icon("circle-dashed", Hg.CircleDashedIcon, "stroke");
export const CircleDotIcon = icon("circle-dot", Hg.CircleDotIcon, "themed");
export const CheckCircle2Icon = icon("check-circle-2", Hg.CircleCheckIcon, "themed");
export const PinIcon = icon("pin", Hg.Pin02Icon, "themed");
export const PinOffIcon = icon("pin-off", Hg.PinOffIcon, "stroke");
export const PlusIcon = icon("plus", Hg.PlusIcon, "stroke");
// lucide renamed PlusCircle -> CirclePlus; both names still resolve there, so
// both are exported here.
export const CirclePlusIcon = icon("circle-plus", Hg.CirclePlusIcon, "themed");
export const PlusCircleIcon = icon("plus-circle", Hg.CirclePlusIcon, "themed");
export const Plus = PlusIcon;
export const MinusIcon = icon("minus", Hg.MinusIcon, "stroke");
export const Minus = MinusIcon;
export const ArrowUpIcon = icon("arrow-up", Hg.ArrowUp02Icon, "stroke");
export const ArrowDownIcon = icon("arrow-down", Hg.ArrowDown02Icon, "stroke");
export const ArrowLeftIcon = icon("arrow-left", Hg.ArrowLeft02Icon, "stroke");
export const ArrowLeft = ArrowLeftIcon;
export const ArrowRightIcon = icon("arrow-right", Hg.ArrowRight02Icon, "stroke");
export const ArrowRight = ArrowRightIcon;
export const ArrowUpDownIcon = icon("arrow-up-down", Hg.ArrowUpDownIcon, "stroke");
export const ArrowDownUpIcon = icon("arrow-down-up", Hg.ArrowUpDownIcon, "stroke");
export const ArrowUpRightIcon = icon("arrow-up-right", Hg.ArrowUpRightIcon, "stroke");
export const ArrowUpRight = ArrowUpRightIcon;
export const ArrowDown01Icon = icon("arrow-down-01", Hg.SortingOneNineIcon, "stroke");
export const ArrowDown01 = ArrowDown01Icon;
export const ArrowUpCircleIcon = icon("arrow-up-circle", Hg.CircleArrowUpIcon, "themed");
export const CornerLeftUpIcon = icon("corner-left-up", Hg.CornerLeftUpIcon, "stroke");
export const Undo2Icon = icon("undo-2", Hg.Undo02Icon, "stroke");
export const Redo2Icon = icon("redo-2", Hg.Redo02Icon, "stroke");
export const CornerDownLeftIcon = icon("corner-down-left", Hg.CornerDownLeftIcon, "stroke");
export const CornerUpRightIcon = icon("corner-up-right", Hg.CornerUpRightIcon, "stroke");
export const MoveUpRightIcon = icon("move-up-right", Hg.ArrowMoveUpRightIcon, "stroke");
export const ArrowUpLeftIcon = icon("arrow-up-left", Hg.ArrowUpLeftIcon, "stroke");
export const ArrowRightLeftIcon = icon("arrow-right-left", Hg.ArrowLeftRightIcon, "stroke");
export const CodeXmlIcon = icon("code-xml", Hg.CodeXmlIcon, "stroke");
export const CodeIcon = icon("code", Hg.CodeIcon, "stroke");
export const GitForkIcon = icon("git-fork", Hg.GitForkIcon, "stroke");
export const MessagesSquareIcon = icon("messages-square", Hg.MessagesSquareIcon, "themed");
export const Clock3Icon = icon("clock-3", Hg.Clock01Icon, "stroke");
export const CalendarClockIcon = icon("calendar-clock", Hg.CalendarClockIcon, "themed");
export const GripVerticalIcon = icon("grip-vertical", Hg.GripVerticalIcon, "stroke");
export const ListOrderedIcon = icon("list-ordered", Hg.ListOrderedIcon, "stroke");
export const SquareMenuIcon = icon("square-menu", Hg.MenuSquareIcon, "stroke");
export const UnplugIcon = icon("unplug", Hg.UnplugIcon, "stroke");
export const RouteIcon = icon("route", Hg.RouteIcon, "stroke");
export const RotateCcwIcon = icon("rotate-ccw", Hg.RotateCcwIcon, "stroke");
export const RotateCcw = RotateCcwIcon;
export const RotateCwIcon = icon("rotate-cw", Hg.RotateCwIcon, "stroke");
export const RotateCw = RotateCwIcon;
export const RefreshCwIcon = icon("refresh-cw", Hg.RefreshCwIcon, "stroke");
export const RefreshCw = RefreshCwIcon;
export const HistoryIcon = icon("history", Hg.HistoryIcon, "stroke");
export const History = HistoryIcon;
export const ClockIcon = icon("clock", Hg.ClockIcon, "themed");
export const TimerIcon = icon("timer", Hg.TimerIcon, "stroke");
export const HourglassIcon = icon("hourglass", Hg.HourglassIcon, "stroke");
export const AlarmClockIcon = icon("alarm-clock", Hg.AlarmClockIcon, "themed");
export const AlarmClockCheckIcon = icon("alarm-clock-check", Hg.AlarmClockCheckIcon, "themed");
export const AlarmClockCheck = AlarmClockCheckIcon;
export const AlarmClockOffIcon = icon("alarm-clock-off", Hg.AlarmClockOffIcon, "stroke");
export const TriangleAlertIcon = icon("triangle-alert", Hg.TriangleAlertIcon, "themed");
export const AlertTriangleIcon = icon("alert-triangle", Hg.TriangleAlertIcon, "themed");
export const CircleAlertIcon = icon("circle-alert", Hg.AlertCircleIcon, "themed");
export const OctagonAlertIcon = icon("octagon-alert", Hg.OctagonAlertIcon, "themed");
export const InfoIcon = icon("info", Hg.InfoIcon, "themed");
export const BugIcon = icon("bug", Hg.BugIcon, "themed");
export const LoaderIcon = icon("loader", Hg.LoaderIcon, "stroke");
export const LoaderCircleIcon = icon("loader-circle", Hg.LoaderCircleIcon, "stroke");
export const LoaderCircle = LoaderCircleIcon;
export const Loader2Icon = icon("loader-2", Hg.LoaderCircleIcon, "stroke");
export const FileIcon = icon("file", Hg.FileIcon, "themed");
export const Files = icon("files", Hg.FilesIcon, "themed");
export const FileDiff = icon("file-diff", Hg.FileDiffIcon, "stroke");
export const FileDiffIcon = FileDiff;
export const FileJsonIcon = icon("file-json", Hg.FileCodeIcon, "themed");
export const FileCode2Icon = icon("file-code-2", Hg.FileCodeIcon, "themed");
export const FileSearchIcon = icon("file-search", Hg.FileSearchIcon, "themed");
export const FolderSearchIcon = icon("folder-search", Hg.FolderSearchIcon, "stroke");
export const TextSearchIcon = icon("text-search", Hg.TextSearchIcon, "stroke");
export const ClipboardList = icon("clipboard-list", Hg.ClipboardListIcon, "stroke");
export const CopyIcon = icon("copy", Hg.Copy01Icon, "themed");
export const ArchiveIcon = icon("archive", Hg.ArchiveIcon, "themed");
export const ArchiveX = icon("archive-x", Hg.ArchiveArrowUpIcon, "themed");
export const Trash2Icon = icon("trash-2", Hg.Delete02Icon, "themed");
export const Trash2 = Trash2Icon;
export const FolderIcon = icon("folder", Hg.FolderIcon, "themed");
export const HashIcon = icon("hash", Hg.HashtagIcon, "stroke");
export const HeadphonesIcon = icon("headphones", Hg.HeadphonesIcon, "stroke");
export const FolderClosedIcon = icon("folder-closed", Hg.FolderClosedIcon, "themed");
export const FolderOpenIcon = icon("folder-open", Hg.FolderOpenIcon, "themed");
export const FolderXIcon = icon("folder-x", Hg.FolderXIcon, "stroke");
export const FolderPlusIcon = icon("folder-plus", Hg.FolderPlusIcon, "themed");
export const FoldersIcon = icon("folders", Hg.FoldersIcon, "themed");
export const FolderGitIcon = icon("folder-git", Hg.FolderGitIcon, "stroke");
export const FolderGit2Icon = icon("folder-git-2", Hg.FolderGit2Icon, "stroke");
export const FolderTree = icon("folder-tree", Hg.FolderTreeIcon, "themed");
export const GitBranchIcon = icon("git-branch", Hg.GitBranchIcon, "stroke");
export const GitBranchPlusIcon = icon("git-branch-plus", Hg.GitBranchPlusIcon, "stroke");
export const GitCommitIcon = icon("git-commit", Hg.GitCommitIcon, "themed");
export const GitCommitHorizontalIcon = icon(
  "git-commit-horizontal",
  Hg.GitCommitHorizontalIcon,
  "themed",
);
export const GitPullRequestIcon = icon("git-pull-request", Hg.GitPullRequestIcon, "stroke");
export const GitPullRequest = GitPullRequestIcon;
export const GitPullRequestClosedIcon = icon(
  "git-pull-request-closed",
  Hg.GitPullRequestClosedIcon,
  "stroke",
);
export const GitPullRequestDraftIcon = icon(
  "git-pull-request-draft",
  Hg.GitPullRequestDraftIcon,
  "stroke",
);
export const GitMergeIcon = icon("git-merge", Hg.GitMergeIcon, "stroke");
export const TerminalIcon = icon("terminal", Hg.TerminalIcon, "stroke");
export const TerminalSquare = icon("terminal-square", Hg.SquareTerminalIcon, "themed");
export const Code2 = icon("code-2", Hg.SourceCodeIcon, "stroke");
export const HammerIcon = icon("hammer", Hg.HammerIcon, "themed");
export const WrenchIcon = icon("wrench", Hg.WrenchIcon, "themed");
export const FlaskConicalIcon = icon("flask-conical", Hg.FlaskConicalIcon, "stroke");
export const ContainerIcon = icon("container", Hg.ContainerIcon, "themed");
export const ServerIcon = icon("server", Hg.ServerIcon, "themed");
export const CloudIcon = icon("cloud", Hg.CloudIcon, "stroke");
export const CloudUploadIcon = icon("cloud-upload", Hg.CloudUploadIcon, "stroke");
export const GlobeIcon = icon("globe", Hg.GlobeIcon, "themed");
export const Globe = GlobeIcon;
export const Globe2 = icon("globe-2", Hg.Globe02Icon, "themed");
export const Globe2Icon = Globe2;
export const WifiOffIcon = icon("wifi-off", Hg.WifiOffIcon, "stroke");
export const RadioTower = icon("radio-tower", Hg.RadioTowerIcon, "stroke");
export const QrCodeIcon = icon("qr-code", Hg.QrCodeIcon, "stroke");
export const KeyboardIcon = icon("keyboard", Hg.KeyboardIcon, "themed");
export const MonitorIcon = icon("monitor", Hg.MonitorIcon, "themed");
export const MonitorUpIcon = icon("monitor-up", Hg.MonitorUpIcon, "themed");
export const LaptopIcon = icon("laptop", Hg.LaptopIcon, "themed");
export const TabletIcon = icon("tablet", Hg.Tablet01Icon, "themed");
export const SmartphoneIcon = icon("smartphone", Hg.SmartphoneIcon, "themed");
export const MonitorSmartphoneIcon = icon("monitor-smartphone", Hg.MonitorSmartphoneIcon, "stroke");
export const ActivityIcon = icon("activity", Hg.ActivityIcon, "stroke");
// The rest of upstream's project icon picker, which offers its icons by lucide name.
export const BriefcaseIcon = icon("briefcase", Hg.Briefcase01Icon, "themed");
export const KanbanIcon = icon("kanban", Hg.KanbanIcon, "themed");
export const ClipboardListIcon = icon("clipboard-list", Hg.ClipboardListIcon, "stroke");
export const FlagIcon = icon("flag", Hg.Flag02Icon, "themed");
export const TrophyIcon = icon("trophy", Hg.TrophyIcon, "themed");
export const ChartLineIcon = icon("chart-line", Hg.ChartLineIcon, "stroke");
export const ChartPieIcon = icon("chart-pie", Hg.PieChartIcon, "themed");
export const MegaphoneIcon = icon("megaphone", Hg.MegaphoneIcon, "themed");
export const HandshakeIcon = icon("handshake", Hg.HandshakeIcon, "stroke");
export const PuzzleIcon = icon("puzzle", Hg.PuzzleIcon, "themed");
export const FileCodeIcon = icon("file-code", Hg.FileCodeIcon, "themed");
export const FilesIcon = icon("files", Hg.FilesIcon, "themed");
export const NotebookPenIcon = icon("notebook-pen", Hg.NotebookPenIcon, "themed");
export const FlameIcon = icon("flame", Hg.FlameIcon, "themed");
export const BellIcon = icon("bell", Hg.Notification01Icon, "themed");
export const CogIcon = icon("cog", Hg.CogIcon, "themed");
export const KeyIcon = icon("key", Hg.Key01Icon, "themed");
export const PenToolIcon = icon("pen-tool", Hg.PenTool01Icon, "themed");
export const CameraIcon = icon("camera", Hg.Camera01Icon, "themed");
export const GiftIcon = icon("gift", Hg.GiftIcon, "themed");
export const CoffeeIcon = icon("coffee", Hg.Coffee01Icon, "stroke");
export const HouseIcon = icon("house", Hg.Home01Icon, "themed");
export const MapIcon = icon("map", Hg.MapsIcon, "themed");
export const CompassIcon = icon("compass", Hg.Compass01Icon, "stroke");
export const PlaneIcon = icon("plane", Hg.Airplane01Icon, "themed");
export const LeafIcon = icon("leaf", Hg.Leaf01Icon, "stroke");
// Fork-only glyphs matching the iOS status pill and queue card.
export const ComputerActivityIcon = icon("computer-activity", Hg.ComputerActivityIcon, "stroke");
export const ComputerTerminalIcon = icon("computer-terminal", Hg.ComputerTerminal01Icon, "stroke");
export const ElectricityStackIcon = icon("electricity-stack", Hg.ElectricityStackIcon, "stroke");
export const PencilEditIcon = icon("pencil-edit", Hg.PencilEdit02Icon, "stroke");
export const QueueIcon = icon("queue", Hg.Queue01Icon, "stroke");
export const BatteryIcon = icon("battery", Hg.BatteryIcon, "themed");
export const CpuIcon = icon("cpu", Hg.CpuIcon, "themed");
export const DatabaseIcon = icon("database", Hg.DatabaseIcon, "themed");
export const GaugeIcon = icon("gauge", Hg.GaugeIcon, "themed");
export const HardDriveIcon = icon("hard-drive", Hg.HardDriveIcon, "themed");
export const MemoryStickIcon = icon("memory-stick", Hg.MemoryStickIcon, "themed");
export const BotIcon = icon("bot", Hg.BotIcon, "themed");
export const Bot = BotIcon;
export const Robot01Icon = icon("robot-01", Hg.Robot01Icon, "themed");
export const Braces = icon("braces", Hg.BracesIcon, "stroke");
export const LightbulbIcon = icon("lightbulb", Hg.LightbulbIcon, "themed");
// oxlint-disable-next-line t3code/no-sparkles-icon -- a user-picked project icon resolves "sparkles" by name
export const SparklesIcon = icon("sparkles", Hg.SparklesIcon, "themed");
export const ZapIcon = icon("zap", Hg.ZapIcon, "themed");
export const StarIcon = icon("star", Hg.StarIcon, "themed");
export const BookMarkedIcon = icon("book-marked", Hg.BookMarkedIcon, "stroke");
export const BookmarkIcon = icon("bookmark", Hg.BookmarkIcon, "themed");
export const LockIcon = icon("lock", Hg.SquareLock02Icon, "themed");
export const LockOpenIcon = icon("lock-open", Hg.LockOpenIcon, "themed");
export const LogInIcon = icon("log-in", Hg.LogInIcon, "stroke");
export const EyeIcon = icon("eye", Hg.EyeIcon, "themed");
export const Eye = EyeIcon;
export const EyeOffIcon = icon("eye-off", Hg.EyeOffIcon, "stroke");
export const SearchIcon = icon("search", Hg.SearchIcon, "themed");
export const Search = SearchIcon;
export const SettingsIcon = icon("settings", Hg.SettingsIcon, "themed");
export const Settings2Icon = icon("settings-2", Hg.Settings02Icon, "themed");
export const DownloadIcon = icon("download", Hg.DownloadIcon, "stroke");
export const UploadIcon = icon("upload", Hg.UploadIcon, "stroke");
export const ShareIcon = icon("share", Hg.Share03Icon, "stroke");
export const NetworkIcon = icon("network", Hg.HierarchyIcon, "stroke");
export const ExternalLinkIcon = icon("external-link", Hg.ExternalLinkIcon, "stroke");
export const ExternalLink = ExternalLinkIcon;
export const LinkIcon = icon("link", Hg.LinkIcon, "stroke");
export const Link2 = icon("link-2", Hg.Link02Icon, "stroke");
export const Link2Icon = Link2;
export const MessageSquareIcon = icon("message-square", Hg.MessageSquareIcon, "themed");
export const MessageSquareWarningIcon = icon(
  "message-square-warning",
  Hg.MessageSquareWarningIcon,
  "themed",
);
export const MessageSquareOffIcon = icon("message-square-off", Hg.MessageSquareOffIcon, "stroke");
export const MessageCircle = icon("message-circle", Hg.MessageCircleIcon, "themed");
export const MessageCircleIcon = MessageCircle;
export const MessageCircleQuestionIcon = icon(
  "message-circle-question",
  Hg.MessageCircleQuestionMarkIcon,
  "themed",
);
export const EllipsisIcon = icon("ellipsis", Hg.EllipsisIcon, "stroke");
export const MoreHorizontalIcon = EllipsisIcon;
export const MoreVertical = icon("more-vertical", Hg.MoreVerticalIcon, "stroke");
export const PlayIcon = icon("play", Hg.PlayIcon, "themed");
export const Play = PlayIcon;
export const ListChecksIcon = icon("list-checks", Hg.ListChecksIcon, "stroke");
export const ListTodoIcon = icon("list-todo", Hg.ListTodoIcon, "stroke");
export const ListFilterIcon = icon("list-filter", Hg.ListFilterIcon, "stroke");
export const Camera = icon("camera", Hg.CameraIcon, "themed");
export const PaperclipIcon = icon("paperclip", Hg.PaperclipIcon, "stroke");
export const SendIcon = icon("send", Hg.SendIcon, "themed");
export const UserPlusIcon = icon("user-plus", Hg.UserPlusIcon, "themed");
export const UsersIcon = icon("users", Hg.UsersIcon, "themed");
export const LayersIcon = icon("layers", Hg.LayersIcon, "themed");
export const PipetteIcon = icon("pipette", Hg.PipetteIcon, "themed");
export const PaletteIcon = icon("palette", Hg.PaletteIcon, "themed");
export const PaintbrushIcon = icon("paintbrush", Hg.PaintbrushIcon, "themed");
export const ScanIcon = icon("scan", Hg.ScanIcon, "stroke");
export const FoldHorizontalIcon = icon("fold-horizontal", Hg.FoldHorizontalIcon, "stroke");
export const Grid2x2Icon = icon("grid-2x2", Hg.Grid2x2Icon, "themed");
export const Paintbrush = PaintbrushIcon;
export const PencilRulerIcon = icon("pencil-ruler", Hg.PencilRulerIcon, "themed");
export const PenLineIcon = icon("pen-line", Hg.PenLineIcon, "themed");
export const PenLine = PenLineIcon;
export const SquarePenIcon = icon("square-pen", Hg.SquarePenIcon, "themed");
export const Frame = icon("frame", Hg.FrameIcon, "stroke");
export const MousePointerClick = icon("mouse-pointer-click", Hg.MousePointerClickIcon, "themed");
export const MousePointerClickIcon = MousePointerClick;
export const MousePointer2 = icon("mouse-pointer-2", Hg.Cursor01Icon, "themed");
export const MousePointer2Icon = MousePointer2;
export const Maximize2Icon = icon("maximize-2", Hg.ArrowExpand01Icon, "stroke");
export const Minimize2Icon = icon("minimize-2", Hg.ArrowShrink02Icon, "stroke");
export const PanelLeftIcon = icon("panel-left", Hg.PanelLeftIcon, "themed");
export const PanelLeftCloseIcon = icon("panel-left-close", Hg.PanelLeftCloseIcon, "themed");
// The workspace panel toggles fill the half they control, so the pair reads as "this edge" /
// "that edge" at a glance (the design's half squares). The fill traces Hugeicons' own squircle.
const PanelRightHalf: IconSvgElement = [
  ...Hg.PanelRightIcon,
  [
    "path",
    {
      d: "M15 3H13C16.7712 3 18.6569 3 19.8284 4.17157C21 5.34315 21 7.22876 21 11V13C21 16.7712 21 18.6569 19.8284 19.8284C18.6569 21 16.7712 21 13 21H15V3Z",
      fill: "currentColor",
      key: "half",
    },
  ],
];
const PanelBottomHalf: IconSvgElement = [
  ...Hg.PanelBottomIcon,
  [
    "path",
    {
      d: "M2.49219 12.0001C2.49219 16.4785 2.49219 18.7176 3.88343 20.1089C5.27467 21.5001 7.51384 21.5001 11.9922 21.5001C16.4705 21.5001 18.7097 21.5001 20.1009 20.1089C21.4922 18.7176 21.4922 16.4785 21.4922 12.0001V15.0001H2.49219V12.0001Z",
      fill: "currentColor",
      key: "half",
    },
  ],
];
export const PanelRightIcon = icon("panel-right", PanelRightHalf, "stroke");
export const PanelBottomIcon = icon("panel-bottom", PanelBottomHalf, "stroke");
export const PictureInPicture2 = icon("picture-in-picture-2", Hg.PictureInPictureIcon, "stroke");
export const Columns2Icon = icon("columns-2", Hg.LayoutTwoColumnIcon, "themed");
// Fork-only: Split agent's toggle, an agent with a second one splitting off its tail. Drawn in
// Figma (no3y-code 84:2594, kit icon/split-agent) at 16px and scaled to this grid, so at size-4
// both strokes are the drawing's 1.25px. The outline runs half a stroke inside the solid arrow,
// so both weights share its edge; the filled weight is the drawing itself, not a derived fill.
const SplitAgentTrail: IconSvgElement[number] = [
  "path",
  {
    d: "M2.75 12.75L8.75 15.225L11.225 21.225",
    stroke: "currentColor",
    strokeWidth: "1.875",
    key: "split",
  },
];
const SplitAgent: IconSvgElement = [
  [
    "path",
    {
      d: "M20.454 3.546C20.149 3.242 19.641 3.061 18.371 3.292C17.102 3.523 15.392 4.102 12.974 4.927L9.723 6.035C7.866 6.668 6.552 7.118 5.676 7.531C5.241 7.737 4.976 7.906 4.824 8.041C4.752 8.105 4.719 8.149 4.706 8.171C4.699 8.182 4.697 8.188 4.697 8.19C4.677 8.32 4.687 8.462 4.733 8.605C4.735 8.612 4.76 8.689 4.946 8.825C5.139 8.967 5.448 9.128 5.921 9.315C6.872 9.689 8.263 10.079 10.218 10.624C10.992 10.84 11.661 11.006 12.18 11.438L12.38 11.619C12.444 11.683 12.505 11.75 12.563 11.819C12.887 12.209 13.06 12.682 13.218 13.221L13.757 15.144C14.114 16.405 14.404 17.366 14.685 18.079C14.871 18.552 15.033 18.861 15.174 19.054C15.243 19.147 15.297 19.199 15.334 19.229L15.395 19.266C15.538 19.311 15.68 19.323 15.809 19.304C15.812 19.302 15.818 19.301 15.829 19.294C15.851 19.281 15.895 19.248 15.959 19.176C16.094 19.024 16.263 18.759 16.468 18.323C16.882 17.447 17.331 16.134 17.964 14.276L19.073 11.026C19.897 8.608 20.477 6.897 20.708 5.629C20.939 4.359 20.758 3.85 20.454 3.546Z",
      stroke: "currentColor",
      strokeWidth: "1.875",
      key: "agent",
    },
  ],
  SplitAgentTrail,
];
const SplitAgentSolid: IconSvgElement = [
  [
    "path",
    {
      d: "M12.672 4.04C17.446 2.412 19.833 1.599 21.117 2.883C22.401 4.167 21.587 6.554 19.96 11.328L18.852 14.579C17.602 18.246 16.977 20.079 15.946 20.231C15.669 20.272 15.383 20.247 15.109 20.159C14.089 19.832 13.551 17.899 12.473 14.033C12.234 13.176 12.115 12.747 11.842 12.419C11.763 12.324 11.676 12.237 11.581 12.158C11.253 11.885 10.824 11.766 9.967 11.527C6.101 10.449 4.168 9.911 3.841 8.891C3.753 8.617 3.728 8.331 3.769 8.054C3.921 7.023 5.754 6.398 9.421 5.148L12.672 4.04Z",
      fill: "currentColor",
      key: "agent",
    },
  ],
  SplitAgentTrail,
];
export const SplitAgentIcon = icon("split-agent", SplitAgent, "themed", SplitAgentSolid);
// Fork-only (no lucide name): docks a thread as the column's right pane.
export const DockRightIcon = icon("dock-right", Hg.LayoutRightIcon, "themed");
export const Rows3Icon = icon("rows-3", Hg.Rows3Icon, "themed");
export const SquareSplitHorizontal = icon(
  "square-split-horizontal",
  Hg.SquareSplitHorizontalIcon,
  "stroke",
);
export const SquareSplitVertical = icon(
  "square-split-vertical",
  Hg.SquareSplitVerticalIcon,
  "stroke",
);
export const TextWrapIcon = icon("text-wrap", Hg.TextWrapIcon, "stroke");
export const WrapTextIcon = icon("wrap-text", Hg.TextWrapIcon, "stroke");
export const PilcrowIcon = icon("pilcrow", Hg.PilcrowIcon, "stroke");
export const BookOpenIcon = icon("book-open", Hg.BookOpenIcon, "themed");
export const MoonIcon = icon("moon", Hg.Moon02Icon, "themed");
export const SunIcon = icon("sun", Hg.SunIcon, "themed");
export const ChartNoAxesColumnIcon = icon(
  "chart-no-axes-column",
  Hg.ChartNoAxesColumnIcon,
  "themed",
);
export const Unlink2 = icon("unlink-2", Hg.UnlinkIcon, "stroke");
export const Link2OffIcon = icon("link-2-off", Hg.Unlink02Icon, "stroke");
export const CableIcon = icon("cable", Hg.CableIcon, "stroke");
export const ClipboardCopyIcon = icon("clipboard-copy", Hg.ClipboardCopyIcon, "stroke");
export const AtSignIcon = icon("at-sign", Hg.AtSignIcon, "stroke");
export const AppWindowIcon = icon("app-window", Hg.AppWindowIcon, "stroke");
export const CircleHelpIcon = icon("circle-help", Hg.HelpCircleIcon, "stroke");
export const UnfoldVerticalIcon = icon("unfold-vertical", Hg.UnfoldVerticalIcon, "stroke");
export const FoldVerticalIcon = icon("fold-vertical", Hg.FoldVerticalIcon, "stroke");
export const ClockAlertIcon = icon("clock-alert", Hg.ClockAlertIcon, "stroke");
export const CloudDownloadIcon = icon("cloud-download", Hg.CloudDownloadIcon, "stroke");
export const PencilIcon = icon("pencil", Hg.PencilIcon, "stroke");
export const CircleSlashIcon = icon("circle-slash", Hg.CircleSlashIcon, "stroke");
export const SmilePlusIcon = icon("smile-plus", Hg.SmilePlusIcon, "stroke");
export const TagIcon = icon("tag", Hg.TagIcon, "themed");
export const ShieldCheckIcon = icon("shield-check", Hg.ShieldCheckIcon, "themed");
export const BlocksIcon = icon("blocks", Hg.BlocksIcon, "themed");
export const XCircleIcon = CircleXIcon;

export const PackageOpenIcon = icon("package-open", Hg.PackageOpenIcon, "stroke");
export const PackageIcon = icon("package", Hg.PackageIcon, "themed");
export const PackagePlusIcon = DownloadIcon;
export const UserRoundIcon = icon("user-round", Hg.UserRoundIcon, "themed");
export const Volume2 = icon("volume-2", Hg.VolumeHighIcon, "themed");
export const VolumeOff = icon("volume-off", Hg.VolumeOffIcon, "stroke");
export const SkipBackIcon = icon("skip-back", Hg.SkipBackIcon, "themed");
export const SkipForwardIcon = icon("skip-forward", Hg.SkipForwardIcon, "themed");
export const ListMusicIcon = icon("list-music", Hg.ListMusicIcon, "stroke");
export const ShuffleIcon = icon("shuffle", Hg.ShuffleIcon, "stroke");
export const RepeatIcon = icon("repeat", Hg.RepeatIcon, "stroke");
export const Repeat1Icon = icon("repeat-1", Hg.RepeatOneIcon, "stroke");
export const Square = icon("square", Hg.SquareIcon, "themed");
export const SquareDashedIcon = icon("square-dashed", Hg.SquareDashedIcon, "stroke");

export const TargetIcon = icon("target", Hg.TargetIcon, "stroke");
export const MessageSquareTextIcon = icon(
  "message-square-text",
  Hg.MessageSquareTextIcon,
  "themed",
);
export const SquareIcon = Square;
export const InboxIcon = icon("inbox", Hg.InboxIcon, "themed");
export const InboxDownloadIcon = icon("inbox-download", Hg.InboxDownloadIcon, "stroke");

export const FileTextIcon = icon("file-text", Hg.FileTextIcon, "themed");
export const FileSpreadsheetIcon = icon("file-spreadsheet", Hg.FileSpreadsheetIcon, "themed");
export const PresentationIcon = icon("presentation", Hg.PresentationIcon, "themed");
export const MailIcon = icon("mail", Hg.MailIcon, "themed");
export const MailOpenIcon = icon("mail-open", Hg.MailOpenIcon, "stroke");
export const ImageIcon = icon("image", Hg.ImageIcon, "themed");
export const BrainIcon = icon("brain", Hg.BrainIcon, "stroke");
export const CalendarArrowDownIcon = icon(
  "calendar-arrow-down",
  Hg.CalendarArrowDownIcon,
  "stroke",
);
export const CalendarArrowUpIcon = icon("calendar-arrow-up", Hg.CalendarArrowUpIcon, "stroke");

// Fork-only glyphs with no lucide counterpart: the sidebar chrome's New agent
// row (Figma 364:11246), the chart ring the Figma kit's icon set maps through
// Code Connect, and the thread card's blocked-on-you status mark (364:17299). Exported through the shim so every fork icon
// shares one weight policy and one `lucide` class prefix.
export const NavigationArrowIcon = icon("navigation-arrow", Hg.Navigation03Icon, "themed");
export const ChartDonutIcon = icon("chart-donut", Hg.ChartRingIcon, "themed");
// The amber "waiting on you" mark (Needs approval, Needs input, Usage limit reached).
export const CircleHalfInsetIcon = icon("circle-half-inset", CircleHalfInset, "stroke");
export const FadersHorizontalIcon = icon("faders-horizontal", Hg.SlidersHorizontalIcon, "stroke");
// The model picker's favourite toggle.
export const HeartIcon = icon("heart", Hg.HeartIcon, "themed");
export const EllipsisVerticalIcon = icon("ellipsis-vertical", Hg.EllipsisVerticalIcon, "stroke");

export const ScaleIcon = icon("scale", Hg.ScaleIcon, "themed");
export const MicIcon = icon("mic", Hg.MicIcon, "themed");
/** The composer's mic. Not named `*Icon`, which would list it in the project icon picker. */
export const DictationMicGlyph = icon("mic", Hg.MicIcon, "styled");
export const MicOffIcon = icon("mic-off", Hg.MicOffIcon, "stroke");
export const KeyRoundIcon = icon("key-round", Hg.KeyRoundIcon, "themed");
export const LanguagesIcon = icon("languages", Hg.LanguagesIcon, "stroke");
export const AudioLinesIcon = icon("audio-lines", Hg.AudioLinesIcon, "stroke");
export const TypeIcon = icon("type", Hg.TypeIcon, "stroke");
export const MessageSquarePlusIcon = icon(
  "message-square-plus",
  Hg.MessageSquarePlusIcon,
  "themed",
);
export const EraserIcon = icon("eraser", Hg.EraserIcon, "stroke");
export const ListTreeIcon = icon("list-tree", Hg.ListTreeIcon, "stroke");
export const CellsIcon = icon("cells", Hg.CellsIcon, "stroke");
export const BuildingIcon = icon("building", Hg.BuildingIcon, "themed");
export const MessagesSquare = MessagesSquareIcon;
export const FolderTreeIcon = FolderTree;
export const BracesIcon = Braces;
export const CircuitBoardIcon = icon("circuit-board", Hg.CircuitBoardIcon, "themed");
export const CloudCogIcon = icon("cloud-cog", Hg.CloudCogIcon, "stroke");
export const Code2Icon = Code2;
export const FolderCodeIcon = icon("folder-code", Hg.FolderCodeIcon, "stroke");
export const Gamepad2Icon = icon("gamepad-2", Hg.GamepadIcon, "themed");
export const Layers3Icon = icon("layers-3", Hg.Layers01Icon, "themed");
export const Layers3 = Layers3Icon;
export const MusicIcon = icon("music", Hg.MusicIcon, "themed");
export const YarnIcon = icon("yarn", Hg.SpoolIcon, "themed");
export const ShoppingBagIcon = icon("shopping-bag", Hg.ShoppingBagIcon, "themed");
export const VideoIcon = icon("video", Hg.VideoIcon, "themed");
export const ChevronLeft = ChevronLeftIcon;
export const QuoteIcon = icon("quote", Hg.QuoteIcon, "themed");
export const TextIcon = icon("text", Hg.TextIcon, "stroke");
export const PanelsTopLeftIcon = icon("panels-top-left", Hg.PanelsTopLeftIcon, "themed");
export const TrendingDownIcon = icon("trending-down", Hg.TrendingDownIcon, "stroke");
export const TrendingUpIcon = icon("trending-up", Hg.TrendingUpIcon, "stroke");
export const TicketIcon = icon("ticket", Hg.TicketIcon, "themed");
export const SlidersHorizontalIcon = icon("sliders-horizontal", Hg.SlidersHorizontalIcon, "stroke");
export const RocketIcon = icon("rocket", Hg.RocketIcon, "stroke");
export const WorkflowIcon = icon("workflow", Hg.WorkflowIcon, "stroke");
export const MessageSquareDashedIcon = icon(
  "message-square-dashed",
  Hg.MessageSquareDashedIcon,
  "stroke",
);
export const CalendarIcon = icon("calendar", Hg.CalendarIcon, "themed");
export const Smartphone = SmartphoneIcon;
export const CircleArrowUpIcon = ArrowUpCircleIcon;
export const ShieldIcon = icon("shield", Hg.ShieldIcon, "themed");
export const ShieldOffIcon = icon("shield-off", Hg.ShieldOffIcon, "stroke");
export const FlaskConicalOffIcon = icon("flask-conical-off", Hg.FlaskConicalOffIcon, "stroke");
export const UserIcon = icon("user", Hg.UserIcon, "themed");
export const CircleStopIcon = icon("circle-stop", Hg.StopCircleIcon, "themed");
export const PauseIcon = icon("pause", Hg.PauseIcon, "themed");
export const MaximizeIcon = icon("maximize", Hg.FullScreenIcon, "stroke");
export const CircleDotDashedIcon = icon("circle-dot-dashed", Hg.CircleDotDashedIcon, "stroke");
export const ShieldQuestionIcon = icon("shield-question", Hg.ShieldQuestionMarkIcon, "themed");
export const SquareArrowDownLeftIcon = icon(
  "square-arrow-down-left",
  Hg.SquareArrowDownLeftIcon,
  "stroke",
);
export const FingerprintPatternIcon = icon(
  "fingerprint-pattern",
  Hg.FingerprintPatternIcon,
  "stroke",
);
export const CheckCheckIcon = icon("check-check", Hg.CheckCheckIcon, "stroke");
export const CloudOffIcon = icon("cloud-off", Hg.CloudOffIcon, "stroke");
export const LockKeyholeIcon = icon("lock-keyhole", Hg.LockKeyholeIcon, "stroke");
export const SquareArrowOutUpRightIcon = ExternalLinkIcon;
export const FilmIcon = icon("film", Hg.FilmIcon, "themed");
export const Home = icon("home", Hg.HomeIcon, "themed");
export const Keyboard = KeyboardIcon;
export const Box = icon("box", Hg.BoxIcon, "stroke");
export const Maximize = MaximizeIcon;
export const Moon = MoonIcon;
export const MoreHorizontal = MoreHorizontalIcon;
export const Power = icon("power", Hg.PowerIcon, "stroke");
export const SlidersHorizontal = SlidersHorizontalIcon;
export const Sun = SunIcon;
export const Type = TypeIcon;
export const CircleAlert = CircleAlertIcon;
export const LayoutGridIcon = icon("layout-grid", Hg.LayoutGridIcon, "themed");
export const Table2 = icon("table-2", Hg.TableIcon, "themed");
export const GitPullRequestArrowIcon = GitPullRequestIcon;
export const Unlink2Icon = Unlink2;
export const UserCheckIcon = icon("user-check", Hg.UserCheckIcon, "themed");
export const UserRoundXIcon = icon("user-round-x", Hg.UserRoundXIcon, "themed");
export const Plug2Icon = icon("plug-2", Hg.PlugIcon, "themed");
export const PlugIcon = icon("plug", Hg.PlugIcon, "themed");
export const Volume2Icon = Volume2;
export const VolumeOffIcon = VolumeOff;
export const VolumeXIcon = icon("volume-x", Hg.VolumeXIcon, "stroke");
export const UngroupIcon = icon("ungroup", Hg.UngroupItemsIcon, "stroke");
export const ReplyIcon = icon("reply", Hg.ReplyIcon, "stroke");
export const ListPlusIcon = icon("list-plus", Hg.ListPlusIcon, "stroke");
export const ListEndIcon = icon("list-end", Hg.ListEndIcon, "stroke");
export const Table2Icon = Table2;
export const ScrollTextIcon = icon("scroll-text", Hg.ScrollTextIcon, "themed");
export const OctagonXIcon = icon("octagon-x", Hg.OctagonXIcon, "themed");
export const UnlinkIcon = icon("unlink", Hg.UnlinkIcon, "stroke");
export const UserLockIcon = icon("user-lock", Hg.UserLockIcon, "themed");

/** One fork glyph, always stroked: no lucide classes and no palette subscription. */
export type StrokeGlyph = (props: Omit<LucideCompatProps, "weight">) => ReactElement;
const stroked =
  (data: IconSvgElement): StrokeGlyph =>
  (props) => <HugeGlyph {...props} data={data} filled={false} />;

/**
 * Fork glyphs drawn stroked in every theme: design mode's panel and layers rail. Kept off
 * `*Icon` exports, which the project icon picker lists (lucideIconByName).
 */
export const StrokeGlyphs = {
  // Layers rail.
  Link01: stroked(Hg.Link01Icon),
  News: stroked(Hg.NewsIcon),
  CursorText: stroked(Hg.CursorTextIcon),
  InputText: stroked(Hg.InputTextIcon),
  LeftToRightListBullet: stroked(Hg.LeftToRightListBulletIcon),
  Cube: stroked(Hg.CubeIcon),
  Text: stroked(Hg.TextIcon),
  Image: stroked(Hg.ImageIcon),
  Square: stroked(Hg.SquareIcon),
  // Design panel.
  AlignLeft: stroked(Hg.AlignLeftIcon),
  AlignHorizontalCenter: stroked(Hg.AlignHorizontalCenterIcon),
  AlignRight: stroked(Hg.AlignRightIcon),
  AlignTop: stroked(Hg.AlignTopIcon),
  AlignVerticalCenter: stroked(Hg.AlignVerticalCenterIcon),
  AlignBottom: stroked(Hg.AlignBottomIcon),
  Pushpin: stroked(Hg.PinIcon),
  GridView: stroked(Hg.GridViewIcon),
  Unlink05: stroked(Hg.Unlink05Icon),
  CornerDownRight: stroked(Hg.CornerDownRightIcon),
  ArrowExpand: stroked(Hg.ArrowExpandIcon),
  ArrowShrink: stroked(Hg.ArrowShrinkIcon),
  Contrast: stroked(Hg.ContrastIcon),
  SquareRoundCorner: stroked(Hg.SquareRoundCornerIcon),
  TextFont: stroked(Hg.TextFontIcon),
  TextBold: stroked(Hg.TextBoldIcon),
  LetterSpacing: stroked(Hg.LetterSpacingIcon),
  TextAlignLeft: stroked(Hg.TextAlignLeftIcon),
  TextAlignCenter: stroked(Hg.TextAlignCenterIcon),
  TextAlignRight: stroked(Hg.TextAlignRightIcon),
  TextAlignJustifyCenter: stroked(Hg.TextAlignJustifyCenterIcon),
  SquareDashed: stroked(Hg.SquareDashedIcon),
  Computer: stroked(Hg.ComputerIcon),
  MinusSign: stroked(Hg.MinusSignIcon),
  PlusSign: stroked(Hg.PlusSignIcon),
  PaintBucket: stroked(Hg.PaintBucketIcon),
  StrokeCenter: stroked(Hg.StrokeCenterIcon),
  DashedLine01: stroked(Hg.DashedLine01Icon),
  PaintBrush01: stroked(Hg.PaintBrush01Icon),
  ArrowRight02: stroked(Hg.ArrowRight02Icon),
  ArrowDown02: stroked(Hg.ArrowDown02Icon),
  FoldHorizontal: stroked(Hg.FoldHorizontalIcon),
  FoldVertical: stroked(Hg.FoldVerticalIcon),
  UnfoldVertical: stroked(Hg.UnfoldVerticalIcon),
  Link02: stroked(Hg.Link02Icon),
  FullScreen: stroked(Hg.FullScreenIcon),
} as const;

/** Cells' raw parts, for the subagents mark, which fills one cell at a time. */
export const CELLS_GLYPH: IconSvgElement = Hg.CellsIcon;

/**
 * lucide's escape hatch for one-off glyphs drawn from path data (upstream's
 * settings snap-shot entry uses it). There is no Hugeicons counterpart to swap
 * in, so this renders the lucide node list verbatim with lucide's default
 * stroke attributes, under the same class contract as the table above.
 */
type LucideIconNode = ReadonlyArray<readonly [string, Record<string, string | number>]>;
export function createLucideIcon(lucideName: string, iconNode: LucideIconNode): LucideIcon {
  const lucideClasses = `lucide lucide-${lucideName}`;
  const Drawn: LucideIcon = ({ className, size, weight: _weight, alt, ...props }) => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size ?? 24}
      height={size ?? 24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label={alt}
      {...props}
      className={className ? `${lucideClasses} ${className}` : lucideClasses}
    >
      {iconNode.map(([tag, attrs]): ReactElement => createElement(tag, attrs))}
    </svg>
  );
  Drawn.displayName = `Lucide(${lucideName})`;
  return Drawn;
}
