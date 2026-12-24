/**
 * The fork Questions card's frame — see `.fork/customizations.yaml#fork-pending-user-input`. The
 * thread's own question (the override's ComposerPendingUserInputPanel) and an approval
 * (ForkApprovalCard) fill its slots, so its markup and the theme hooks it carries exist once.
 */
import { useId, type ComponentProps, type ReactNode, type Ref } from "react";

import { ComposerBanner } from "~/components/chat/ComposerBanner";
import { cn } from "~/lib/utils";

export function ForkQuestionCard({
  ref,
  ...props
}: {
  readonly ref?: Ref<HTMLDivElement>;
  readonly dir?: ComponentProps<"div">["dir"];
  /** The question box's contents; a long one scrolls in place and unbroken words wrap. */
  readonly question: ReactNode;
  /** Beside the question: a counter, a dismiss button. */
  readonly aside?: ReactNode;
  /** The option rows, under their hint; none draws no options block. */
  readonly options?: ReactNode;
  readonly hint?: string;
  readonly multiSelect?: boolean;
  /** How many options the number keys pick now, which type-to-focus then leaves to the card. */
  readonly optionKeyCount?: number;
  /** In place of options, e.g. the command an approval would run. */
  readonly body?: ReactNode;
  /** The card's buttons, bottom left; none draws no footer row. */
  readonly actions?: ReactNode;
  /** Drawn last inside the card. */
  readonly footer?: ReactNode;
}) {
  const questionId = useId();
  const hasOptions = props.options !== undefined && props.options !== null;
  return (
    <div
      ref={ref}
      data-fork-pending-user-input="true"
      data-pending-user-input-options={props.optionKeyCount || undefined}
      dir={props.dir}
      className="flex flex-col"
    >
      {/* The question is the card's header, ruled off from its options. */}
      <div data-fork-pending-user-input-question className="flex items-start gap-4 px-4 py-3">
        <div
          id={questionId}
          data-fork-question-scroll
          className="flex max-h-40 min-w-0 flex-1 flex-col gap-1 overflow-y-auto text-sm wrap-anywhere"
        >
          {props.question}
        </div>
        {props.aside}
      </div>
      {hasOptions ? (
        <ComposerBanner.Scroll>
          <div className="flex flex-col px-2 pt-2 pb-3 wrap-anywhere">
            {/* The selection hint heads the options it describes, aligned with their labels. */}
            {props.hint === undefined ? null : (
              <p className="px-2 pb-1 text-xs text-muted-foreground">{props.hint}</p>
            )}
            <div
              className="flex flex-col gap-1"
              role={props.multiSelect ? "group" : "radiogroup"}
              aria-labelledby={questionId}
            >
              {props.options}
            </div>
          </div>
        </ComposerBanner.Scroll>
      ) : null}
      {props.body === undefined ? null : (
        <div
          // oxlint-disable-next-line shadcn/no-arbitrary-values -- ComposerBanner.Scroll's cap, so the question and the buttons stay on screen
          className="flex max-h-[min(24rem,40dvh)] flex-col gap-3 overflow-y-auto px-4 pt-3 text-xs leading-snug empty:hidden"
        >
          {props.body}
        </div>
      )}
      {props.actions === undefined ? null : (
        <div
          data-fork-pending-user-input-footer
          className={cn("flex items-center justify-start gap-2 px-4 pb-3", !hasOptions && "pt-3")}
        >
          {props.actions}
        </div>
      )}
      {props.footer}
    </div>
  );
}
