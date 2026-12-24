/**
 * The provider mark beside a thread's name: the fork's own glyph, or the provider's logo for a
 * driver the fork draws none for. A bot panel's card (BotThreadsCard) ends in it at 12px in a tile, 14px detailed;
 * a conversation's thread row (ForkThreadHookRow) at a subagent line's 16px, wearing its status.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ProviderDriverKind } from "@t3tools/contracts/providerInstance";

import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { serverEnvironment } from "~/state/server";

import type { ForkThreadProvider } from "./forkThreadModel";
import { ForkProviderMarkOr } from "./icons/ModelPickerProviderGlyph";

const MARK_SIZES = {
  xs: { rem: "0.75rem", icon: "size-3" },
  sm: { rem: "0.875rem", icon: "size-3.5" },
  md: { rem: "1rem", icon: "size-4" },
} as const;

export function ForkThreadProviderMark(props: {
  readonly provider: ForkThreadProvider;
  readonly size: keyof typeof MARK_SIZES;
}) {
  const { provider } = props;
  const size = MARK_SIZES[props.size];
  return (
    <ForkProviderMarkOr
      driver={provider.driver}
      size={size.rem}
      fallback={
        provider.driver === null ? null : (
          <ProviderLogo provider={provider} driver={provider.driver} iconClassName={size.icon} />
        )
      }
    />
  );
}

/** The provider's own logo; reads its provider entry only then. */
function ProviderLogo(props: {
  readonly provider: ForkThreadProvider;
  readonly driver: ProviderDriverKind;
  readonly iconClassName: string;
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
      iconClassName={props.iconClassName}
    />
  );
}
