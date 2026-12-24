// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
import * as NodeFS from "node:fs";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";
import { hasRemoteAddress, savedAddressesKnownFor } from "../custom/linkAccess";

it("only mints a pairing code when every saved origin belongs to the same target", () => {
  const environmentId = EnvironmentId.make("worker");
  const target = { environmentId, urls: ["https://pc.example", "https://pc.lan:8443/"] };
  const saved = { environmentId, urls: ["https://pc.example:443/", "https://pc.lan:8443"] };
  expect(savedAddressesKnownFor(target, [saved])).toBe(true);
  expect(
    savedAddressesKnownFor(target, [{ ...saved, environmentId: EnvironmentId.make("other") }]),
  ).toBe(false);
  expect(savedAddressesKnownFor(target, [{ environmentId, urls: ["https://pc.example"] }])).toBe(
    false,
  );
  expect(hasRemoteAddress(["http://127.0.0.1:9000", "http://[::1]"])).toBe(false);
  expect(hasRemoteAddress(target.urls)).toBe(true);
});

it("keeps the outgoing source and target in both settings views", () => {
  const settings = (name: string) =>
    NodeFS.readFileSync(
      new URL(`../components/settings/${name}.tsx`, import.meta.url),
      "utf8",
    ).replace(/\s+/gu, " ");
  expect(settings("LinkedEnvironmentsSettings")).toContain(
    "<ChangeLinkAccess environmentId={environmentId} link={link}",
  );
  expect(settings("EnvironmentsMapDetails")).toContain("onRequest={() => onChangeAccess(edge)}");
  expect(settings("EnvironmentsMap")).toContain(
    "environmentId: edge.sourceEnvironmentId, open: true, prefill: { changeAccess: edge.link }",
  );
});
