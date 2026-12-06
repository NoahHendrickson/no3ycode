/**
 * The second line of a thread-list card — see
 * `.fork/customizations.yaml#sidebar-v2-thread-cards`.
 *
 * The project's name, then the model after it, one type 1px under the title
 * (owner, 2026-12-05: "just the title, and then below that the project and
 * the model"). Projects and Coordinators rows keep the full repo line
 * (`SidebarV2ThreadCardMeta`). Under a project header the name is kept for
 * assistive tech only; the header carries it.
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
      data-fork-thread-card-meta=""
      className="flex h-sidebar-16 min-w-0 items-center gap-2 text-sidebar-label text-muted-foreground"
    >
      {props.projectTitle === null ? null : props.projectTitleHidden ? (
        <span className="sr-only">{props.projectTitle}</span>
      ) : (
        <span className="min-w-0 truncate">{props.projectTitle}</span>
      )}
      {/* Capped so a long model name cannot push the project off the line. */}
      {props.modelLabel === null ? null : (
        <span className="min-w-0 max-w-9/20 truncate">{props.modelLabel}</span>
      )}
    </div>
  );
}
