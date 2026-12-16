/**
 * Coordinator threads — see `.fork/customizations.yaml#fork-coordinator-threads`. An ordinary
 * thread that can work directly and bring in inline subagents. The
 * switch is the `coordinator` tag (what is one: shared forkBotTags isForkCoordinatorThread); the
 * standing rules travel as the owner's message when it is switched on. Shared with iOS.
 */
import { type EnvironmentId, type MessageId } from "@t3tools/contracts";
import {
  FORK_COORDINATOR_RULE,
  canForkCoordinate,
  forkBotWorkOwner,
  isForkCoordinatorThread,
} from "@t3tools/shared/forkBotTags";

import { isForkDelegatedTaskChildOf } from "./forkWorkReports.ts";
import type { StartThreadTurnInput } from "./operations/commands.ts";

type CoordinatorShell = Parameters<typeof canForkCoordinate>[0];

/** The threads that still get the "needs input" line at a coordinator's timeline end: all but its
    own delegate_task children whose open request is a question, which has a card in its
    conversation. A child's wait on a sign-in link is no request, so it keeps its line. */
export function coordinatorChildInputs<
  T extends {
    readonly id: string;
    readonly lineage: CoordinatorShell["lineage"];
    readonly hasPendingApprovals: boolean;
    readonly source: { readonly pendingRuntimeRequest?: { readonly kind: string } | null };
  },
>(coordinatorId: string, children: ReadonlyArray<T>): ReadonlyArray<T> {
  return children.filter(
    (child) =>
      child.hasPendingApprovals ||
      child.source.pendingRuntimeRequest?.kind !== "user_input" ||
      !isForkDelegatedTaskChildOf(child, coordinatorId),
  );
}

/** A standalone coordinator, outside any project. */
export function isListedCoordinator(thread: {
  readonly archivedAt: string | null;
  readonly lineage: CoordinatorShell["lineage"];
  readonly source: Omit<CoordinatorShell, "lineage">;
}): boolean {
  return (
    thread.archivedAt === null &&
    thread.source.forkWorkOwner === undefined &&
    forkBotWorkOwner(thread.source.tags) === null &&
    isForkCoordinatorThread({ ...thread.source, lineage: thread.lineage })
  );
}

/** Web partitions the ordinary roster into shelves after separating coordinator cards. */
export function isCoordinatorCard(
  thread: Parameters<typeof isListedCoordinator>[0] & {
    readonly settledOverride?: "settled" | "active" | null;
  },
): boolean {
  return thread.settledOverride !== "settled" && isListedCoordinator(thread);
}

/** The Coordinators section's threads, oldest first so a coordinator keeps its place. */
export function listSidebarCoordinators<
  T extends Parameters<typeof isCoordinatorCard>[0] & { readonly createdAt: string },
>(threads: ReadonlyArray<T>): T[] {
  return threads
    .filter(isCoordinatorCard)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

/** Where the menu would offer "Make coordinator": a thread that can coordinate and does not yet. */
export function canStartCoordinating(shell: CoordinatorShell): boolean {
  return canForkCoordinate(shell) && !isForkCoordinatorThread(shell);
}

/** The thread menu's switch item; picking it flips the thread's coordinating. */
export const COORDINATOR_MENU_ID = "coordinator" as const;

/** Which way the thread's switch goes; null where the thread cannot coordinate. */
export function coordinatorSwitchOf(shell: CoordinatorShell): "start" | "stop" | null {
  if (!canForkCoordinate(shell)) return null;
  return isForkCoordinatorThread(shell) ? "stop" : "start";
}

export const COORDINATOR_SWITCH_LABELS = {
  start: "Make coordinator",
  stop: "Stop coordinating",
} as const;

/** The thread menu's switch, as a spreadable list: empty where the thread cannot coordinate. */
export function coordinatorMenuItems(shell: CoordinatorShell, canOperate: boolean) {
  const direction = coordinatorSwitchOf(shell);
  if (direction === null) return [];
  return [
    {
      id: COORDINATOR_MENU_ID,
      label: COORDINATOR_SWITCH_LABELS[direction],
      disabled: !canOperate,
    },
  ];
}

/** The owner's message that switches coordinating on. */
export const COORDINATOR_START_MESSAGE = `${FORK_COORDINATOR_RULE}\n\nReply only "Coordinating." to this message.`;

export const COORDINATOR_START_BEFORE_TASK_MESSAGE = `${FORK_COORDINATOR_RULE}\n\nMy first task follows. Reply only "Coordinating." to this message.`;

/** The owner's message that switches coordinating off. */
export const COORDINATOR_STOP_MESSAGE = `You are no longer this thread's coordinator. Stop using coordinator memory and its standing directions. Continue as a normal thread. Reply in one line.`;

/** A turn start as the environment's startTurn command takes it. */
export type StartTurnCommand = {
  readonly environmentId: EnvironmentId;
  readonly input: StartThreadTurnInput;
};

/** A new-thread draft switched to coordinating sends its first message as two turns: the rules
    create the thread (with the draft's bootstrap), and the owner's own message queues behind
    them. Only the task seeds the title. */
export function coordinatorFirstSendTurns(
  command: StartTurnCommand,
  rulesMessageId: MessageId,
): { readonly rules: StartTurnCommand; readonly task: StartTurnCommand } {
  const { message, bootstrap, dispatchMode: _dispatchMode, titleSeed, ...rest } = command.input;
  // Both turns carry the draft's send time, and the server lists messages by createdAt, then by
  // their (random) ids, so the rules go a millisecond earlier to always show first.
  const rulesCreatedAt =
    rest.createdAt === undefined
      ? {}
      : // oxlint-disable-next-line effecttsgo/global-date -- this module uses Node APIs outside an Effect runtime
        { createdAt: new Date(Date.parse(rest.createdAt) - 1).toISOString() };
  return {
    rules: {
      environmentId: command.environmentId,
      input: {
        ...rest,
        ...rulesCreatedAt,
        message: {
          messageId: rulesMessageId,
          role: "user",
          text: COORDINATOR_START_BEFORE_TASK_MESSAGE,
          attachments: [],
        },
        ...(bootstrap === undefined ? {} : { bootstrap }),
      },
    },
    task: {
      environmentId: command.environmentId,
      input: {
        ...rest,
        message,
        ...(titleSeed === undefined ? {} : { titleSeed }),
        dispatchMode: "queue",
      },
    },
  };
}

type Outcome = { readonly _tag: string };

/** A coordinator draft's first send: the rules create the thread, the tag makes it a coordinator,
    then the owner's task follows. A failed step stops it, so the composer keeps the task in the
    draft and reports the failure; only a sent task clears the switch. A retry after the rules
    went out (they created the thread) sends only the tag and the task. */
export async function sendCoordinatorFirstTurn<R extends Outcome, T extends Outcome>(
  turns: ReturnType<typeof coordinatorFirstSendTurns>,
  steps: {
    readonly rulesSent: boolean;
    readonly startTurn: (command: StartTurnCommand) => Promise<R>;
    readonly rulesDone: () => void;
    readonly tag: () => Promise<T>;
    readonly sent: () => void;
  },
): Promise<R | T> {
  if (!steps.rulesSent) {
    const rules = await steps.startTurn(turns.rules);
    if (rules._tag !== "Success") return rules;
    steps.rulesDone();
  }
  // Rules on an untagged thread make no coordinator; the task waits in the draft instead.
  const tagged = await steps.tag();
  if (tagged._tag !== "Success") return tagged;
  const task = await steps.startTurn(turns.task);
  if (task._tag === "Success") steps.sent();
  return task;
}

/** Switching a thread's coordinating on or off: tags or untags the thread, then tells it. When the
    telling fails the tag goes back, so the thread never coordinates without its rules or keeps
    them untagged (each command reports its own failure). */
export async function switchCoordinator(
  on: boolean,
  steps: {
    readonly setTag: (tagged: boolean) => Promise<Outcome>;
    readonly tell: () => Promise<boolean>;
  },
): Promise<void> {
  if ((await steps.setTag(on))._tag !== "Success") return;
  if (!(await steps.tell())) await steps.setTag(!on);
}
