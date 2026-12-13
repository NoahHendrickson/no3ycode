// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import { expect, it } from "vite-plus/test";

it("changes just the selected outgoing link from the list or map, with a session warning", () => {
  const settings = (name: string) =>
    NodeFS.readFileSync(
      new URL(`../components/settings/${name}.tsx`, import.meta.url),
      "utf8",
    ).replace(/\s+/gu, " ");
  const list = settings("LinkedEnvironmentsSettings");
  expect(list).toContain("<ChangeLinkAccess environmentId={environmentId} link={link}");
  expect(settings("EnvironmentsMapDetails")).toContain(
    "<ChangeLinkAccess environmentId={edge.sourceEnvironmentId} link={link}",
  );
  expect(list).toContain("choice: link.environmentId, existing: link");
  expect(list).toContain("existing?.access !== access");
  expect(list).toContain("Linking again starts a new session");
});
