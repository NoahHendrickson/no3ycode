import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ServerSettings } from "@t3tools/contracts/settings";
import { isForkProjectLead } from "@t3tools/shared/forkBotTags";
import * as Effect from "effect/Effect";
import type { ProjectionStoreV2Shape } from "./ProjectionStore.ts";

type Settings = Pick<ServerSettings, "backgroundCompactionEnabled">;
type Driver = ProviderDriverKind | undefined;
type FindThread = ProjectionStoreV2Shape["findThread"];

const leadsCompactInBackground = (driver: Driver) => driver === "claudeAgent" || driver === "codex";

/** Project leads on Claude and Codex always compact in the background; the rest follow Labs. */
export const compactsInBackground = (
  settings: Settings,
  thread: Parameters<typeof isForkProjectLead>[0],
  driver: Driver,
) =>
  settings.backgroundCompactionEnabled ||
  (leadsCompactInBackground(driver) && isForkProjectLead(thread));

/** `compactsInBackground` by thread id, which reads the thread only when Labs is off. */
export const readCompactsInBackground = <E, R>(
  getSettings: Effect.Effect<Settings, E, R>,
  findThread: FindThread,
) =>
  Effect.fnUntraced(
    function* (threadId: ThreadId | null, driver: Driver) {
      const settings = yield* getSettings;
      if (settings.backgroundCompactionEnabled) return true;
      if (threadId === null || !leadsCompactInBackground(driver)) return false;
      const thread = yield* findThread(threadId);
      return thread !== null && compactsInBackground(settings, thread, driver);
    },
    Effect.orElseSucceed(() => false),
  );

/** `compactsInBackground` for the event loop every thread shares: one read per thread, then memory. */
export const trackCompactsInBackground = <E, R>(
  getSettings: Effect.Effect<Settings, E, R>,
  findThread: FindThread,
) => {
  const leads = new Map<ThreadId, boolean>();
  return {
    enabled: Effect.fnUntraced(
      function* (threadId: ThreadId, driver: Driver) {
        if (leadsCompactInBackground(driver)) {
          if (!leads.has(threadId)) {
            const thread = yield* findThread(threadId).pipe(Effect.orElseSucceed(() => null));
            if (thread !== null) leads.set(threadId, isForkProjectLead(thread));
          }
          if (leads.get(threadId)) return true;
        }
        return (yield* getSettings).backgroundCompactionEnabled;
      },
      Effect.orElseSucceed(() => false),
    ),
    /** Whether the thread's copy outlives Labs being turned off. */
    keeps: (threadId: ThreadId) => leads.get(threadId) === true,
    observe: (event: OrchestrationV2DomainEvent) => {
      if (event.type === "thread.deleted") leads.delete(event.threadId);
      else if (event.type === "thread.tags-updated" && leads.has(event.threadId))
        leads.set(event.threadId, isForkProjectLead(event.payload));
    },
  };
};
