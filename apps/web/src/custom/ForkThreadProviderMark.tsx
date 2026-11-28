/**
 * The provider mark beside a thread's name, 14px: the fork's own glyph, or the provider's logo
 * for a driver the fork draws none for. A bot panel's row (BotThreadsCompactRow) and a
 * conversation's thread row (ForkThreadHookRow) both lead with it.
 */
import { useAtomValue } from "@effect/atom-react";
import type { ProviderDriverKind } from "@t3tools/contracts";

import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { serverEnvironment } from "~/state/server";

import type { ForkThreadModel } from "./ForkSubagentGroup";
import { ForkProviderMarkOr } from "./icons/ModelPickerProviderGlyph";

export function ForkThreadProviderMark(props: { readonly model: ForkThreadModel }) {
  const { model } = props;
  return (
    <ForkProviderMarkOr
      driver={model.driver}
      size="0.875rem"
      fallback={model.driver === null ? null : <ProviderLogo model={model} driver={model.driver} />}
    />
  );
}

/** The provider's own logo; reads its provider entry only then. */
function ProviderLogo(props: {
  readonly model: ForkThreadModel;
  readonly driver: ProviderDriverKind;
}) {
  const { environmentId, instanceId } = props.model;
  const provider = useAtomValue(serverEnvironment.providersValueAtom(environmentId), (all) =>
    all?.find((candidate) => candidate.instanceId === instanceId),
  );
  return (
    <ProviderInstanceIcon
      driverKind={props.driver}
      displayName={provider?.displayName ?? props.model.label}
      accentColor={provider?.accentColor}
      acpRegistryIconUrl={provider?.iconUrl}
      className="z-auto"
      iconClassName="size-3.5"
    />
  );
}
