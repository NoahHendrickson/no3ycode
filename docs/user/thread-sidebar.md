# Working with threads

Use a separate thread for each task. Choose **New worktree** when a task needs its own Git branch and working directory; threads sharing a checkout share its branch, so T3 Code blocks branch switches while one is running.

## Start a thread

- **Web and desktop**: **New thread** opens the project picker when you have multiple open projects (unless the sidebar is filtered to one project). `Shift`-click to start in the current project. To reuse an existing worktree, choose **New thread in this worktree** from the branch toolbar.
- **Mobile**: **New thread** uses the current, filtered, or last-opened project. Disable **Settings → General → Use last project** to pick every time.
- **Defaults**: New threads inherit your last model and mode unless the project sets its own model default.

### Start without a project

Threads don't require a project. Pick **No project** (or press `mod+alt+n` on web/desktop) to start a scratch thread in `~/.t3/scratch/<date>-<slug>-<id>`.

- Deleting a scratch thread leaves its folder on disk.
- Git branch, worktree, and diff controls are hidden (and scratch threads are unavailable if your T3 data directory itself is inside a Git repo).
- Choose **Turn into project** from the thread menu to promote the folder into a real project in place, then **Initialize Git** if needed.

### Start in the background and multi-model runs

- **Background start** (web/desktop): Press `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) in a new thread to submit it and immediately open another draft with the same workspace mode and base branch.
- **Same prompt, multiple models** (web/desktop, Git projects): `Shift`-click models in a new thread's model picker to select several. Sending starts a separate thread and worktree for each model.

<!-- fork:begin fork-new-agent-draft — see .fork/customizations.yaml#fork-new-agent-draft -->

## Starting an agent

**New agent** at the top of the sidebar (`mod+n`) opens an empty chat. Start writing straight
away; nothing appears in the thread list yet. To send, choose a project from the list under the
composer: your recent projects are listed, **All projects** shows the rest, and you can search by
name (in a very short window, pick from the pill above the composer instead). The draft then
takes its place under that project, and its pill appears above the composer;
change the project from that pill before sending and the draft moves with it.
The pill's menu searches projects by name, keeps pinned projects at the top, and sorts by
recent use or by name.
With more than one machine connected, a machine pill above the composer picks where the agent runs;
choose the machine before the project, and "No project" and projects on several machines follow it.
Clicking **New agent** again returns to the draft you left open.

Under the composer, **Start something new** suggests work from your open pull requests: fix
failing checks, resolve conflicts, address a review, merge an approved pull request, or review one
someone asked you to. Once you pick a project that runs in its current checkout, it also suggests
committing or pulling changes and opening a pull request for your branch. Picking a suggestion
chooses its project and adds the task to the composer, after anything you already wrote, for you
to edit and send.

The **Threads** row sorts and filters the list: the sort button picks the project order, and
the filter button picks how the list is grouped and checks off which projects it shows — tick
as many as you like; **All projects** clears the filter. Choose **Manual**
with grouping on to arrange projects yourself: drag a project header above or below another. Hover a project's
section to reveal its header buttons: the three dots open a menu with **Settle all threads** (every
active thread in that project) and **Settings**, and the plus starts a thread in it directly.

<!-- fork:end fork-new-agent-draft -->

<!-- fork:begin fork-sidebar-scheduled-row — see .fork/customizations.yaml#fork-sidebar-scheduled-row -->

**Automations** below **New sprint** opens the Automations page: every automation across your projects
and environments in one list. Open an automation to change its trigger, instructions, model, and
workspace, or switch to **Run history** to see what it did; every run is a thread you can open
and reply to. **All runs** lists runs from every automation, newest first; use **Older** and
**Newer** to browse the full history. **New automation** starts one for any project. Press Escape to return to
the thread you were on.
<!-- fork:end fork-sidebar-scheduled-row -->

<!-- fork:begin fork-scheduled-runs-off-sidebar — see .fork/customizations.yaml#fork-scheduled-runs-off-sidebar -->

Threads an automation starts stay out of your project groups and live on the Automations page
instead. While any are running, waiting on you, or failed and not yet opened, **Automations**
shows how many, and clicking it opens **All runs**. To keep a run in the sidebar, open it and pin it. An automation that sends
into a thread you chose keeps that thread where it is.
<!-- fork:end fork-scheduled-runs-off-sidebar -->

<!-- fork:begin fork-automation-runs-in-sidebar — see .fork/customizations.yaml#fork-automation-runs-in-sidebar -->

To list every run of one automation with your other threads, open it, turn on **Show runs in
sidebar**, and save. It applies to runs that start afterwards; pin an earlier run to bring it back.
Turning it off later does not hide runs already in the sidebar; archive those you no longer need.
<!-- fork:end fork-automation-runs-in-sidebar -->

<!-- fork:begin fork-github-pr-automation — see .fork/customizations.yaml#fork-github-pr-automation -->

To review new GitHub PRs automatically, choose **New automation** in Automations.
Name the automation, write your review instructions, select **GitHub PR opened**, and select
its repositories from your projects. Creating the automation connects those repositories to
T3 Code. The environment needs T3 Connect remote access and GitHub access with permission to
manage repository webhooks; the editor links to both settings.

Each newly opened PR starts a separate review of that exact PR and commit in the matching
repository. Existing PRs and later pushes do not trigger this automation. Run history links
to the triggering PR. Pause the automation to stop reviews, or delete it to disconnect its GitHub
webhooks. The environment must be running to review; Connections can hold incoming events
while it is offline. If a review fails, for example because its worktree could not be created,
**Automations** counts it until you open it; retry from that thread. If no thread appeared, redeliver the webhook after fixing the cause. Each PR
event starts at most one review.
<!-- fork:end fork-github-pr-automation -->

## Sidebar layout and organization

- **Resize or hide** (web/desktop): Drag the sidebar's right edge past its minimum width to hide it; hover the left window edge and click or drag the handle to bring it back.
- **Drop files onto a thread** (web/desktop): Drag files from your computer onto any thread row to open it and attach them to its composer.
- **Pin and reorder**: Pin a thread from its menu (on web and desktop, also from the pin button that appears when you hover or focus its card). On mobile, use **Arrange threads** or **Move up / Move down** in the thread menu. Custom order syncs across devices (requires an up-to-date server).
- **Undo** (web/desktop): Unpinning, settling, snoozing, archiving, or discarding a draft shows a 5-second **Undo** toast (`mod+z`).
- **Titles**: Choose **Regenerate title** from a thread's menu, or customize title style in **Settings → Threads → Text generation → Thread title instructions** (global or per-project).

<!-- fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping -->

On web and desktop, drag a pinned card to change its place among the pins; the other pins slide
aside to show where it will land, and the order survives a refresh. Threads do not move between
sections by dragging — use the row's own actions (**Pin**, **Settle**, **Snooze**) or its menu
for that. With the **Threads** row set to **Manual**, drag a project header above or below
another to arrange the projects themselves.

<!-- fork:end sidebar-v2-project-grouping -->

### Working section (beta)

Enabled by default (**Settings → General → Working section**, per device). Unpinned threads that are actively running—or waiting on subagents, watched PRs, or monitors—collapse into a **Working** section below Active, and return to the top of Active when they finish, fail, or need input.

While enabled, Active is sorted by most recent return (manual reordering is paused until you turn it off).

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** on web/desktop (per device) to group active threads into collapsible project folders. Pinned threads stay above; Snoozed and Settled stay below. In this mode, the Working section and sidebar drag-reordering are disabled (dragging a thread onto the composer still works).

<!-- fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping -->

### Group threads by status

On web and desktop, open the filter menu on the **Threads** row and pick the status tab beside
**Group by** to split active threads into **Needs input**, **Completed**, **Working**, and **Idle**. Needs
input holds approvals, questions, and failed runs. A completed thread stays in **Completed**
while you have it open and for five minutes after you leave it, then moves to **Idle**. Idle
threads settle on the usual schedule. New threads you have not sent yet sit in a **Drafts**
group at the very top, and pinned threads get a **Pinned** group of their own below it. Settled
threads sit under a **Settled** group in the same style whatever the grouping. This replaces
**Group by project** and the Working section while it is on, and each device keeps its own choice.

<!-- fork:end sidebar-v2-status-grouping -->

<!-- fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards -->

### Compact cards

On web and desktop, turn on **Compact cards** in the filter menu on the **Threads** row to show
each thread on one line. The title keeps its status mark, and icons show a pull request, a
running terminal, a remote machine, and whether the thread is on a branch or its own worktree.
Hover a card to see its project, branch, and model.

<!-- fork:end sidebar-v2-compact-cards -->

## Settle, snooze, and archive

| Action      | When to use          | Effect                                                                                                                                         |
| ----------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Settle**  | Task is done for now | Moves to **Settled**; stays searchable; any new message reactivates it. Closes idle terminals (and stops actions with `stopOnSettle: true`).   |
| **Snooze**  | Defer until later    | Hides until wake time (thread keeps working in the background). Wakes early on approvals, questions, errors, or new messages.                  |
| **Archive** | Out of the way       | Leaves sidebar and search; lives in **Settings → Archive**. Refuses new messages (including from agents and scheduled tasks) until unarchived. |

> Tip: If a scheduled task targets a thread, settle it instead of archiving—archiving causes scheduled runs to fail.

<!-- fork:begin fork-composer-banner-surface — see .fork/customizations.yaml#fork-composer-banner-surface -->

On web and desktop, a settled thread shows only the **Unsettle** notice above the composer.
Other notices, including **Resume with less context**, appear after you un-settle the thread
if they still apply.

<!-- fork:end fork-composer-banner-surface -->

### Settlement rules and hooks

- **Automatic settlement**: By default, environments settle threads after 7 days of inactivity or when their linked PR merges/closes (even while your apps are closed). Active work, pending questions/approvals, and waited-on background work block auto-settlement. Configure rules in **Settings → Threads** (per environment or **All environments**), including **Keep threads with a PR**.
- **Per-thread override**: Open a thread's menu → **Auto-settle behavior → Never** to exempt a single thread.
- **Drag-to-settle** (web/desktop): Press and drag down/up from a thread's **Settle**, **Un-settle**, or **Wake** button to act on a contiguous range (`Esc` cancels).
- **Offline settle/snooze**: Queues locally (**Pending** / **Waiting to sync**) and syncs on reconnect; remote changes take precedence if the thread changed in the meantime.
- **Worktree cleanup on settle**: Enable **Run in the thread's worktree when the thread settles** on a project action (or `"runOnSettle": true` in `t3.json`), e.g. `cargo clean`, to reclaim disk space automatically in worktree threads.

### Snooze options

Customize presets in **Settings → Threads → Snooze options** (durations like `3 hours` or times like `9:00 PM tomorrow`), or pick **Snooze → Custom…** for an exact date/time or duration. **Snooze → Indefinitely** keeps a thread snoozed until you wake it (it still wakes early on approvals, questions, errors, or new messages). Choose **Wake thread** to bring a thread back early.

## Link a pull request

The server automatically links open PRs matching an unsettled thread's branch. On web/desktop, right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread** to override it. Linked PRs participate in auto-settlement.

## Find and reference work

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, PR, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy reference**: Copies the linked PR URL if one exists, otherwise a thread link that pastes into any composer as a thread chip. Use **Copy → Thread** (or **Copy thread** on mobile) to force a thread link, or **Thread ID** for scripts and the `t3` CLI.

## Usage limits, subagents, and thread details

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**—or enable defaults in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**).
- **Subagents**: Follow delegated work from the conversation card or **Agents**. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only; message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Customize thread details**: Right-click the thread details card or open **Settings → Appearance → Thread details** to show/hide rows.

## Open a thread beside the one you are in

On web and desktop, subagents, side chats, and [threads on linked machines](./remote-access.md#read-a-linked-machines-threads) open as a tab in the right panel by default so your main thread stays visible.

- Hold `Cmd`/`Ctrl` while clicking (or middle-click) to open in the main view instead.
- Change the default in **Settings → Chat → Open subagents and side chats in**.
- From a right-panel tab, choose **Open in main view** to promote it.
- On mobile, they open in the inspector where available, or full screen otherwise.

## Side chats

Ask a quick side question about a thread without polluting its history. A side chat starts with the parent thread's context, folder, model, and permissions while the parent keeps working.

- **Start** (web/desktop): Send `/side <question>` or `/btw <question>`, or choose **Side chat** from the right panel's **+** menu.
- **Find later**: Listed under **Side chats** in thread details (web/desktop) or above the composer (mobile); hidden from the main sidebar.
- **Bring results back**: Click **Add to chat** in the side chat, or `@`-mention its title in the parent composer (not readable by external OpenCode servers).
- **Lifecycle**: Closing an unused side chat deletes it. Deleting or archiving the parent thread deletes or archives its side chats.

<!-- fork:begin fork-bots — see .fork/customizations.yaml#fork-bots -->

## Petals

A petal is a long-running agent with one ongoing conversation, such as one that
checks your inbox each morning or watches a repository. Petals have their own
section above **Threads** in the sidebar and never appear among your threads. The section
appears once you have a petal.
With the sidebar collapsed, their mascots sit beside the project switcher at the
top; pick one to open that petal.

Press **New petal** near the top of the sidebar, name the petal, and tell it its job in plain
words. It writes the job down, schedules its own wake-ups, and asks for anything
it needs, such as access to an account. Change the job later the same way, by
telling it. To give a petal a different mascot, pick one under **Mascot** in its
thread details, or right-click its card in the sidebar. The gear beside
**Petals** has its own **Compact cards** option, separate from the one for
threads.

A petal keeps what it knows in its own folder, not in the conversation, and each
scheduled wake starts a fresh session there. That keeps it consistent however
long it runs. Send `/clear` in a petal's conversation to give your next message a
fresh session too; the petal keeps its job and notes.

A wake that finds nothing replies "Nothing to report." and stays silent: no
notification and no unread mark. Deleting a petal's conversation also deletes its
scheduled tasks. Its tasks are listed with the rest under **Automations**.

Petals need the **No project** workspace and Claude. A new petal starts on Claude
Sonnet, since every scheduled wake uses your plan even when there is nothing to
report. Its wakes use whatever model its conversation is set to, so changing
the model there changes it for its wakes too. The wakes it schedules for itself
run at most every 15 minutes, and a few minutes later while you are chatting
with it; change the interval for a task under **Automations**. Scheduled wakes only run while the environment is running, so keep it on or install the
background service for a petal that should wake while the app is closed. Both
section headings fold their section.

Threads a petal starts for its work stay out of your thread list. The yarn button
in the petal's conversation, or in any of its threads, shows the petal's **Threads**
beside the conversation, grouped by what needs you, what is done, what is still
working, what is idle, and what you have settled. Search, filter and sort it
from the buttons at the top. It stays open as you move between them, with the one you are in
marked. When the window is too narrow for it and the right panel together,
opening one closes the other. When one of the petal's threads needs your
approval or an answer, or fails, the petal's card says so until you have opened
it. A petal's thread names
the petal at the top, so one click takes you back. Pin a thread to keep it in
your list; deleting or archiving the petal puts its threads back there too.

A petal hears from its threads. When one finishes a turn, fails, or waits for an
answer or an approval, a notice arrives in the petal's conversation and the
petal reports what needs you. A turn you watched finish in the thread still
reaches the petal, so its notes stay current, but it does not ping you about it. It can answer a
thread's questions when its job already settles them, but never approves an
action for one. A petal keeps a digest of what needs you, what is new and what
is in progress. Above its composer it shows one question at a time: pick an
answer and press **Send**, or **Reply** in your own words. When nothing needs you,
it shows a line saying where it stands. When one of its threads asks you a question or
waits on an approval, that shows above the petal's composer too, so you can answer it
without opening the thread. Rules every thread it
starts should follow, such as "open pull requests as drafts", go in the petal's
crew rules: tell the petal, and each thread it starts afterwards gets them.

To hand one of your own threads to a petal, right-click it and pick the petal
under **Petal**; pick **None** to take it back. The petal is told either way.
Archiving a petal also stops its scheduled wakes until you unarchive it.

When T3 Code updates how petals work, your existing petals get the new rules the
next time the app opens. Their jobs and notes stay as they are.

<!-- fork:end fork-bots -->
