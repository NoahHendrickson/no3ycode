/**
 * A pending approval, in the Questions card's frame wherever it is answered: above the composer, in
 * a project chat, for a subagent — see `.fork/customizations.yaml#fork-composer-approval-notice`.
 */
/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */
import {
  FULL_ACCESS_OVERRIDE_QUESTION,
  fullAccessOverrideExplanation,
  PUSH_HOOKS_APPROVAL_QUESTION,
} from "@t3tools/client-runtime/state/thread-requests";
import { useMessages } from "gt-react";
import type { ComponentProps } from "react";

import { ApprovalText } from "~/components/chat/ApprovalText";
import { ComposerPendingApprovalActions } from "~/components/chat/ComposerPendingApprovalActions";
import { PushHooksApprovalDetails } from "~/components/chat/PushHooksApprovalDetails";
import { InlineButton } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import type { PendingApproval } from "~/session-logic";

import { ForkQuestionCard } from "./ForkQuestionCard";

const ASKS = {
  command: { question: "Run this command?", detail: "Command" },
  "file-change": { question: "Make this file change?", detail: "File change" },
  "file-read": { question: "Allow this file read?", detail: "File to read" },
  permission: { question: "Allow this permission?", detail: "Permission request" },
  "mcp-elicitation": { question: "Allow this app?", detail: "App access request" },
} satisfies Record<PendingApproval["requestKind"], { question: string; detail: string }>;

export type ForkApprovalResponder = ComponentProps<
  typeof ComposerPendingApprovalActions
>["onRespondToApproval"];

export interface ForkApprovalCardProps {
  readonly approval: PendingApproval;
  readonly pendingCount: number;
  readonly disabled: boolean;
  readonly isResponding: boolean;
  readonly onRespondToApproval: ForkApprovalResponder;
  /** Who asks, under the question, where nothing around the card says so. */
  readonly source?: string | undefined;
  /** Why the last decision did not go through. */
  readonly error?: string | null | undefined;
}

export function ForkApprovalCard(props: ForkApprovalCardProps) {
  const m = useMessages();
  const { approval, source } = props;
  const { pushHooks } = approval;
  const ask = ASKS[approval.requestKind];
  const canRespond = approval.responseCapability === "live";
  // An app asks in its own words; everything else names something that will run or be touched.
  const prose = approval.requestKind === "mcp-elicitation";
  const named = [source, prose ? undefined : approval.appName].filter(Boolean).join(" · ");
  const hasBody =
    pushHooks !== undefined ||
    !canRespond ||
    Boolean(approval.reason || approval.detail || props.error);
  return (
    <ForkQuestionCard
      question={
        <>
          {/* Sized here: a subagent's card sits outside the surfaces that set text-sm to chat size. */}
          <p className="text-(length:--fork-chat-text-base)">
            {pushHooks
              ? m(PUSH_HOOKS_APPROVAL_QUESTION)
              : prose && approval.appName
                ? `Allow ${approval.appName}?`
                : ask.question}
          </p>
          {named ? (
            <p className="text-(length:--fork-chat-text-sm) text-muted-foreground">{named}</p>
          ) : null}
        </>
      }
      aside={
        props.pendingCount > 1 ? (
          <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
            1/{props.pendingCount}
          </span>
        ) : null
      }
      body={
        hasBody ? (
          // "Scroll to read all of it" is a hint; a cut command's note keeps its warning ink.
          <div className="flex flex-col gap-3 text-(length:--fork-chat-text-sm) leading-snug [&_[data-approval-detail=complete]+span]:text-muted-foreground">
            {approval.reason ? (
              <p className="text-muted-foreground select-text wrap-anywhere">{approval.reason}</p>
            ) : null}
            {pushHooks ? (
              <PushHooksApprovalDetails pushHooks={pushHooks} />
            ) : approval.detail ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <ApprovalText
                  text={approval.detail}
                  label={ask.detail}
                  className={
                    prose
                      ? "max-h-60 font-sans text-(length:--fork-chat-text-sm)"
                      : "max-h-60 rounded-lg bg-foreground/5 px-3 py-2.5"
                  }
                />
              </div>
            ) : null}
            {canRespond ? null : (
              <p className="text-warning">
                Provider process is gone. Interrupt or restart the run to respond.
              </p>
            )}
            {props.error ? (
              <p role="alert" className="text-destructive">
                {props.error}
              </p>
            ) : null}
          </div>
        ) : null
      }
      actions={
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span data-fork-approval-actions className="flex flex-wrap items-center gap-2">
            <ComposerPendingApprovalActions
              requestId={approval.requestId}
              disabled={props.disabled}
              isResponding={props.isResponding}
              options={approval.options}
              acceptFirst
              canRespond={canRespond}
              onRespondToApproval={props.onRespondToApproval}
            />
          </span>
          {approval.fullAccessOverride ? (
            <span className="ms-auto text-xs">
              <Popover>
                <PopoverTrigger openOnHover render={<InlineButton tone="muted" />}>
                  {m(FULL_ACCESS_OVERRIDE_QUESTION)}
                </PopoverTrigger>
                <PopoverPopup
                  aria-label={m(FULL_ACCESS_OVERRIDE_QUESTION)}
                  tooltipStyle
                  side="top"
                  className="max-w-[min(22rem,calc(100vw-2rem))] whitespace-normal"
                >
                  {fullAccessOverrideExplanation(approval.fullAccessOverride, m)}
                </PopoverPopup>
              </Popover>
            </span>
          ) : null}
        </div>
      }
    />
  );
}
