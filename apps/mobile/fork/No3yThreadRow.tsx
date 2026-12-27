/**
 * Flat Glass thread card, slim shelf row, and pending draft row — matching the
 * Mac sidebar's `sidebar-v2-card-rows` & Flat Glass visual vocabulary while
 * preserving mobile swipe and context-menu actions.
 * See `.fork/customizations.yaml#no3y-mobile-redesign`.
 */
import type { SidebarV2CardStatusKind, SidebarV2StatusBucket } from "./forkStatusGrouping";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import type { EnvironmentThreadSearchMatch } from "@t3tools/client-runtime/state/thread-search";
import { canSnooze } from "@t3tools/client-runtime/state/thread-settled";
import { threadChipCopyTarget } from "@t3tools/client-runtime/thread-reference";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import type { SnoozePresetSetting } from "@t3tools/contracts/settings";
import { useMessages } from "gt-react-native";
import type { MenuAction } from "@react-native-menu/menu";
import { memo, useCallback, useMemo, useState, type ComponentProps } from "react";
import { Pressable, useWindowDimensions, View, type AccessibilityActionEvent } from "react-native";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import { ProviderInstanceIcon } from "../src/components/ProviderIcon";
import { SymbolView } from "../src/components/ui/AppSymbol";
import { AppText as Text } from "../src/components/ui/AppText";
import * as Dialog from "../src/components/ui/Dialog";
import { Menu } from "../src/components/ui/Menu";
import { useNowAfter } from "../src/lib/clock";
import { copyTextWithHaptic } from "../src/lib/copyTextWithHaptic";
import { copyThreadReference } from "../src/lib/copyThreadReference";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useEnvironmentScope } from "../src/state/session";
import type { ThreadListProvider } from "../src/state/thread-list-environments";
import { threadArrangementOpenAtom } from "../src/state/thread-order";
import {
  resolveThreadPrBadgeAction,
  type ThreadPrPresentation,
} from "../src/state/thread-pr-presentation";
import { threadEnvironment } from "../src/state/threads";
import { useAtomCommand } from "../src/state/use-atom-command";
import type { PendingNewTask } from "../src/state/use-pending-new-tasks";
import { useThreadPr } from "../src/state/use-thread-pr";
import { useSwipeRowDormant } from "../src/features/home/swipe-row-activation";
import {
  ThreadSwipeable,
  type ThreadSwipeAccessibility,
} from "../src/features/home/thread-swipe-actions";
import { threadCanArchive } from "../src/features/home/threadArchive";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { CustomSnoozeSheet } from "../src/features/threads/CustomSnoozeSheet";
import { QueuedMessageIcon } from "../src/features/threads/queued-message-icon";
import type { ThreadRowProviderInstance } from "../src/features/threads/thread-provider-instance";
import { threadRowStatusLabel } from "../src/features/threads/thread-list-items";
import { ThreadSearchMatchExcerpt } from "../src/features/threads/thread-search-match";
import { buildThreadTitleRegenerationMenuItems } from "../src/features/threads/thread-title-regeneration-menu";
import {
  layoutThreadListRowMenuActions,
  resolveThreadListStatus,
  resolveThreadListSnoozeGateExpiryMs,
  resolveThreadListSnoozeMenuSelection,
  resolveThreadListSnoozePresets,
  resolveThreadListSwipeActions,
} from "@t3tools/client-runtime/state/thread-list";
import type { ThreadMoveDestination } from "../src/features/threads/threadOrder";
import {
  canTurnThreadIntoProject,
  turnThreadIntoProject,
} from "../src/features/threads/turnThreadIntoProject";
import { formatModelSlugName } from "@t3tools/shared/model";
import { flatGlassPalette, NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { no3yHostRowActivity } from "./no3yHostSheet";
import { No3yPullRequestMark } from "./No3yPullRequestMark";
import { hasNo3yProviderMark, No3yProviderMark } from "./No3yProviderMark";
import { No3yStatusMark, statusAccessibilityLabel } from "./No3yStatusMark";

/** "claude-opus-5-5" reads "Opus 5.5": the provider mark beside it already names the family. */
/** A card's lines under its 16pt title, 1pt smaller (owner, 2026-12-05). */
const CARD_META_TYPE = { fontSize: 15, lineHeight: 18 } as const;

function no3yModelLabel(model: string): string {
  return formatModelSlugName(model).replace(/^Claude /, "");
}

const CARD_MENU_ACTIONS: MenuAction[] = [
  { id: "settle", title: "Settle", image: "checkmark" },
  { id: "delete", title: "Delete", image: "trash", attributes: { destructive: true } },
];

const SLIM_MENU_ACTIONS: MenuAction[] = [
  { id: "unsettle", title: "Un-settle", image: "arrow.uturn.backward" },
  { id: "delete", title: "Delete", image: "trash", attributes: { destructive: true } },
];

const SNOOZED_MENU_ACTIONS: MenuAction[] = [
  { id: "unsnooze", title: "Wake thread", image: "clock" },
  { id: "delete", title: "Delete", image: "trash", attributes: { destructive: true } },
];

const LEGACY_MENU_ACTIONS: MenuAction[] = [
  { id: "archive", title: "Archive", image: "archivebox" },
  { id: "delete", title: "Delete", image: "trash", attributes: { destructive: true } },
];

export const No3yPendingDraftRow = memo(function No3yPendingDraftRow(props: {
  readonly pendingTask: PendingNewTask;
  readonly selected: boolean;
  readonly project: EnvironmentProject | null;
  readonly projectTitle?: string | undefined;
  readonly environmentLabel: string | null;
  readonly onSelectPendingTask: (pendingTask: PendingNewTask) => void;
  readonly onDeletePendingTask: (pendingTask: PendingNewTask) => void;
}) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const { pendingTask, selected } = props;
  // iOS exposes the menu around the row to VoiceOver, not the row, so both carry these.
  const accessibility = {
    accessibilityLabel: `${pendingTask.title}, Draft`,
    accessibilityActions: [{ name: "delete", label: "Delete draft" }],
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) => {
      if (nativeEvent.actionName === "delete") props.onDeletePendingTask(pendingTask);
    },
  };

  return (
    <View style={{ paddingHorizontal: 10 }}>
      <Menu
        {...accessibility}
        actions={[
          { id: "open", title: "Open draft", image: "square.and.pencil" },
          {
            id: "delete",
            title: "Delete draft",
            image: "trash",
            attributes: { destructive: true },
          },
        ]}
        shouldOpenOnLongPress
        onPressAction={({ nativeEvent }) => {
          if (nativeEvent.event === "open") props.onSelectPendingTask(pendingTask);
          if (nativeEvent.event === "delete") props.onDeletePendingTask(pendingTask);
        }}
      >
        <Pressable
          {...accessibility}
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() => props.onSelectPendingTask(pendingTask)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderRadius: 14,
            paddingLeft: 8,
            paddingRight: 10,
            paddingVertical: 12,
            backgroundColor: selected
              ? palette.rowSelected
              : pressed
                ? palette.rowPressed
                : "transparent",
          })}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
            <Text
              numberOfLines={1}
              style={{
                ...NO3Y_FONT.regular,
                fontSize: 16,
                lineHeight: 18,
                color: palette.titleInk,
              }}
            >
              {pendingTask.title}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                ...NO3Y_FONT.regular,
                fontSize: 14,
                lineHeight: 16,
                color: palette.metaInk,
              }}
            >
              {[props.projectTitle ?? props.project?.title, props.environmentLabel]
                .filter(Boolean)
                .join(" · ") || "Draft"}
            </Text>
          </View>
          <No3yStatusMark kind={null} palette={palette} idleMode="draft" />
        </Pressable>
      </Menu>
    </View>
  );
});

function OneLineTitle(props: {
  readonly title: string;
  readonly fontSize: number;
  readonly color: string;
}) {
  return (
    <Text
      numberOfLines={1}
      style={{
        flex: 1,
        ...NO3Y_FONT.regular,
        fontSize: props.fontSize,
        lineHeight: 18,
        color: props.color,
      }}
    >
      {props.title}
    </Text>
  );
}

interface ThreadRowContent {
  readonly thread: EnvironmentThreadShell;
  /** `chat`: the Chat tab's one-line card, the provider mark before the title.
      `projectChild`: a project's child, with a card's swipes, or a slim row's once settled. */
  readonly variant: "card" | "slim" | "chat" | "projectChild";
  readonly statusKind: SidebarV2CardStatusKind | null;
  readonly statusSection: SidebarV2StatusBucket | undefined;
  /** Under its folder's header: a card leaves the folder's name off (no3y-thread-grouping). */
  readonly folderHidden?: boolean | undefined;
  readonly selected: boolean;
  readonly snoozed: boolean;
  readonly pinned: boolean;
  readonly wokeAt: string | null;
  readonly hasQueuedMessages: boolean;
  readonly snoozeWakeLabelText?: string | undefined;
  readonly timeLabel: string;
  readonly project: EnvironmentProject | null;
  /** The project group's name, which search matches; the project's own title without one. */
  readonly projectTitle?: string | undefined;
  readonly providerInstance: ThreadRowProviderInstance | null;
  readonly providers?: ReadonlyArray<ThreadListProvider> | undefined;
  readonly searchMatch?: EnvironmentThreadSearchMatch | undefined;
  readonly searchQuery?: string | undefined;
}

interface ThreadRowProps extends ThreadRowContent {
  readonly snoozePresetMinute: string;
  readonly environmentLabel: string | null;
  readonly environmentMachine?: EnvironmentMachineKind | undefined;
  readonly fullSwipeWidth?: number | undefined;
  readonly settlementSupported: boolean;
  readonly snoozeSupported: boolean;
  readonly snoozePresets: ReadonlyArray<SnoozePresetSetting> | undefined;
  readonly pinningSupported: boolean;
  readonly autoSettleOptOutSupported: boolean;
  readonly titleRegenerationSupported: boolean;
  readonly reorderSupported?: boolean | undefined;
  readonly canMoveUp?: boolean | undefined;
  readonly canMoveDown?: boolean | undefined;
  readonly activationKey?: string | undefined;
  readonly simultaneousSwipeGesture?: ComponentProps<typeof ThreadSwipeable>["simultaneousWith"];
  readonly onSelectThread: (thread: EnvironmentThreadShell) => void;
  readonly onOpenThreadPullRequests: (
    thread: EnvironmentThreadShell,
    pr: ThreadPrPresentation,
  ) => void;
  readonly onDeleteThread: (thread: EnvironmentThreadShell) => void;
  readonly onArchiveThread: (thread: EnvironmentThreadShell) => void;
  readonly onRenameThread: (thread: EnvironmentThreadShell) => void;
  readonly onRegenerateThreadTitle: (thread: EnvironmentThreadShell) => void;
  readonly onNewThreadOnBranch: (thread: EnvironmentThreadShell) => void;
  readonly onSettleThread: (thread: EnvironmentThreadShell) => void;
  readonly onSnoozeThread: (thread: EnvironmentThreadShell, snoozedUntil: string) => void;
  readonly onUnsnoozeThread: (thread: EnvironmentThreadShell) => void;
  readonly onUnsettleThread: (thread: EnvironmentThreadShell) => void;
  readonly onPinThread: (thread: EnvironmentThreadShell) => void;
  readonly onUnpinThread: (thread: EnvironmentThreadShell) => void;
  readonly onSetThreadAutoSettle: (thread: EnvironmentThreadShell, enabled: boolean) => void;
  readonly onMoveThread?: (
    thread: EnvironmentThreadShell,
    direction: ThreadMoveDestination,
  ) => void;
  readonly onSwipeableWillOpen: (methods: SwipeableMethods) => void;
  readonly onSwipeableClose: (methods: SwipeableMethods) => void;
}

export const No3yThreadRow = memo(function No3yThreadRow(props: ThreadRowProps) {
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const { width: windowWidth } = useWindowDimensions();
  const {
    thread,
    variant,
    snoozed,
    onSelectThread,
    onOpenThreadPullRequests,
    onDeleteThread,
    onArchiveThread,
    onRenameThread,
    onRegenerateThreadTitle,
    onNewThreadOnBranch,
    onSettleThread,
    onSnoozeThread,
    onUnsnoozeThread,
    onUnsettleThread,
    onPinThread,
    onUnpinThread,
    onSetThreadAutoSettle,
    onMoveThread,
  } = props;
  const dormant = useSwipeRowDormant(props.activationKey);
  const canOperateThread = useEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope);
  const pr = useThreadPr(variant === "projectChild" ? null : thread);
  const visitThread = useAtomCommand(threadEnvironment.visit, { reportFailure: false });
  const [customSnoozeOpen, setCustomSnoozeOpen] = useState(false);

  const rowIdentity = `${thread.environmentId}:${thread.id}`;
  const [boundIdentity, setBoundIdentity] = useState(rowIdentity);
  if (boundIdentity !== rowIdentity) {
    setBoundIdentity(rowIdentity);
    setCustomSnoozeOpen(false);
  }

  const handleOpenPullRequests = useCallback(() => {
    if (pr) onOpenThreadPullRequests(thread, pr);
  }, [onOpenThreadPullRequests, pr, thread]);

  const handleAcknowledgeWoke = useCallback(() => {
    if (props.wokeAt === null) return;
    void visitThread({
      environmentId: thread.environmentId,
      input: { threadId: thread.id, visitedAt: props.wokeAt },
    });
  }, [props.wokeAt, thread.environmentId, thread.id, visitThread]);

  const snoozeGateExpiryMs = props.snoozeSupported
    ? resolveThreadListSnoozeGateExpiryMs(thread, { now: thread.latestUserMessageAt ?? "" })
    : null;
  const snoozeGateNowMs = useNowAfter(snoozeGateExpiryMs === null ? null : snoozeGateExpiryMs + 1);
  const snoozeGateNow = new Date(snoozeGateNowMs).toISOString();
  const actionVariant =
    variant === "slim" || (variant === "projectChild" && thread.settledOverride === "settled")
      ? "slim"
      : "card";
  const swipeActions = resolveThreadListSwipeActions({
    variant: actionVariant,
    settlementSupported: props.settlementSupported,
    snoozeSupported: props.snoozeSupported,
    snoozable: canSnooze(thread, { now: snoozeGateNow }),
    snoozed,
  });
  const snoozePresets = resolveThreadListSnoozePresets({
    secondary: swipeActions.secondary,
    now: props.snoozePresetMinute || snoozeGateNow,
    presets: props.snoozePresets,
  });
  const snoozePresetActions = useMemo<MenuAction[]>(
    () => [
      ...snoozePresets.map((preset) => ({
        id: `snooze:${preset.id}`,
        title: preset.label,
        subtitle: preset.whenLabel,
      })),
      { id: "snooze:custom", title: "Custom…" },
    ],
    [snoozePresets],
  );

  const isRegeneratingTitle = thread.titleRegeneration != null;
  const canTurnIntoProject = canTurnThreadIntoProject(thread);
  const menuActions = useMemo<MenuAction[]>(() => {
    const direct: MenuAction[] = [
      ...(thread.branch
        ? [
            {
              id: "new-thread-on-branch",
              title: "New thread on branch",
              image: "square.and.pencil",
            },
          ]
        : []),
      { id: "copy-thread", title: "Copy thread", image: "text.bubble" },
      { id: "copy-thread-id", title: "Copy thread ID", image: "doc.on.doc" },
    ];
    const pin: MenuAction[] = props.pinningSupported
      ? [
          thread.pinnedAt != null
            ? { id: "unpin", title: "Unpin", image: "pin.slash" }
            : { id: "pin", title: "Pin", image: "pin" },
        ]
      : [];
    const reorder: MenuAction[] =
      props.reorderSupported === true
        ? [
            { id: "arrange", title: "Arrange threads…", image: "line.3.horizontal" },
            {
              id: "move-up",
              title: "Move up",
              image: "arrow.up",
              attributes: { disabled: props.canMoveUp !== true },
            },
            {
              id: "move-down",
              title: "Move down",
              image: "arrow.down",
              attributes: { disabled: props.canMoveDown !== true },
            },
          ]
        : [];
    const titleItems: MenuAction[] = [
      { id: "rename", title: "Rename", image: "square.and.pencil" },
      ...buildThreadTitleRegenerationMenuItems({
        supported: props.titleRegenerationSupported,
        isRegenerating: isRegeneratingTitle,
      }),
      ...(canTurnIntoProject
        ? [
            {
              id: "turn-into-project",
              title: "Turn into folder",
              image: "folder.badge.plus",
              attributes: { disabled: !threadCanArchive(thread.runtime) },
            },
          ]
        : []),
    ];
    const autoSettle: MenuAction[] = props.autoSettleOptOutSupported
      ? [
          {
            id: "auto-settle",
            title: "Auto-settle behavior",
            image: "timer",
            subactions: [
              {
                id: "auto-settle:enabled",
                title: "Follow settings",
                state: thread.autoSettleDisabledAt == null ? "on" : "off",
              },
              {
                id: "auto-settle:disabled",
                title: "Never",
                state: thread.autoSettleDisabledAt == null ? "off" : "on",
              },
            ],
          },
        ]
      : [];
    if (snoozed) {
      return layoutThreadListRowMenuActions({
        direct: [...direct, SNOOZED_MENU_ACTIONS[0]!],
        secondary: [
          ...titleItems,
          ...autoSettle,
          LEGACY_MENU_ACTIONS[0]!,
          SNOOZED_MENU_ACTIONS[1]!,
        ],
      });
    }
    if (!props.settlementSupported) {
      return layoutThreadListRowMenuActions({
        direct: [...direct, LEGACY_MENU_ACTIONS[0]!],
        organize: [...reorder, ...pin],
        secondary: [...titleItems, LEGACY_MENU_ACTIONS[1]!],
      });
    }
    if (actionVariant === "slim") {
      return layoutThreadListRowMenuActions({
        direct: [...direct, SLIM_MENU_ACTIONS[0]!],
        organize: pin,
        secondary: [...titleItems, ...autoSettle, LEGACY_MENU_ACTIONS[0]!, SLIM_MENU_ACTIONS[1]!],
      });
    }
    return layoutThreadListRowMenuActions({
      direct: [
        ...direct,
        CARD_MENU_ACTIONS[0]!,
        ...(swipeActions.secondary === "snooze"
          ? [{ id: "snooze", title: "Snooze", image: "clock", subactions: snoozePresetActions }]
          : []),
      ],
      organize: [...reorder, ...pin],
      secondary: [...titleItems, ...autoSettle, LEGACY_MENU_ACTIONS[0]!, CARD_MENU_ACTIONS[1]!],
    });
  }, [
    canTurnIntoProject,
    isRegeneratingTitle,
    props.autoSettleOptOutSupported,
    props.canMoveDown,
    props.canMoveUp,
    props.pinningSupported,
    props.reorderSupported,
    props.settlementSupported,
    props.titleRegenerationSupported,
    snoozePresetActions,
    snoozed,
    swipeActions.secondary,
    thread.autoSettleDisabledAt,
    thread.branch,
    thread.pinnedAt,
    thread.runtime,
    actionVariant,
  ]);

  const handleMenuAction = useCallback(
    ({ nativeEvent }: { readonly nativeEvent: { readonly event: string } }) => {
      const event = nativeEvent.event;
      if (event === "new-thread-on-branch") onNewThreadOnBranch(thread);
      else if (event === "settle") onSettleThread(thread);
      else if (event === "unsettle") onUnsettleThread(thread);
      else if (event === "unsnooze") onUnsnoozeThread(thread);
      else if (event === "pin") onPinThread(thread);
      else if (event === "unpin") onUnpinThread(thread);
      else if (event === "auto-settle:enabled") onSetThreadAutoSettle(thread, true);
      else if (event === "auto-settle:disabled") onSetThreadAutoSettle(thread, false);
      else if (event === "arrange") appAtomRegistry.set(threadArrangementOpenAtom, true);
      else if (event === "move-up") onMoveThread?.(thread, "up");
      else if (event === "move-down") onMoveThread?.(thread, "down");
      else if (event === "archive") onArchiveThread(thread);
      else if (event === "rename") onRenameThread(thread);
      else if (event === "regenerate-title") onRegenerateThreadTitle(thread);
      else if (event === "turn-into-project") void turnThreadIntoProject(thread);
      else if (event === "copy-thread") {
        const target = threadChipCopyTarget(
          { environmentId: thread.environmentId, threadId: thread.id },
          thread.title,
        );
        void copyThreadReference(target).then((didCopy) => {
          if (!didCopy) Dialog.alert(target.failureTitle, "Try copying this thread again.");
        });
      } else if (event === "copy-thread-id") {
        copyTextWithHaptic(thread.id, { target: "thread-id" });
      } else if (event === "delete") onDeleteThread(thread);
      else if (event === "snooze:custom") setCustomSnoozeOpen(true);
      else {
        const selection = resolveThreadListSnoozeMenuSelection({
          event,
          displayedPresets: snoozePresets,
          now: new Date(),
          presets: props.snoozePresets,
        });
        if (selection._tag === "selected") onSnoozeThread(thread, selection.preset.snoozedUntil);
        else if (selection._tag === "expired") {
          Dialog.alert(
            "Could not snooze thread",
            "That snooze time has passed. Choose another time.",
          );
        }
      }
    },
    [
      onArchiveThread,
      onDeleteThread,
      onMoveThread,
      onNewThreadOnBranch,
      onPinThread,
      onRegenerateThreadTitle,
      onRenameThread,
      onSetThreadAutoSettle,
      onSettleThread,
      onSnoozeThread,
      onUnpinThread,
      onUnsettleThread,
      onUnsnoozeThread,
      props.snoozePresets,
      snoozePresets,
      thread,
    ],
  );

  const primaryAction = useMemo(() => {
    if (swipeActions.primary === "archive") {
      return {
        accessibilityLabel: `Archive ${thread.title}`,
        icon: "archivebox" as const,
        label: "Archive",
        onPress: () => onArchiveThread(thread),
      };
    }
    if (swipeActions.primary === "unsnooze") {
      return {
        accessibilityLabel: `Wake ${thread.title} now`,
        icon: "clock" as const,
        label: "Wake",
        onPress: () => onUnsnoozeThread(thread),
      };
    }
    return swipeActions.primary === "unsettle"
      ? {
          accessibilityLabel: `Un-settle ${thread.title}`,
          icon: "arrow.uturn.backward" as const,
          label: "Un-settle",
          onPress: () => onUnsettleThread(thread),
        }
      : {
          accessibilityLabel: `Settle ${thread.title}`,
          icon: "checkmark" as const,
          label: "Settle",
          onPress: () => onSettleThread(thread),
        };
  }, [
    onArchiveThread,
    onSettleThread,
    onUnsettleThread,
    onUnsnoozeThread,
    swipeActions.primary,
    thread,
  ]);

  const secondaryAction = useMemo(
    () =>
      swipeActions.secondary === "snooze"
        ? {
            accessibilityLabel: `Choose when to snooze ${thread.title}`,
            icon: "clock" as const,
            label: "Snooze",
            menu: {
              actions: snoozePresetActions,
              onPressAction: handleMenuAction,
              title: "Snooze until",
            },
            // A touch opens the menu; a screen reader's action lands here.
            onPress: () =>
              Dialog.choose(
                "Snooze until",
                snoozePresetActions.map((item) => ({
                  text: [item.title, item.subtitle].filter(Boolean).join(" · "),
                  onPress: () => handleMenuAction({ nativeEvent: { event: item.id ?? "" } }),
                })),
              ),
          }
        : null,
    [handleMenuAction, snoozePresetActions, swipeActions.secondary, thread.title],
  );

  const accessibilityLabel = useRowAccessibilityLabel(props);
  const rowActions = (swipe?: ThreadSwipeAccessibility): ThreadSwipeAccessibility => ({
    accessibilityActions: [
      ...(pr
        ? [{ name: "openPullRequests", label: resolveThreadPrBadgeAction(pr).accessibilityLabel }]
        : []),
      ...(props.statusKind === "woke" && props.wokeAt !== null
        ? [{ name: "dismissWoke", label: "Dismiss Woke notification" }]
        : []),
      ...(swipe?.accessibilityActions ?? []),
    ],
    onAccessibilityAction: (event) => {
      if (event.nativeEvent.actionName === "openPullRequests") handleOpenPullRequests();
      if (event.nativeEvent.actionName === "dismissWoke") handleAcknowledgeWoke();
      swipe?.onAccessibilityAction(event);
    },
  });
  const renderPressable = (close: () => void, rowAccessibility: ThreadSwipeAccessibility) => (
    <View style={{ paddingHorizontal: 10 }}>
      <No3yThreadRowButton
        {...props}
        palette={palette}
        pr={pr}
        onPress={() => {
          close();
          onSelectThread(thread);
        }}
        onOpenPullRequests={handleOpenPullRequests}
        onAcknowledgeWoke={handleAcknowledgeWoke}
        rowAccessibility={rowAccessibility}
      />
    </View>
  );

  if (!canOperateThread) return renderPressable(() => {}, rowActions());

  return (
    <View collapsable={false}>
      {customSnoozeOpen ? (
        <CustomSnoozeSheet
          onClose={() => setCustomSnoozeOpen(false)}
          onSnooze={(until) => onSnoozeThread(thread, until)}
        />
      ) : null}
      <ThreadSwipeable
        dormant={dormant}
        threadKey={rowIdentity}
        backgroundColor={palette.stageBackground}
        compactActions={variant === "slim"}
        enableTrackpadSwipe
        fullSwipeAction="primary"
        fullSwipeWidth={props.fullSwipeWidth ?? windowWidth - 32}
        onDelete={() => onDeleteThread(thread)}
        onSwipeableClose={props.onSwipeableClose}
        onSwipeableWillOpen={props.onSwipeableWillOpen}
        primaryAction={primaryAction}
        secondaryAction={secondaryAction}
        resetKey={`${rowIdentity}:${variant}:${snoozed}:${thread.settledAt}:${thread.unsettledAt}:${thread.snoozedUntil}:${thread.pinnedAt}`}
        simultaneousWith={props.simultaneousSwipeGesture}
        threadTitle={thread.title}
      >
        {(close, swipeAccessibility) => {
          const rowAccessibility = rowActions(swipeAccessibility);
          return (
            <Menu
              {...rowAccessibility}
              accessibilityLabel={accessibilityLabel}
              actions={menuActions}
              onPressAction={handleMenuAction}
              shouldOpenOnLongPress
            >
              {renderPressable(close, rowAccessibility)}
            </Menu>
          );
        }}
      </ThreadSwipeable>
    </View>
  );
});

/** A project's child outside a list, with the activity its caller worked out. */
type ThreadPreviewContent = Pick<
  ThreadRowContent,
  "thread" | "statusKind" | "selected" | "providerInstance" | "providers"
> & {
  readonly variant: "projectChild";
  readonly activity?: string | null;
};

type ThreadButtonContent =
  | (ThreadRowContent & {
      readonly pr: ThreadPrPresentation | null;
      readonly onOpenPullRequests: () => void;
      readonly onAcknowledgeWoke: () => void;
    })
  | ThreadPreviewContent;

/** What VoiceOver reads for a row; iOS exposes the menu around it, so both carry it. */
function useRowAccessibilityLabel(props: ThreadRowContent | ThreadPreviewContent) {
  const { thread, variant, statusKind } = props;
  const list = "statusSection" in props ? props : null;
  const resolve = useMessages();
  const connectionLabel =
    variant === "projectChild" && statusKind === "connection"
      ? threadRowStatusLabel(resolveThreadListStatus(thread), {
          goalActive: false,
          unread: false,
        })?.label
      : null;
  const projectStatus =
    variant !== "projectChild"
      ? null
      : thread.archivedAt !== null
        ? "Archived"
        : connectionLabel != null
          ? resolve(connectionLabel)
          : statusAccessibilityLabel(statusKind);
  const accessibleActivity =
    "activity" in props
      ? props.activity
      : list?.statusSection !== "working" || variant !== "projectChild"
        ? null
        : statusKind === "connection"
          ? projectStatus
          : (no3yHostRowActivity(thread, statusKind) ?? projectStatus);
  if (variant !== "projectChild") return thread.title;
  return [
    thread.title,
    props.providerInstance?.displayName,
    no3yModelLabel(thread.modelSelection.model),
    projectStatus && accessibleActivity?.startsWith(projectStatus) ? null : projectStatus,
    accessibleActivity,
    list?.snoozeWakeLabelText,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Project previews open directly, without mounting the list's swipe and menu actions. */
export function No3yThreadRowButton(
  props: ThreadButtonContent & {
    readonly palette: FlatGlassPalette;
    readonly onPress: () => void;
    readonly rowAccessibility?: ThreadSwipeAccessibility | undefined;
  },
) {
  const { thread, palette, variant, statusKind, selected } = props;
  const list = "pr" in props ? props : null;
  const pr = list?.pr;
  const providerIconUrl = props.providers?.find(
    (candidate) =>
      candidate.instanceId ===
      (thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId),
  )?.iconUrl;

  const prBadgeLabel = pr ? resolveThreadPrBadgeAction(pr).accessibilityLabel : null;

  const providerMark = props.providerInstance ? (
    hasNo3yProviderMark(props.providerInstance.driverKind) && !props.providerInstance.showBadge ? (
      <No3yProviderMark provider={props.providerInstance.driverKind} size={14} />
    ) : (
      <ProviderInstanceIcon
        iconUrl={providerIconUrl}
        provider={props.providerInstance.driverKind}
        size={14}
        displayName={props.providerInstance.displayName}
        accentColor={props.providerInstance.accentColor}
        showBadge={props.providerInstance.showBadge}
        surfaceColor={palette.stageBackground}
      />
    )
  ) : null;

  const prMark = pr ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={prBadgeLabel ?? undefined}
      hitSlop={6}
      onPress={list.onOpenPullRequests}
      onLongPress={() => undefined}
    >
      <No3yPullRequestMark
        pr={pr}
        palette={palette}
        gap={4}
        textStyle={{ ...NO3Y_FONT.regular, fontSize: 12, lineHeight: 16 }}
      />
    </Pressable>
  ) : null;

  const trailingMarks = (
    <>
      {list?.hasQueuedMessages ? <QueuedMessageIcon selected={selected} /> : null}
      {list?.pinned ? (
        <SymbolView name="pin" size={10} tintColor={palette.faintInk} type="monochrome" />
      ) : null}
      {statusKind === "woke" && list && list.wokeAt !== null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss Woke notification"
          hitSlop={8}
          onPress={list.onAcknowledgeWoke}
        >
          <No3yStatusMark kind="woke" palette={palette} idleMode="dot" />
        </Pressable>
      ) : (
        <No3yStatusMark kind={statusKind} thread={thread} palette={palette} idleMode="dot" />
      )}
    </>
  );

  const accessibilityLabel = useRowAccessibilityLabel(props);

  const rowBody = () => {
    switch (variant) {
      case "slim":
        return (
          <>
            <OneLineTitle title={thread.title} fontSize={14} color={palette.titleInk} />
            {prMark}
            {list?.hasQueuedMessages ? <QueuedMessageIcon selected={selected} /> : null}
            <Text
              style={{
                ...NO3Y_FONT.regular,
                fontSize: 12,
                lineHeight: 16,
                fontVariant: ["tabular-nums"],
                color: palette.faintInk,
              }}
            >
              {props.snoozed && props.snoozeWakeLabelText !== undefined
                ? props.snoozeWakeLabelText
                : props.timeLabel}
            </Text>
          </>
        );
      case "chat":
        return (
          <>
            {/* The empty slot keeps titles aligned while the provider list loads. */}
            {providerMark ?? <View style={{ width: 14, height: 14 }} />}
            <OneLineTitle title={thread.title} fontSize={16} color={palette.titleInk} />
            {trailingMarks}
          </>
        );
      case "projectChild":
      case "card": {
        const modelMark = (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {providerMark}
            <Text
              numberOfLines={1}
              style={{
                maxWidth: 120,
                ...NO3Y_FONT.regular,
                ...CARD_META_TYPE,
                color: palette.metaInk,
              }}
            >
              {no3yModelLabel(thread.modelSelection.model)}
            </Text>
          </View>
        );
        return (
          <>
            <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
              <Text
                numberOfLines={1}
                style={{
                  ...NO3Y_FONT.regular,
                  fontSize: 16,
                  lineHeight: 18,
                  color: palette.titleInk,
                }}
              >
                {thread.title}
              </Text>
              {list?.searchMatch ? (
                <ThreadSearchMatchExcerpt
                  sidebar={false}
                  match={list.searchMatch}
                  query={list.searchQuery ?? ""}
                  selected={selected}
                />
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  height: 18,
                  overflow: "hidden",
                }}
              >
                {variant === "projectChild" ? (
                  modelMark
                ) : (statusKind === "failed" || statusKind === "limited") &&
                  thread.runtime?.lastError ? (
                  // The meta line's own type and ink, as the Mac's card; the status mark carries
                  // the warning colour.
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      ...NO3Y_FONT.regular,
                      ...CARD_META_TYPE,
                      color: palette.metaInk,
                    }}
                  >
                    {thread.runtime.lastError.replace(/\s+/g, " ").trim()}
                  </Text>
                ) : (
                  <>
                    {list?.folderHidden ? null : (
                      <View
                        style={{
                          flexShrink: 1,
                          minWidth: 0,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            flexShrink: 1,
                            ...NO3Y_FONT.regular,
                            ...CARD_META_TYPE,
                            color: palette.metaInk,
                          }}
                        >
                          {list?.projectTitle ?? props.project?.title ?? "No folder"}
                        </Text>
                      </View>
                    )}
                    {prMark}
                    {providerMark || list?.folderHidden ? modelMark : null}
                  </>
                )}
              </View>
            </View>
            {variant === "projectChild" && list?.snoozed && list.snoozeWakeLabelText ? (
              <Text
                numberOfLines={1}
                style={{ ...NO3Y_FONT.regular, fontSize: 12, color: palette.faintInk }}
              >
                {list.snoozeWakeLabelText}
              </Text>
            ) : null}
            {trailingMarks}
          </>
        );
      }
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      {...props.rowAccessibility}
      accessibilityState={{ selected }}
      onPress={props.onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        borderRadius: 14,
        paddingLeft: 8,
        paddingRight: 10,
        paddingVertical: 12,
        backgroundColor: selected
          ? palette.rowSelected
          : pressed
            ? palette.rowPressed
            : "transparent",
      })}
    >
      {rowBody()}
    </Pressable>
  );
}
