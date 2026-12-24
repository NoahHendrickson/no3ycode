/**
 * The body of a panel that opens its threads in place, and the thread opened there — see
 * `.fork/customizations.yaml#fork-sprints` and `#fork-coordinator-threads`. The thread's own chat,
 * embedded as a side chat is, so the owner keeps the main column; its panel actions reach the owner's.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { type ReactNode, useEffect } from "react";

import ChatView from "~/components/ChatView";
import { PoppedOutThreadState } from "~/components/ThreadPopoutHost";
import { useThreadPopout } from "~/threadPopoutStore";
import { BackgroundThreadContext } from "~/components/chat/backgroundThread";
import { Button } from "~/components/ui/button";
import { ComposerHandleContext } from "~/composerHandleContext";
import type { SideChatParentPanel } from "~/lib/sideChatPane";
import { cn } from "~/lib/utils";
import { hostRightPanel } from "~/rightPanelStore";
import { useQuietThreadShell } from "~/state/entities";

import { ProjectThreadSettings } from "../sprints/ProjectThreadSettings";
import { ArrowLeftIcon } from "../icons/lucide-hugeicons";
import { OptionCheckboxItem, SidebarV2CardSettingsMenu } from "../SidebarV2ChromeRows";
import { BotThreadsCard } from "./BotThreadsCard";
import {
  BotThreadsCloseButton,
  BotThreadsHeader,
  BotThreadsList,
  BotThreadsListBody,
  BotThreadsSearchBar,
  useBotThreadsListing,
} from "./BotThreadsPanel";
import { useBotThreadsCardLayout } from "./botThreadsCardLayout";
import { closeBotThreadsChild, useBotThreadsOpenChild } from "./botThreadsPanelStore";

/** The header's back arrow and the open thread's title, in place of the panel's own title. */
function BotThreadsChildHeading(props: {
  readonly botKey: string;
  readonly childRef: ScopedThreadRef;
  readonly backLabel: string;
}) {
  const child = useQuietThreadShell(props.childRef);
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1 [-webkit-app-region:no-drag]">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={props.backLabel}
        onClick={() => closeBotThreadsChild(props.botKey)}
        data-testid="bot-threads-child-back"
      >
        <ArrowLeftIcon />
      </Button>
      <h2 className="min-w-0 flex-1 truncate text-sm font-normal text-foreground">
        {child?.title ?? "Thread"}
      </h2>
      {child && <ProjectThreadSettings thread={child} />}
    </span>
  );
}

export function BotThreadsChildConversation(props: {
  readonly botRef: ScopedThreadRef;
  readonly childRef: ScopedThreadRef;
  readonly parentPanel: SideChatParentPanel;
}) {
  const { botRef, childRef } = props;
  const poppedOut = useThreadPopout(childRef) !== undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers the owner's panel as the embedded thread's panel host
  useEffect(() => {
    if (!poppedOut) return hostRightPanel(childRef, botRef);
  }, [childRef, botRef, poppedOut]);
  if (poppedOut) return <PoppedOutThreadState threadRef={childRef} />;
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      data-fork-panel-child={childRef.threadId}
      data-side-chat-pane={childRef.threadId}
    >
      <BackgroundThreadContext value>
        <ComposerHandleContext value={null}>
          <ChatView
            key={childRef.threadId}
            environmentId={childRef.environmentId}
            threadId={childRef.threadId}
            routeKind="server"
            embedded={props.parentPanel}
          />
        </ComposerHandleContext>
      </BackgroundThreadContext>
    </div>
  );
}

/** A panel that opens its threads in place (a sprint's, a coordinator's): the header (the opened
    thread's heading or `title`), then the search bar over the list, `content` in its place, or on the
    owner's own page the opened thread. On a thread's page that thread holds the main column, so it
    never opens here. */
export function BotThreadsChildPanelBody(props: {
  readonly ownerRef: ScopedThreadRef;
  readonly currentThreadRef: ScopedThreadRef;
  readonly rightmost: boolean;
  readonly parentPanel: SideChatParentPanel;
  /** The header's gap and left inset, with a thread opened or not. */
  readonly headerClassName: (childOpen: boolean) => string;
  readonly backLabel: string;
  /** The header's title, unless the list is searched. */
  readonly title: ReactNode;
  /** Ahead of the list's own controls, which show with the list. */
  readonly controls?: ReactNode;
  /** Shown in place of the list (a sprint's other tabs); null or absent shows the list. */
  readonly content?: ReactNode;
  /** Why the list is empty when the owner has started nothing. */
  readonly none: string;
  readonly openThread: ((ref: ScopedThreadRef) => void) | undefined;
}) {
  const listing = useBotThreadsListing(props.ownerRef);
  const gt = useGT();
  const [layout, setLayout] = useBotThreadsCardLayout();
  const { botKey } = listing;
  const listShown = props.content == null;
  const onOwnerPage = scopedThreadKey(props.currentThreadRef) === botKey;
  const openChild = useBotThreadsOpenChild(botKey);
  const child = onOwnerPage ? openChild : null;
  return (
    <>
      <BotThreadsHeader
        botKey={botKey}
        currentThreadRef={props.currentThreadRef}
        rightmost={props.rightmost}
        // pr-3 here and mr-px on the controls: the right panel's 13px to its close button.
        className={cn("pr-3", props.headerClassName(child !== null))}
      >
        {child !== null ? (
          <BotThreadsChildHeading botKey={botKey} childRef={child} backLabel={props.backLabel} />
        ) : (
          props.title
        )}
        <span className="mr-px flex shrink-0 items-center [-webkit-app-region:no-drag]">
          {listShown && child === null ? props.controls : null}
          <BotThreadsCloseButton botRef={props.ownerRef} />
        </span>
      </BotThreadsHeader>
      {child !== null ? (
        <BotThreadsChildConversation
          botRef={props.ownerRef}
          childRef={child}
          parentPanel={props.parentPanel}
        />
      ) : listShown ? (
        <>
          {listing.all.length === 0 ? null : <BotThreadsSearchBar listing={listing} />}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <BotThreadsListBody listing={listing} none={props.none}>
              <BotThreadsList
                listing={listing}
                currentThreadRef={props.currentThreadRef}
                renderTrailing={(onMenuOpenChange) => (
                  <SidebarV2CardSettingsMenu
                    compactCards={layout === "compact"}
                    onCompactCardsChange={(on) => setLayout(on ? "compact" : "simple")}
                    onMenuOpenChange={onMenuOpenChange}
                    tabMenu="bot-threads"
                  >
                    <OptionCheckboxItem
                      checked={layout === "detailed"}
                      onCheckedChange={(on) => setLayout(on ? "detailed" : "simple")}
                      testId="bot-threads-detailed-cards-toggle"
                    >
                      {gt({ context: "sidebar view setting" })`Detailed cards`}
                    </OptionCheckboxItem>
                  </SidebarV2CardSettingsMenu>
                )}
                renderRow={(row, current) => (
                  <BotThreadsCard
                    key={row.thread.id}
                    row={row}
                    current={current}
                    layout={layout}
                    onOpenThread={props.openThread}
                  />
                )}
              />
            </BotThreadsListBody>
          </div>
        </>
      ) : (
        props.content
      )}
    </>
  );
}
