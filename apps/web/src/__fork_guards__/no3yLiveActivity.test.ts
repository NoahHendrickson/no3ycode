// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#no3y-live-activity`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { describe, expect, it } from "vite-plus/test";

function readRepoFile(relativePath: string): string {
  return NodeFS.readFileSync(
    NodeURL.fileURLToPath(new URL(`../../../../${relativePath}`, import.meta.url)),
    "utf8",
  );
}

describe("fork guard: no3y-live-activity", () => {
  it("leaves Live Activity support out of the no3y app's Info.plist", () => {
    const plugin = readRepoFile("apps/mobile/fork/plugins/withoutLiveActivities.cjs");
    expect(plugin).toContain("delete cfg.modResults.NSSupportsLiveActivities;");
    expect(plugin).toContain("delete cfg.modResults.NSSupportsLiveActivitiesFrequentUpdates;");
    const identity = readRepoFile("apps/mobile/fork/identity.ts");
    expect(identity).toMatch(
      /plugin\[0\] === "expo-widgets"\s*\?\s*\["\.\/fork\/plugins\/withoutLiveActivities\.cjs", plugin\]/u,
    );
    expect(identity).toContain("plugins: withoutLiveActivities(");
  });

  it("hides the Live Activity switch in the no3y iOS app's notification settings", () => {
    const settings = readRepoFile(
      "apps/mobile/src/features/settings/SettingsNotificationsRouteScreen.tsx",
    );
    expect(settings).toContain("const hidesLiveActivities = isNo3yIosApp();");
    const gate = settings.indexOf("{hidesLiveActivities ? null : (");
    const row = settings.indexOf("gt`Live Activity Updates`");
    const close = settings.indexOf("</>", row);
    expect(gate).toBeGreaterThan(-1);
    expect(row).toBeGreaterThan(gate);
    expect(settings.slice(row, close)).toContain("{/* fork:begin no3y-live-activity");
  });

  it("sends only alerts from the Mac push service", () => {
    const apns = readRepoFile("apps/mobile/fork/push-service/apns.mts");
    expect(apns).toContain('"apns-push-type": "alert",');
    const service = readRepoFile("apps/mobile/fork/push-service/no3yPush.mts");
    expect(service).not.toMatch(/live-?activit/iu);
  });
});
