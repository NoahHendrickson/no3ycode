import { EnvironmentId, ProviderDriverKind } from "@t3tools/contracts";

import { ForkThreadProviderMark } from "~/custom/ForkThreadProviderMark";
import {
  SidebarV2StatusBadge,
  type SidebarV2TopStatusMark,
} from "~/custom/SidebarV2StatusIndicator";

/** A thread row's mark as ForkThreadHookRow draws it: the provider wearing the thread's status. */
export function threadRowMark(
  provider: "claudeAgent" | "antigravity",
  status: SidebarV2TopStatusMark | null,
  seed: string,
) {
  return (
    <SidebarV2StatusBadge status={{ mark: status, seed, celebrate: false }}>
      <ForkThreadProviderMark
        provider={{
          environmentId: EnvironmentId.make("story"),
          instanceId: provider,
          driver: ProviderDriverKind.make(provider),
        }}
        size="md"
      />
    </SidebarV2StatusBadge>
  );
}
