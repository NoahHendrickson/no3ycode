/**
 * The provider mark beside a thread's name: the fork's own glyph, or the provider's logo for a
 * driver the fork draws none for. A bot panel's row (BotThreadsCompactRow) leads with it at 14px;
 * a conversation's thread row (ForkThreadHookRow) at a subagent line's 16px, wearing its status.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ProviderDriverKind } from "@t3tools/contracts";

import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { serverEnvironment } from "~/state/server";

import type { ForkThreadProvider } from "./forkThreadModel";
import { ForkProviderMarkOr } from "./icons/ModelPickerProviderGlyph";

export function ForkThreadProviderMark(props: {
  readonly provider: ForkThreadProvider;
  readonly size?: "sm" | "md" | undefined;
}) {
  const { provider } = props;
  const md = props.size === "md";
  return (
    <ForkProviderMarkOr
      driver={provider.driver}
      size={md ? "1rem" : "0.875rem"}
      fallback={
        provider.driver === null ? null : (
          <ProviderLogo provider={provider} driver={provider.driver} md={md} />
        )
      }
    />
  );
}

/** The provider's own logo; reads its provider entry only then. */
function ProviderLogo(props: {
  readonly provider: ForkThreadProvider;
  readonly driver: ProviderDriverKind;
  readonly md: boolean;
}) {
  const { environmentId, instanceId } = props.provider;
  const entry = useAtomValue(serverEnvironment.providersValueAtom(environmentId), (all) =>
    all?.find((candidate) => candidate.instanceId === instanceId),
  );
  return (
    <ProviderInstanceIcon
      driverKind={props.driver}
      displayName={entry?.displayName ?? props.driver}
      accentColor={entry?.accentColor}
      acpRegistryIconUrl={entry?.iconUrl}
      className="z-auto"
      iconClassName={props.md ? "size-4" : "size-3.5"}
    />
  );
}
