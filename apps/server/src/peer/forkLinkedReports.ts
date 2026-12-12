import { ThreadId } from "@t3tools/contracts";
import {
  forkBotPeers,
  forkRemoteOwner,
  isForkProjectLead,
  FORK_BOT_PEER_PREFIX,
} from "@t3tools/shared/forkBotTags";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";
import { ServerEnvironment } from "../environment/ServerEnvironment.ts";
import { ForkBotWorkReports } from "../orchestration-v2/forkBotWorkReports.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { forkParked } from "../serverActivation.ts";
import { PeerThreadRelay } from "./PeerThreadRelay.ts";
import { PeerLinks } from "./PeerLinks.ts";

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const reports = yield* ForkBotWorkReports;
    const threads = yield* ThreadManagementService;
    const relay = yield* PeerThreadRelay;
    const links = yield* PeerLinks;
    const sql = yield* SqlClient.SqlClient;
    const here = yield* (yield* ServerEnvironment).getEnvironmentId;
    const followers = yield* FiberMap.make<ThreadId>();
    const refresh = Effect.fn("ForkLinkedReports.refresh")(
      function* (lead: ThreadId) {
        const shell = yield* threads.getThreadShell(lead);
        const peers =
          shell !== null &&
          shell.archivedAt === null &&
          shell.deletedAt === null &&
          isForkProjectLead(shell)
            ? forkBotPeers(shell.tags)
            : [];
        if (peers.length === 0) return yield* FiberMap.remove(followers, lead);
        yield* FiberMap.run(
          followers,
          lead,
          Effect.forEach(
            peers,
            (environmentId) =>
              relay.reports({ environmentId, threadId: forkRemoteOwner(here, lead) }).pipe(
                Stream.runForEach((report) =>
                  Effect.gen(function* () {
                    if ((yield* links.enabled) && Option.isSome(yield* links.get(environmentId))) {
                      yield* reports.receive(lead, environmentId, report);
                    }
                  }),
                ),
                Effect.ignore,
                Effect.repeat({ schedule: Schedule.spaced("15 seconds") }),
              ),
            { concurrency: "unbounded", discard: true },
          ),
        );
      },
      Effect.catchCause((cause) => Effect.logWarning("fork-linked-work.follow-failed", { cause })),
    );
    yield* forkParked(
      Stream.runForEach(threads.streamDomainEvents, (event) => {
        switch (event.type) {
          case "thread.tags-updated":
          case "thread.unarchived":
            return refresh(event.threadId);
          case "thread.archived":
          case "thread.deleted":
            return FiberMap.remove(followers, event.threadId);
          default:
            return Effect.void;
        }
      }),
    );
    yield* forkParked(
      Effect.gen(function* () {
        const rows = yield* sql<{
          thread_id: string;
        }>`SELECT thread_id FROM orchestration_v2_projection_threads
      WHERE archived_at IS NULL AND deleted_at IS NULL AND instr(payload_json, ${FORK_BOT_PEER_PREFIX}) > 0`;
        yield* Effect.forEach(rows, (row) => refresh(ThreadId.make(row.thread_id)), {
          discard: true,
        });
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("fork-linked-work.restore-failed", { cause }),
        ),
      ),
    );
  }),
);
