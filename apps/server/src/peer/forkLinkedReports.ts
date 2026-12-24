import { type EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { forkBotPeers, isForkProjectLead } from "@t3tools/shared/forkBotTags";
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
    const followers = yield* FiberMap.make<{
      lead: ThreadId;
      environmentId: EnvironmentId;
      children: ReadonlySet<ThreadId>;
    }>();
    const refresh = Effect.fn("ForkLinkedReports.refresh")(
      function* (lead: ThreadId) {
        const shell = yield* threads.getThreadShell(lead);
        const sources =
          shell !== null &&
          shell.archivedAt === null &&
          shell.deletedAt === null &&
          isForkProjectLead(shell)
            ? (shell.forkReportSources ?? [])
            : [];
        const start = new Set(forkBotPeers(sources));
        for (const [key] of followers) {
          if (key.lead !== lead) continue;
          // An added child may have asked a question before the lead registered its source.
          const children = sources.filter((source) => source.environmentId === key.environmentId);
          if (
            children.length === key.children.size &&
            children.every((source) => key.children.has(source.threadId))
          ) {
            start.delete(key.environmentId);
          } else {
            yield* FiberMap.remove(followers, key);
          }
        }
        for (const environmentId of start) {
          const children = new Set(
            sources
              .filter((source) => source.environmentId === environmentId)
              .map((source) => source.threadId),
          );
          yield* FiberMap.run(
            followers,
            { lead, environmentId, children },
            relay.reports({ environmentId, threadId: lead, ownerEnvironmentId: here }).pipe(
              Stream.runForEach((report) =>
                Effect.gen(function* () {
                  if (
                    links.disabled === undefined &&
                    Option.isSome(yield* links.get(environmentId))
                  ) {
                    yield* reports.receive(lead, environmentId, report);
                  }
                }),
              ),
              Effect.ignore,
              Effect.repeat({ schedule: Schedule.spaced("15 seconds") }),
            ),
          );
        }
      },
      Effect.catchCause((cause) => Effect.logWarning("fork-linked-work.follow-failed", { cause })),
    );
    yield* forkParked(
      Stream.runForEach(threads.streamDomainEvents, (event) => {
        switch (event.type) {
          case "thread.tags-updated":
          case "thread.unarchived":
            return event.payload.forkReportSources?.length ? refresh(event.threadId) : Effect.void;
          case "thread.project-updated":
          case "thread.archived":
          case "thread.deleted":
            return refresh(event.threadId);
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
      WHERE archived_at IS NULL AND deleted_at IS NULL AND json_array_length(payload_json, '$.forkReportSources') > 0`;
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
