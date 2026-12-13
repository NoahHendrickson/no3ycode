/* fork:begin fork-provider-marks — see .fork/customizations.yaml#fork-provider-marks */
import { forkProviderMark } from "@t3tools/client-runtime/state/provider-instance-display";
import { createThreadRowProviderInstanceResolver } from "@t3tools/client-runtime/state/thread-provider-instance";
import { ProviderInstanceId } from "@t3tools/contracts";
/* fork:end fork-provider-marks */
import { EnvironmentId, ThreadId, type ServerConfig } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import { Atom, AtomRegistry } from "effect/reactivity";

import { computeThreadMoveAvailability, createThreadMovePlanner } from "./threadOrder";
import { makeThreadShellFixture } from "../../test-fixtures";
import { createThreadListEnvironmentsAtom } from "../../state/thread-list-environments";

function makeConfig(
  providers: ReadonlyArray<{
    readonly instanceId: string;
    readonly driver: string;
    readonly displayName?: string;
    readonly accentColor?: string;
  }>,
): ServerConfig {
  return {
    providers: providers.map((provider) => ({ enabled: true, ...provider })),
    environment: { capabilities: {}, platform: { machine: "laptop" } },
    settings: {},
  } as unknown as ServerConfig;
}

/* fork:begin fork-provider-marks — see .fork/customizations.yaml#fork-provider-marks */
it("uses the target machine's driver for a custom instance, even when its name suggests another provider", () => {
  const here = EnvironmentId.make("here");
  const there = EnvironmentId.make("there");
  const instanceId = ProviderInstanceId.make("codex-work");
  const resolve = createThreadRowProviderInstanceResolver(
    new Map([
      [here, makeConfig([{ instanceId, driver: "codex" }]).providers],
      [there, makeConfig([{ instanceId, driver: "claudeAgent" }]).providers],
    ]),
  );
  const mark = (environmentId: EnvironmentId) =>
    forkProviderMark(
      resolve(
        makeThreadShellFixture({
          environmentId,
          modelSelection: { instanceId, model: "shared-model" },
        }),
      )?.driverKind,
    );
  expect(mark(here)).toBe("cloud");
  expect(mark(there)).toBe("mascot");
  expect(mark(EnvironmentId.make("offline"))).toBeNull();
});
/* fork:end fork-provider-marks */

describe("thread list reorder availability", () => {
  it.each(["active", "pinned"] as const)(
    "updates %s moves on disconnect and reconnect without changing cached config",
    (section) => {
      const onlineId = EnvironmentId.make("online");
      const offlineId = EnvironmentId.make("offline");
      const config = makeConfig([{ instanceId: "codex", driver: "codex" }]);
      const configs = Atom.make<ReadonlyMap<EnvironmentId, ServerConfig>>(
        new Map([
          [onlineId, config],
          [offlineId, config],
        ]),
      );
      const connected = Atom.make<ReadonlyArray<EnvironmentId>>([onlineId, offlineId]);
      const environments = createThreadListEnvironmentsAtom(configs, connected);
      const registry = AtomRegistry.make();
      registry.mount(environments);
      try {
        const ordered = [onlineId, offlineId].map((environmentId, index) =>
          makeThreadShellFixture({
            environmentId,
            id: ThreadId.make(`thread-${index}`),
            pinnedAt: section === "pinned" ? "2026-09-02T00:00:00.000Z" : null,
          }),
        );
        const movedId = `${onlineId}:thread-0`;
        const plannerInput = () => {
          const current = registry.get(environments);
          return {
            ordered,
            section,
            reorderableEnvironmentIds:
              section === "pinned"
                ? current.pinReorderEnvironmentIds
                : current.activeReorderEnvironmentIds,
          };
        };
        // Active rows sort by an implied key, so moving past an unarranged row writes only the mover.
        const expectMoveDown = (neighborWritable: boolean) => {
          const movable = section === "active" || neighborWritable;
          expect(createThreadMovePlanner(plannerInput())(movedId, "down")?.length).toBe(
            movable ? (section === "active" ? 1 : 2) : undefined,
          );
          expect(computeThreadMoveAvailability(plannerInput()).get(movedId)?.canMoveDown).toBe(
            movable,
          );
        };
        expectMoveDown(true);
        const before = registry.get(environments);

        registry.set(connected, [onlineId]);

        expectMoveDown(false);
        expect(registry.get(environments).pinningEnvironmentIds.has(offlineId)).toBe(true);
        expect(registry.get(environments).settlementEnvironmentIds.has(offlineId)).toBe(true);
        expect(registry.get(environments).providersByEnvironmentId.get(offlineId)).toBe(
          before.providersByEnvironmentId.get(offlineId),
        );

        const keyedInput = {
          ...plannerInput(),
          ordered: ordered.map((row, index) => ({
            ...row,
            pinOrderKey: section === "pinned" ? (index === 0 ? "bb" : "dd") : null,
            activeOrderKey: section === "active" ? (index === 0 ? "bb" : "dd") : null,
          })),
        };
        expect(createThreadMovePlanner(keyedInput)(movedId, "down")).toEqual([
          expect.objectContaining({ id: movedId }),
        ]);
        expect(createThreadMovePlanner(keyedInput)(`${offlineId}:thread-1`, "up")).toBeNull();
        expect(computeThreadMoveAvailability(keyedInput).get(movedId)?.canMoveDown).toBe(true);
        expect(computeThreadMoveAvailability(keyedInput).get(`${offlineId}:thread-1`)).toEqual({
          canMoveUp: false,
          canMoveDown: false,
        });

        const updatedConfig = {
          ...config,
          settings: {
            ...config.settings,
            snoozePresets: [{ kind: "after" as const, minutes: 90 }],
          },
        };
        registry.set(
          configs,
          new Map([
            [onlineId, config],
            [offlineId, updatedConfig],
          ]),
        );

        const updated = registry.get(environments);
        expect(updated.snoozePresetsByEnvironmentId.get(offlineId)).toEqual(
          updatedConfig.settings.snoozePresets,
        );
        expect(updated.pinReorderEnvironmentIds.has(offlineId)).toBe(false);
        expect(updated.activeReorderEnvironmentIds.has(offlineId)).toBe(false);
        expectMoveDown(false);

        registry.set(
          configs,
          new Map([
            [onlineId, config],
            [
              offlineId,
              {
                ...updatedConfig,
                settings: {
                  ...updatedConfig.settings,
                  snoozePresets: updatedConfig.settings.snoozePresets.map((preset) => ({
                    ...preset,
                  })),
                },
              },
            ],
          ]),
        );
        expect(registry.get(environments)).toBe(updated);

        registry.set(connected, [onlineId, offlineId]);

        expectMoveDown(true);
        expect(registry.get(environments).snoozePresetsByEnvironmentId.get(offlineId)).toBe(
          updated.snoozePresetsByEnvironmentId.get(offlineId),
        );

        registry.set(configs, new Map([[onlineId, config]]));

        expectMoveDown(false);
      } finally {
        registry.dispose();
      }
    },
  );
});
