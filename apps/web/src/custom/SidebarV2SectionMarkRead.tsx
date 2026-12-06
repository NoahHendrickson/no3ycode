/**
 * A section header's "Mark all as read", first among its hover controls and only while the section
 * has something unread — see `.fork/customizations.yaml#sidebar-section-mark-read`.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  type EnvironmentThreadShell,
  scopeThreadShell,
} from "@t3tools/client-runtime/state/models";
import { selectEnvironmentQueryData } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useGT } from "gt-react";
import { createContext, use } from "react";

import { MenuItem } from "~/components/ui/menu";
import { useAcknowledgeThreadWoke } from "~/hooks/useThreadActions";
import { readThreadShell } from "~/state/entities";
import { threadFamilies } from "~/state/threads";
import { useUiStateStore } from "~/uiStateStore";

import { MailOpenIcon } from "./icons/lucide-hugeicons";
import {
  readVisitAt,
  unreadThreads,
  withHostChildren,
  withMissingThreads,
} from "./markThreadsRead";
import { SidebarV2MarkReadButton } from "./SidebarV2MarkReadButton";

function useMarkThreadsRead() {
  const visit = useAcknowledgeThreadWoke();
  return (threads: ReadonlyArray<EnvironmentThreadShell>) => {
    const now = new Date().toISOString();
    for (const thread of threads) {
      const ref = scopeThreadRef(thread.environmentId, thread.id);
      // The lists hold quiet shells, whose updatedAt can trail the thread's.
      visit(ref, readVisitAt(readThreadShell(ref) ?? thread, now));
    }
  };
}

/** For a Threads panel section, whose rows already know their marks. */
export function BotThreadsSectionMarkRead(props: {
  readonly unread: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const markRead = useMarkThreadsRead();
  return props.unread.length === 0 ? null : (
    <SidebarV2MarkReadButton onClick={() => markRead(props.unread)} />
  );
}

/** For a sidebar section: `threads` is all of it, folded rows included. */
export function SidebarV2SectionMarkRead(props: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly now: string;
  /** Told the thread keys before their visits go out. */
  readonly onMarkRead?: ((threadKeys: ReadonlyArray<string>) => void) | undefined;
}) {
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const markRead = useMarkThreadsRead();
  const unread = unreadThreads(props.threads, localVisits, props.now);
  if (unread.length === 0) return null;
  return (
    <SidebarV2MarkReadButton
      onClick={() => {
        props.onMarkRead?.(
          unread.map((thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
        );
        markRead(unread);
      }}
    />
  );
}

/** For a folder header's menu: its row has no room for another button. Disabled, not hidden, so
    the menu keeps its shape. */
export function SidebarV2MarkReadMenuItem(props: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly now: string;
}) {
  const gt = useGT();
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const markRead = useMarkThreadsRead();
  const unread = unreadThreads(props.threads, localVisits, props.now);
  return (
    <MenuItem disabled={unread.length === 0} onClick={() => markRead(unread)}>
      <MailOpenIcon />
      {gt({ context: "sidebar section button" })`Mark all as read`}
    </MenuItem>
  );
}

/** Whether the pointer or focus is in a Projects or Coordinators section (SidebarV2ListSection). */
export const HostSectionEngagedContext = createContext(false);

/** The threads in each host's family. Shell snapshots leave out finished subagents and older
    settled threads, so a fresh client knows those only from here. */
const hostFamilyThreadsAtom = Atom.family((hostsKey: string) => {
  const hosts = JSON.parse(hostsKey) as ReadonlyArray<readonly [EnvironmentId, ThreadId]>;
  return Atom.make((get) =>
    hosts.flatMap(([environmentId, threadId]) => {
      const family = selectEnvironmentQueryData(
        get(threadFamilies.familyAtom(environmentId, threadId)),
      );
      return (family?.threads ?? []).map((thread) => scopeThreadShell(environmentId, thread));
    }),
  ).pipe(Atom.withLabel(`fork-host-family-threads:${hostsKey}`));
});

/** For the Projects and Coordinators headers: their cards and every thread under them. The
    families are read here, not merged into the shell rows, so a hover re-renders this alone. */
export function SidebarV2HostsMarkRead(props: {
  readonly hosts: ReadonlyArray<EnvironmentThreadShell>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly now: string;
}) {
  const { hosts, threads } = props;
  const engaged = use(HostSectionEngagedContext);
  const familyThreads = useAtomValue(
    hostFamilyThreadsAtom(
      JSON.stringify(engaged ? hosts.map((host) => [host.environmentId, host.id]) : []),
    ),
  );
  return (
    <SidebarV2SectionMarkRead
      threads={withHostChildren(hosts, withMissingThreads(threads, familyThreads))}
      now={props.now}
    />
  );
}
