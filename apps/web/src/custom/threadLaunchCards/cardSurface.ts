/** The inline card surface in a conversation (question, approval, answered request, merge cards). */
export const FORK_THREAD_CARD_SURFACE = "overflow-hidden rounded-xl border border-border";

/** Ruled into sections as the Questions card above the composer is; only the question is filled. */
export const FORK_QUESTION_RULES =
  "[&_[data-fork-pending-user-input-question]]:bg-card [&_[data-fork-pending-user-input-question]]:border-b [&_[data-fork-pending-user-input-question]]:border-border";

/** A question or an approval answered outside the composer. */
export const FORK_QUESTION_CARD_SURFACE = `${FORK_THREAD_CARD_SURFACE} ${FORK_QUESTION_RULES}`;
