import type { PeerLinkSummary } from "@t3tools/contracts/peerLink";
import { isLocalLoopbackHost } from "@t3tools/shared/hostClassification";

export function hasRemoteAddress(urls: readonly string[]) {
  return urls.some((url) => {
    const parsed = URL.parse(url);
    return parsed !== null && !isLocalLoopbackHost(parsed.hostname);
  });
}

// The source's saved addresses alone must never authorize minting on another machine.
export function savedAddressesKnownFor(
  target: Pick<PeerLinkSummary, "environmentId" | "urls">,
  machines: readonly Pick<PeerLinkSummary, "environmentId" | "urls">[],
) {
  const machine = machines.find((item) => item.environmentId === target.environmentId);
  if (!machine || target.urls.length === 0) return false;
  const known = new Set(machine.urls.map((url) => URL.parse(url)?.origin));
  return target.urls.every((url) => {
    const origin = URL.parse(url)?.origin;
    return origin !== undefined && origin !== "null" && known.has(origin);
  });
}
