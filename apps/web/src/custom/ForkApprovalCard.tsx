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
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useMessages } from "gt-react";
import type { ComponentProps, ReactNode } from "react";

import { ApprovalText } from "~/components/chat/ApprovalText";
import { ComposerPendingApprovalActions } from "~/components/chat/ComposerPendingApprovalActions";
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
  readonly environmentId: EnvironmentId;
  readonly approval: PendingApproval;
  readonly pendingCount: number;
  readonly disabled: boolean;
  readonly isResponding: boolean;
  readonly onRespondToApproval: ForkApprovalResponder;
  /** Who asks, under the question, where nothing around the card says so. */
  readonly source?: ReactNode;
  /** Why the last decision did not go through. */
  readonly error?: string | null | undefined;
}

export function ForkApprovalCard(props: ForkApprovalCardProps) {
  const m = useMessages();
  const { approval, source } = props;
  const ask = ASKS[approval.requestKind];
  const canRespond = approval.responseCapability === "live";
  // An app asks in its own words; everything else names something that will run or be touched.
  const prose = approval.requestKind === "mcp-elicitation";
  const app = prose ? undefined : approval.appName;
  return (
    <ForkQuestionCard
      question={
        <>
          <p>
            {approval.pushHooks
              ? m(PUSH_HOOKS_APPROVAL_QUESTION)
              : prose && approval.appName
                ? `Allow ${approval.appName}?`
                : ask.question}
          </p>
          {source || app ? (
            <p className="text-xs text-muted-foreground">
              {source}
              {source && app ? " · " : null}
              {app}
            </p>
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
        <>
          {approval.reason ? (
            <p className="shrink-0 text-muted-foreground select-text wrap-anywhere">
              {approval.reason}
            </p>
          ) : null}
          {/* Push hooks too: the server's text quotes each command on one line, so a line break
              can't pass a second command off as a comment. */}
          {approval.detail ? (
            // The box shrinks in a short window, down to one line, before the body scrolls.
            <div className="contents [&>span]:-mt-1.5 [&>span]:shrink-0">
              <ApprovalText
                text={approval.detail}
                label={ask.detail}
                quietScrollNote
                className={
                  prose
                    ? "max-h-60 min-h-lh font-sans leading-normal"
                    : "box-content max-h-55 min-h-lh rounded-lg bg-foreground/5 px-3 py-2.5 leading-normal"
                }
              />
            </div>
          ) : null}
          {canRespond ? null : (
            <p className="shrink-0 text-warning">
              Provider process is gone. Interrupt or restart the{" "}
              {source ? "subagent thread" : "run"} to respond.
            </p>
          )}
          {props.error ? (
            <p role="alert" className="shrink-0 text-destructive">
              {props.error}
            </p>
          ) : null}
        </>
      }
      actions={
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span data-fork-approval-actions className="flex flex-wrap items-center gap-2">
            <ComposerPendingApprovalActions
              environmentId={props.environmentId}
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
