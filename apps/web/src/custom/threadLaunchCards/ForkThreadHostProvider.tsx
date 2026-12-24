/**
 * A conversation's thread host, set around its timeline — see
 * `.fork/customizations.yaml#fork-thread-launch-cards`. While a host's conversation shows it also
 * holds the host's thread family (`#fork-panel-trimmed-children`): its rows read their threads'
 * shells, panel open or not.
 */
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ReactNode } from "react";

import { useHeldBotWork } from "../bots/useHeldBotWork";
import { type ForkThreadHost, ForkThreadHostContext } from "./forkThreadHost";

function HeldHostFamily(props: { readonly hostRef: ScopedThreadRef }) {
  useHeldBotWork(props.hostRef);
  return null;
}

export function ForkThreadHostProvider(props: {
  readonly host: ForkThreadHost | null;
  readonly children: ReactNode;
}) {
  return (
    <ForkThreadHostContext value={props.host}>
      {props.host === null ? null : <HeldHostFamily hostRef={props.host.hostRef} />}
      {props.children}
    </ForkThreadHostContext>
  );
}
