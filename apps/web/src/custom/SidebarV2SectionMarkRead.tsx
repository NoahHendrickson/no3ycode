/**
 * A section header's "Mark all as read", first among its hover controls and only while the section
 * has something unread — see `.fork/customizations.yaml#sidebar-section-mark-read`.
 */
import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isHostChild } from "@t3tools/client-runtime/fork-bot-work-roster";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useGT } from "gt-react";

import { MenuItem } from "~/components/ui/menu";
import { readThreadShell } from "~/state/entities";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useUiStateStore } from "~/uiStateStore";

import { omittedHostChildrenAtom, readOmittedHostChildren } from "./hostChildThreads";
import { MailOpenIcon } from "./icons/lucide-hugeicons";
import { readVisitAt, unreadThreads } from "./markThreadsRead";
import { SidebarV2MarkReadButton } from "./SidebarV2MarkReadButton";
import type { SidebarV2CompletedHoldTracker } from "./sidebarV2StatusGrouping";

const refOf = (thread: EnvironmentThreadShell) => scopeThreadRef(thread.environmentId, thread.id);

function useMarkThreadsRead() {
  const visit = useAtomCommand(threadEnvironment.visit, { reportFailure: false });
  return (
    threads: ReadonlyArray<EnvironmentThreadShell>,
    holds?: SidebarV2CompletedHoldTracker,
  ) => {
    const now = new Date().toISOString();
    for (const thread of threads) {
      const ref = refOf(thread);
      const key = scopedThreadKey(ref);
      holds?.skip(key);
      void visit({
        environmentId: ref.environmentId,
        input: {
          threadId: ref.threadId,
          // The lists hold quiet shells, whose updatedAt can trail the thread's.
          visitedAt: readVisitAt(readThreadShell(ref) ?? thread, now),
        },
      }).then((result) => {
        if (AsyncResult.isFailure(result)) holds?.unskip(key);
      });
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
  /** The status sections' holds, which the marked threads skip. */
  readonly holds?: SidebarV2CompletedHoldTracker | undefined;
}) {
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const markRead = useMarkThreadsRead();
  const unread = unreadThreads(props.threads, localVisits, props.now);
  return unread.length === 0 ? null : (
    <SidebarV2MarkReadButton onClick={() => markRead(unread, props.holds)} />
  );
}

/** For a folder header's menu: its row has no room for another button. Disabled, not hidden, so
    the menu keeps its shape. */
export function SidebarV2MarkReadMenuItem(props: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly now: string;
  readonly holds?: SidebarV2CompletedHoldTracker | undefined;
}) {
  const gt = useGT();
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const markRead = useMarkThreadsRead();
  const unread = unreadThreads(props.threads, localVisits, props.now);
  return (
    <MenuItem disabled={unread.length === 0} onClick={() => markRead(unread, props.holds)}>
      <MailOpenIcon />
      {gt({ context: "sidebar section button" })`Mark all as read`}
    </MenuItem>
  );
}

/** For the Projects header: their cards and every thread under them, those the
    shell leaves out included while the header is `engaged`. */
export function SidebarV2HostsMarkRead(props: {
  readonly hosts: ReadonlyArray<EnvironmentThreadShell>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly now: string;
  readonly engaged: boolean;
}) {
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const markRead = useMarkThreadsRead();
  const hostRefs = props.hosts.map(refOf);
  const omitted = useAtomValue(omittedHostChildrenAtom(props.engaged ? hostRefs : []));
  const listed = props.threads.filter((thread) => hostRefs.some((ref) => isHostChild(thread, ref)));
  const unread = [
    ...unreadThreads(props.hosts, localVisits, props.now),
    ...unreadThreads([...listed, ...omitted], localVisits, null),
  ];
  if (unread.length === 0) return null;
  return (
    <SidebarV2MarkReadButton
      onClick={() => {
        markRead(unread);
        // A click can beat the family reads, so the rest are marked as they arrive.
        const sent = new Set(unread.map((thread) => thread.id));
        for (const ref of hostRefs) {
          void readOmittedHostChildren(ref).then((children) => {
            const late = children.filter((thread) => !sent.has(thread.id));
            markRead(unreadThreads(late, localVisits, null));
          });
        }
      }}
    />
  );
}
