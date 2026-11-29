/**
 * A coordinator's first send from the outbox — see `.fork/customizations.yaml#fork-coordinator-threads`.
 * As web's draft toggle: the rules create the thread, the tag makes it a coordinator, then the
 * owner's task queues behind the rules (shared coordinatorFirstSendTurns). Each step has its own
 * command id, so a resend after a failed step is replayed by the server for the steps it took.
 */
import {
  coordinatorFirstSendTurns,
  type StartTurnCommand,
} from "@t3tools/client-runtime/fork-coordinator-threads";
import { CommandId, MessageId } from "@t3tools/contracts";
import { FORK_COORDINATOR_TAG } from "@t3tools/shared/forkBotTags";

import type { QueuedThreadMessage } from "../src/state/thread-outbox-model";

export type No3yFirstSendStep =
  | { readonly _tag: "turn"; readonly command: StartTurnCommand }
  | {
      readonly _tag: "tag";
      readonly command: {
        readonly environmentId: QueuedThreadMessage["environmentId"];
        readonly input: {
          readonly commandId: CommandId;
          readonly threadId: QueuedThreadMessage["threadId"];
          readonly tag: string;
          readonly tagged: true;
        };
      };
    };

/** The rules turn's message, the coordinator thread's first. */
export function no3yCoordinatorRulesMessageId(message: QueuedThreadMessage): MessageId {
  return MessageId.make(`${message.messageId}:coordinator-rules`);
}

/** The steps a queued new task sends before its own turn, and that turn; none for a plain task. */
export function no3yFirstSend(
  message: QueuedThreadMessage,
  launch: StartTurnCommand,
): { readonly prelude: ReadonlyArray<No3yFirstSendStep>; readonly send: StartTurnCommand } {
  if (message.coordinator !== true) return { prelude: [], send: launch };
  const turns = coordinatorFirstSendTurns(launch, no3yCoordinatorRulesMessageId(message));
  return {
    prelude: [
      {
        _tag: "turn",
        command: {
          environmentId: turns.rules.environmentId,
          input: {
            ...turns.rules.input,
            commandId: CommandId.make(`${message.commandId}:coordinator-rules`),
          },
        },
      },
      {
        _tag: "tag",
        command: {
          environmentId: message.environmentId,
          input: {
            commandId: CommandId.make(`${message.commandId}:coordinator-tag`),
            threadId: message.threadId,
            tag: FORK_COORDINATOR_TAG,
            tagged: true,
          },
        },
      },
    ],
    send: turns.task,
  };
}

/** The message whose arrival ends a new task's "preparing": a coordinator thread starts with its
    rules, and its task may never arrive (handed back to the thread when a later step fails). */
export function no3yCreationMessageId(message: QueuedThreadMessage): MessageId {
  return message.coordinator === true ? no3yCoordinatorRulesMessageId(message) : message.messageId;
}
