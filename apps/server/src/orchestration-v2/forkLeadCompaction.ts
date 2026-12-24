import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";
import type { ServerSettings } from "@t3tools/contracts/settings";
import { isForkProjectLead } from "@t3tools/shared/forkBotTags";
import * as Effect from "effect/Effect";
import type { ProjectionStoreV2Shape } from "./ProjectionStore.ts";

type Settings = Pick<ServerSettings, "backgroundCompactionEnabled">;
type Driver = ProviderDriverKind | undefined;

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
  findThread: ProjectionStoreV2Shape["findThread"],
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
