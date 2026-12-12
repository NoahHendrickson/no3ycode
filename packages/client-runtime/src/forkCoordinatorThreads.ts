/**
 * Coordinator threads — see `.fork/customizations.yaml#fork-coordinator-threads`. An ordinary
 * thread switched to handing its work to delegated children, which its Threads panel lists. The
 * switch is the `coordinator` tag (what is one: shared forkBotTags isForkCoordinatorThread); the
 * standing rules travel as the owner's message when it is switched on. Shared with iOS.
 */
import {
  type EnvironmentId,
  type MessageId,
  type OrchestrationV2ThreadShell,
  isListedThreadLineage,
} from "@t3tools/contracts";
import {
  FORK_BOT_QUIET_REPLY,
  isForkBotThread,
  forkBotWorkOwner,
  isForkCoordinatorThread,
} from "@t3tools/shared/forkBotTags";

import { isForkDelegatedTaskChildOf } from "./forkWorkReports.ts";
import type { StartThreadTurnInput } from "./operations/commands.ts";

type CoordinatorShell = Pick<OrchestrationV2ThreadShell, "tags" | "lineage" | "forkWorkOwner">;

/** A listed thread that is no bot (a sprint), nor a bot's work: those coordinate by their own rules. */
function canCoordinate(shell: CoordinatorShell): boolean {
  return (
    !isForkBotThread(shell.tags) &&
    shell.forkWorkOwner === undefined &&
    forkBotWorkOwner(shell.tags) === null &&
    isListedThreadLineage(shell.lineage)
  );
}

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

/** A coordinator the sidebar's Coordinators section lists, and so none of its thread groups. */
export function isListedCoordinator(thread: {
  readonly archivedAt: string | null;
  readonly lineage: CoordinatorShell["lineage"];
  readonly source: { readonly tags?: ReadonlyArray<string> | undefined };
}): boolean {
  return (
    thread.archivedAt === null &&
    isForkCoordinatorThread({ tags: thread.source.tags, lineage: thread.lineage })
  );
}

/** The Coordinators section's threads, oldest first so a coordinator keeps its place. */
export function listSidebarCoordinators<
  T extends Parameters<typeof isListedCoordinator>[0] & { readonly createdAt: string },
>(threads: ReadonlyArray<T>): T[] {
  return threads
    .filter(isListedCoordinator)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

/** Where the menu would offer "Make coordinator": a thread that can coordinate and does not yet. */
export function canStartCoordinating(shell: CoordinatorShell): boolean {
  return canCoordinate(shell) && !isForkCoordinatorThread(shell);
}

/** The thread menu's switch item; picking it flips the thread's coordinating. */
export const COORDINATOR_MENU_ID = "coordinator" as const;

/** Which way the thread's switch goes; null where the thread cannot coordinate. */
export function coordinatorSwitchOf(shell: CoordinatorShell): "start" | "stop" | null {
  if (!canCoordinate(shell)) return null;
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

const RULES = `You are now this thread's coordinator. Until I switch it off:

- Hand real work to children with \`delegate_task\`. Don't list or link them; say briefly what you started.
- Keep your turns short and never wait on a child; its completion wakes you. If it just did what I answered, reply exactly "${FORK_BOT_QUIET_REPLY}"; else report it in a line.
- Run children in parallel only when their scopes don't overlap; in turn on the same part of a file. Each makes targeted edits and touches git only for its own files.
- If my instructions settle a child's question, answer it with \`t3_pending_request\`. Else never ask me it yourself or restate the question; reply exactly "${FORK_BOT_QUIET_REPLY}" (I answer on its card).`;

/** The owner's message that switches coordinating on. */
export const COORDINATOR_START_MESSAGE = `${RULES}\n\nReply in one line that you're coordinating.`;

/** The same rules when the owner's first task is queued right behind them, so the turn they cost
    stays one word. */
export const COORDINATOR_START_BEFORE_TASK_MESSAGE = `${RULES}\n\nMy first task is my next message. Reply only "Coordinating." to this one.`;

/** The owner's message that switches coordinating off. */
export const COORDINATOR_STOP_MESSAGE = `You are no longer this thread's coordinator. Do the work directly again; use children only when they clearly help. Reply in one line.`;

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
      : // @effect-diagnostics-next-line globalDate:off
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
