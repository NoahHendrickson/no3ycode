import type { OrchestrationV2PlanStep } from "@t3tools/contracts/orchestrationV2";
import { CheckIcon, ChevronDownIcon, CircleDotIcon, CircleIcon } from "lucide-react";
import { msg, useGT, useMessages, type Msg } from "gt-react";
import { useState } from "react";

import { textDirection } from "~/textDirection";
import { cn } from "../../lib/utils";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import { type TaskListPlan } from "../../session-logic";
import { Button } from "../ui/button";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
/* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */
import {
  THREAD_DETAILS_PANEL_INSET_CLASS,
  THREAD_DETAILS_PANEL_TRAILING_SLOT_CLASS,
} from "./threadDetailsPanelStyles";
/* fork:end fork-thread-details-alignment */

const STATUS_LABEL = {
  pending: msg({ context: "task step that has not started" })`Pending`,
  running: msg("Running"),
  completed: msg("Completed"),
} satisfies Record<OrchestrationV2PlanStep["status"], string | Msg>;

/** The agent's latest task list; collapsed, or in a short card, it keeps only the current step. */
export function ThreadDetailsTasks({
  plan,
  compact,
}: {
  readonly plan: TaskListPlan;
  readonly compact: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const [expanded, setExpanded] = useState(false);
  const done = plan.steps.filter((step) => step.status === "completed").length;
  const current =
    plan.steps.find((step) => step.status === "running") ??
    plan.steps.find((step) => step.status === "pending");
  const count = (
    <span
      className={cn(
        "text-2xs font-medium tabular-nums",
        done === plan.steps.length ? "text-success-foreground" : "text-muted-foreground",
      )}
    >
      {done}/{plan.steps.length}
    </span>
  );

  if (compact) {
    const label = current?.text ?? gt`All done`;
    return (
      <ThreadDetailsSection
        headingId="thread-details-tasks-heading"
        title={gt`Tasks`}
        showHeading={false}
        data-thread-details-compact-rows
      >
        {/* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */}
        <div
          className={cn(
            "flex h-6 min-w-0 items-center gap-2 text-xs",
            THREAD_DETAILS_PANEL_INSET_CLASS,
          )}
        >
          {/* fork:end fork-thread-details-alignment */}
          <span className="shrink-0 text-muted-foreground">{gt`Tasks`}</span>
          <span
            className="min-w-0 flex-1 truncate text-left text-foreground/80"
            dir={textDirection(label)}
          >
            {label}
          </span>
          {count}
        </div>
      </ThreadDetailsSection>
    );
  }

  return (
    <ThreadDetailsSection
      headingId="thread-details-tasks-heading"
      title={gt`Tasks`}
      actions={
        <Button
          variant="ghost-muted"
          size="micro"
          /* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */
          className="-me-0.5"
          /* fork:end fork-thread-details-alignment */
          aria-expanded={expanded}
          aria-label={
            expanded
              ? gt`Collapse tasks, ${{ done }} of ${{ total: plan.steps.length }} completed`
              : gt`Expand tasks, ${{ done }} of ${{ total: plan.steps.length }} completed`
          }
          onClick={() => setExpanded((value) => !value)}
        >
          {count}
          {/* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */}
          <span className={THREAD_DETAILS_PANEL_TRAILING_SLOT_CLASS}>
            <ChevronDownIcon
              aria-hidden
              className={cn("size-4 transition-transform", !expanded && "-rotate-90")}
            />
          </span>
          {/* fork:end fork-thread-details-alignment */}
        </Button>
      }
    >
      <ul
        data-thread-details-task-list
        className="relative flex max-h-48 flex-col overflow-y-auto text-xs"
      >
        {!expanded && !current ? (
          /* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */
          <li
            className={cn("py-1 text-muted-foreground/60", THREAD_DETAILS_PANEL_INSET_CLASS)}
          >{gt`All done`}</li>
        ) : /* fork:end fork-thread-details-alignment */
        null}
        {(expanded ? plan.steps : current ? [current] : []).map((step) => (
          /* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */
          <li
            key={step.id}
            className={cn(
              "flex min-w-0 items-start gap-2.5 py-1",
              THREAD_DETAILS_PANEL_INSET_CLASS,
            )}
          >
            {/* fork:end fork-thread-details-alignment */}
            <span
              aria-hidden
              className={cn(
                /* fork:begin fork-thread-details-alignment — see .fork/customizations.yaml#fork-thread-details-alignment */
                "flex h-4 shrink-0 items-center [&>svg]:size-4",
                /* fork:end fork-thread-details-alignment */
                step.status === "completed"
                  ? "text-success"
                  : step.status === "running"
                    ? "text-primary"
                    : "text-muted-foreground/40",
              )}
            >
              {step.status === "completed" ? (
                <CheckIcon />
              ) : step.status === "running" ? (
                <CircleDotIcon />
              ) : (
                <CircleIcon />
              )}
            </span>
            <span
              className={cn(
                "min-w-0 flex-1 wrap-anywhere",
                step.status === "completed"
                  ? "text-muted-foreground/60"
                  : step.status === "running"
                    ? "text-foreground/90"
                    : "text-muted-foreground",
              )}
            >
              <span className="sr-only">{m(STATUS_LABEL[step.status])}: </span>
              {step.text}
            </span>
            {step.durationMs !== undefined ? (
              <span className="shrink-0 text-3xs/4 text-muted-foreground/50 tabular-nums">
                {formatDuration(step.durationMs, m)}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </ThreadDetailsSection>
  );
}
