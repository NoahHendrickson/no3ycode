/**
 * The provider mark beside a thread's name, 14px: the fork's own glyph, or the provider's logo
 * for a driver the fork draws none for. A bot panel's row (BotThreadsCompactRow) and a
 * conversation's thread row (ForkThreadHookRow) both lead with it.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ProviderDriverKind } from "@t3tools/contracts";

import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { serverEnvironment } from "~/state/server";

import type { ForkThreadProvider } from "./forkThreadModel";
import { ForkProviderMarkOr } from "./icons/ModelPickerProviderGlyph";

export function ForkThreadProviderMark(props: { readonly provider: ForkThreadProvider }) {
  const { provider } = props;
  return (
    <ForkProviderMarkOr
      driver={provider.driver}
      size="0.875rem"
      fallback={
        provider.driver === null ? null : (
          <ProviderLogo provider={provider} driver={provider.driver} />
        )
      }
    />
  );
}

/** The provider's own logo; reads its provider entry only then. */
function ProviderLogo(props: {
  readonly provider: ForkThreadProvider;
  readonly driver: ProviderDriverKind;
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
      iconClassName="size-3.5"
    />
  );
}
