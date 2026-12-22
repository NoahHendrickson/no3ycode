/**
 * A thread-list card's second line (`sidebar-v2-thread-cards`): the project, then the model,
 * 1px under the title's type. Under a project header the name is kept for assistive tech only.
 */
export function SidebarV2ThreadCardSubtitle(props: {
  readonly projectTitle: string | null;
  readonly projectTitleHidden: boolean;
  readonly modelLabel: string | null;
}) {
  return (
    // data-fork-thread-card-meta: the repo line's palette hook, so Glass inks this line too.
    <div
      data-testid="sidebar-v2-card-line"
      data-fork-thread-card-line=""
      data-fork-thread-card-meta=""
      className="flex h-sidebar-16 min-w-0 items-center gap-2 text-sidebar-label text-muted-foreground"
    >
      <ThreadCardProjectModel {...props} />
    </div>
  );
}

/** The project then the model, shared by the sidebar's thread card and the bot panel's card. */
export function ThreadCardProjectModel(props: {
  readonly projectTitle: string | null;
  readonly projectTitleHidden: boolean;
  readonly modelLabel: string | null;
}) {
  return (
    <>
      {!props.projectTitle ? null : props.projectTitleHidden ? (
        <span className="sr-only">{props.projectTitle}</span>
      ) : (
        <span className="min-w-0 truncate">{props.projectTitle}</span>
      )}
      {/* Capped so a long model name cannot push the project off the line. */}
      {!props.modelLabel ? null : (
        <span className="min-w-0 max-w-9/20 truncate">{props.modelLabel}</span>
      )}
    </>
  );
}
