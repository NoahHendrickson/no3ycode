# Working with threads

Use a separate thread for each task. Choose **New worktree** when a task needs its own Git branch and working directory; threads sharing a checkout share its branch, so T3 Code blocks branch switches while one is running.

## Filter the thread list

On web and desktop, open **Projects** beside Search. If you have multiple environments, expand **All environments** and uncheck the ones you want to hide. This also hides their drafts and search results. Check **All environments** to show everything again.

The app remembers your choices on this device. New environments appear by default. If you hide the last environment that contains your selected project, the filter switches to **All projects**. If you uncheck every environment, the app remembers the project and restores it when you select an environment that contains it.

## Start a thread

- **Web and desktop**: **New thread** opens the project picker when you have multiple open projects (unless the sidebar is filtered to one project). `Shift`-click to start in the current project. To reuse an existing worktree, choose **New thread in this worktree** from the branch toolbar.
- **Mobile**: **New thread** uses the current, filtered, or last-opened project. Disable **Settings → General → Use last project** to pick every time.
- **Defaults**: New threads inherit your last model and mode unless the project sets its own model default.

### Start without a project

Threads don't require a project. Pick **No project** (or press `mod+alt+n` on web/desktop) to start a scratch thread in `~/.t3/scratch/<date>-<slug>-<id>`.

- Deleting a scratch thread leaves its folder on disk.
- Git branch, worktree, and diff controls are hidden (and scratch threads are unavailable if your T3 data directory itself is inside a Git repo).
- Choose **Turn into project** from the thread menu to make the folder a project in place. To start a repository, choose **Initialize Git** in [Git actions](./source-control.md#show-git-actions).

### Start in the background and multi-model runs

- **Background start** (web/desktop): Press `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) in a new thread to submit it and immediately open another draft with the same workspace mode and base branch.
- **Send and go to next** (web/desktop): Press the same shortcut in an existing idle thread to send and open the next thread in the list. After the last thread, it opens a new thread. If your send shortcut already requires `Cmd/Ctrl+Enter`, add `Shift`.
- **Same prompt, multiple models** (web/desktop, Git projects): `Shift`-click models in a new thread's model picker to select several. Sending starts a separate thread and worktree for each model.

<!-- fork:begin fork-new-agent-draft — see .fork/customizations.yaml#fork-new-agent-draft -->

## Starting an agent

**New agent** at the top of the sidebar (`mod+n`) opens an empty chat. Start writing straight
away; nothing appears in the thread list yet. To send, choose a folder from the list under the
composer: your recent folders are listed, **All folders** shows the rest, and you can search by
name (in a very short window, pick from the pill above the composer instead). The draft then
takes its place under that folder, and its pill appears above the composer;
change the folder from that pill before sending and the draft moves with it.
The pill's menu searches folders by name, keeps pinned folders at the top, and sorts by
recent use or by name.
With more than one machine connected, a machine pill above the composer picks where the agent runs;
choose the machine before the folder, and "No folder" and folders on several machines follow it.
Clicking **New agent** again returns to the draft you left open.

Under the composer, **Start something new** suggests work from your open pull requests: fix
failing checks, resolve conflicts, address a review, merge an approved pull request, or review one
someone asked you to. Once you pick a folder that runs in its current checkout, it also suggests
committing or pulling changes and opening a pull request for your branch. Picking a suggestion
chooses its folder and adds the task to the composer, after anything you already wrote, for you
to edit and send.

The gear on the **Threads** row, or on a folder or group header when you hover it, opens the view options.
They set how the list is grouped, the folder order (**Sort folders**), and which folders it shows —
tick as many as you like; **All folders** clears the filter. Choose **Manual**
with grouping on to arrange folders yourself: drag a folder header above or below another. Hover a folder's
section to reveal its header buttons: the three dots open a menu with **Settle all threads** (every
active thread in that folder) and **Settings**, and the plus starts a thread in it directly.

<!-- fork:end fork-new-agent-draft -->

<!-- fork:begin fork-sidebar-scheduled-row — see .fork/customizations.yaml#fork-sidebar-scheduled-row -->

**Automations** below **New project** opens the Automations page: every automation across your folders
and environments in one list. Open an automation to change its trigger, instructions, model, and
workspace, or switch to **Run history** to see what it did; every run is a thread you can open
and reply to. **All runs** lists runs from every automation, newest first; use **Older** and
**Newer** to browse the full history. **New automation** starts one for any folder. Press Escape to return to
the thread you were on.
<!-- fork:end fork-sidebar-scheduled-row -->

<!-- fork:begin fork-scheduled-runs-off-sidebar — see .fork/customizations.yaml#fork-scheduled-runs-off-sidebar -->

Threads an automation starts stay out of your folder groups and live on the Automations page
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
its repositories from your folders. Creating the automation connects those repositories to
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

## Move a thread on the same machine

Choose **Move to project…** from an idle thread's menu or the command palette. The thread keeps its conversation and link. The next message runs in the destination project folder. Files stay in the folder where you left them.

If a turn fails because its workspace folder is missing, T3 pauses sending and shows recovery options at the end of the conversation. If you restore the folder yourself, use **Check again** to re-enable sending.

- **Change project folder** opens the folder picker on the thread's machine. Threads that use the project folder pick up the new path. For a thread in a missing worktree, **Choose folder** changes that thread's workspace.
- **Continue without project** moves only this thread to an empty folder managed by T3 Code. Use **Move to project…** when you want to attach it to a project again.

## Sidebar layout and organization

- **Resize or hide** (web/desktop): Drag the sidebar's right edge past its minimum width to hide it; hover the left window edge and click or drag the handle to bring it back.
- **Drop files onto a thread** (web/desktop): Drag files from your computer onto any thread row to open it and attach them to its composer.
- **Pin and reorder**: Pin a thread from its menu (on web and desktop, also from the pin button that appears when you hover or focus its card). On mobile, use **Arrange threads** or **Move up / Move down** in the thread menu. Custom order syncs across devices (requires an up-to-date server).
- **Undo** (web/desktop): Unpinning, settling, snoozing, archiving, or discarding a draft shows a 5-second **Undo** toast (`mod+z`).
- **Titles**: Choose **Regenerate title** from a thread's menu, or customize title style in **Settings → Threads → Text generation → Thread title instructions** (global or per-project).

<!-- fork:begin fork-sidebar-profiles — see .fork/customizations.yaml#fork-sidebar-profiles -->

### Show threads only

On web and desktop, the icon left of **Settings** at the bottom of the sidebar opens a menu with
two views. **Projects and threads** is the default. **Threads only** lists just your threads.

Projects and their threads are hidden in this view, including ones waiting for your answer. Nothing
is archived or stopped: switch back to see them. Each device remembers its own view.

On iPhone, the **Threads** and **Projects** tabs at the bottom are these two halves: Threads has your
threads, and Projects has your projects.

<!-- fork:end fork-sidebar-profiles -->

<!-- fork:begin sidebar-v2-project-grouping — see .fork/customizations.yaml#sidebar-v2-project-grouping -->

On web and desktop, drag a pinned card to change its place among the pins; the other pins slide
aside to show where it will land, and the order survives a refresh. Threads do not move between
sections by dragging — use the row's own actions (**Pin**, **Settle**, **Snooze**) or its menu
for that. With the **Threads** row set to **Manual**, drag a folder header above or below
another to arrange the folders themselves.

<!-- fork:end sidebar-v2-project-grouping -->

### Working section (beta)

Enabled by default (**Settings → General → Working section**, per device). Unpinned threads that are actively running—or waiting on subagents, watched PRs, or monitors—collapse into a **Working** section below Active, and return to the top of Active when they finish, fail, or need input. Threads in a group (beta) stay with their group in Active or Pinned.

On web and desktop, drag a thread in **Active** to change its position. When a thread returns from **Working**, it goes to the top of **Active**. The other threads keep their order.

<!-- fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints -->
<!-- No Thread groups section: no3y has no setting for them. -->
<!-- fork:end fork-sprints -->

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** on web, desktop, or mobile (per device) to group active threads into collapsible project folders. Pinned threads stay above; Snoozed and Settled stay below. In this mode, the Working section and active thread reordering are disabled (dragging a thread onto the composer on web/desktop still works). On web and desktop, drop a thread on another project's folder to open **Move to project…** with that project first.

On web and desktop, set **Settings → General → Project order** to **Manual**, then drag a project heading onto another heading to move the folder and its threads. Pinned projects stay above unpinned projects.

<!-- fork:begin sidebar-v2-status-grouping — see .fork/customizations.yaml#sidebar-v2-status-grouping -->

### Group threads by status

On web and desktop, open the view options on the **Threads** row and choose **Group by → Status**
to split active threads into **Needs input**, **Completed**, **Working**, and **Idle**. Needs
input holds approvals, questions, and failed runs. A completed thread stays in **Completed**
while you have it open and for five minutes after you leave it, then moves to **Idle**. Idle
threads settle on the usual schedule. New threads you have not sent yet sit in a **Drafts**
group at the very top, and pinned threads get a **Pinned** group of their own below it. Settled
threads sit under a **Settled** group in the same style whatever the grouping. This replaces
grouping by folder and the Working section while it is on, and each device keeps its own choice.

To see statuses inside each folder, choose **Group by → Folder, then status**. Folders and
their status groups fold separately, and a folder's unsent threads stay in it. The choice is available
when the sidebar shows more than one folder.

<!-- fork:end sidebar-v2-status-grouping -->

<!-- fork:begin no3y-thread-grouping — see .fork/customizations.yaml#no3y-thread-grouping -->

On iPhone, tap the group and sort button beside the search field on **Threads** and choose
**Status**, **Folder**, or **None** under **Group by**. Pinned threads and drafts stay above the
groups, and Snoozed and Settled stay below. Tap a folder's name to fold it. Your choice stays on
that iPhone.

<!-- fork:end no3y-thread-grouping -->

<!-- fork:begin sidebar-section-mark-read — see .fork/customizations.yaml#sidebar-section-mark-read -->

### Mark a section as read

Hover a section header with unread threads and click **Mark all as read** (grouped by folder, it's in
the folder's menu). On **Projects** this also covers the threads under them. Threads that failed or
need your input keep their marks. To bring one back, choose **Mark unread** from its menu.

<!-- fork:end sidebar-section-mark-read -->

<!-- fork:begin sidebar-v2-compact-cards — see .fork/customizations.yaml#sidebar-v2-compact-cards -->

### Compact cards

On web and desktop, turn on **Compact cards** in the view options on the **Threads** row to show
each thread on one line. The title keeps its status mark, and icons show a pull request, a
running terminal, a remote machine, and whether the thread is on a branch or its own worktree.
Hover a card to see its project, branch, and model.

<!-- fork:end sidebar-v2-compact-cards -->

<!-- fork:begin fork-sprints — see .fork/customizations.yaml#fork-sprints -->

### Sort and filter projects

On web and desktop, open **Sort and filter projects** beside the gear on the **Projects** header.
**Manual** starts with the oldest project first. Drag anywhere on a project card or grid tile
to move it within **Projects**. New projects appear at the end. In list view, drop a card on
a thread to open them side by side, or on a chat pane to open the project there. Neither
changes the project order.

Switch to **Recent activity** to put projects with recent work in their own
conversation or child threads first, or **Alphabetical** to sort by name. Returning to **Manual**
restores your order on this device.

Under **Show in sidebar**, uncheck a project to hide it and its nested threads on this device. All projects start checked,
including new ones. You can reopen the menu and check a project again even if you hide them all.

Opening a hidden project or one of its threads leaves it hidden in the sidebar. Work continues,
but the **Projects** section won't show requests for approval or input from that project.
Keep a project checked if you rely on those signals. **Mark as read** in this section skips
hidden projects and their threads.

<!-- fork:end fork-sprints -->

<!-- fork:begin fork-sprint-thread-list — see .fork/customizations.yaml#fork-sprint-thread-list -->

### Threads under each project

On web and desktop, open **View settings** on the **Projects** header and turn on **Show threads**.
If you’re using the grid, turn off **Show as grid** first. The list shows threads that are working,
need your attention, or have unread results. Idle threads stay for ten minutes. The open thread
stays visible, and its ten minutes start when you leave it. Folding **Projects** keeps the timer
running. When you reload or switch away from the list view, returning to it uses each thread’s
last completion time.

Hover over a thread to pin, snooze, or settle it. Right-click for the same actions and **Rename thread**.
**Pin in project** keeps idle threads visible on this device without pinning them in the main
**Threads** list. Click the pin to unpin a thread. If its ten minutes have passed, it disappears
when you unpin it unless it’s open.

Threads move out of the sidebar as soon as the project’s **Threads** tab lists them under
**Settled**. Open threads stay until you leave them, pinned threads until you unpin them, and
threads you’re renaming until you finish or cancel. A settled thread returns if it starts working
or asks for your input. You can also un-settle it from the **Threads** tab or find idle threads there.

Click the arrow beside a project name to fold or expand its threads. Click a thread to open it.
To start each row with the title, turn off **Show provider icons** in the same menu.

Click the pull request number beside a thread to open its pull request. When you have two or more
machines saved, a computer icon beside the status shows where the thread runs. Hover over the row to see the machine
name when the sidebar is narrow.

The **Compact cards** setting under **Threads** also applies to these threads. The setting under
**Projects** controls the project cards. Each device remembers your choices.

<!-- fork:end fork-sprint-thread-list -->

<!-- fork:begin fork-sprint-thread-split — see .fork/customizations.yaml#fork-sprint-thread-split -->

Click a thread under **Projects** in the sidebar to give it the full workspace. Click the
project tile, name, or **Open project chat** button above the thread to return to the project
with that thread open in the right panel.

Open a thread from the project’s **Threads** tab to keep the project chat beside it. Use
**Details** to view project chat details or **Threads** to return to the list.
Drag the divider to resize the project chat.
This device remembers one width across all projects and threads. Click **×** to hide the chat.
This device remembers that choice for each project. Click the project tile, name, or
**Open project chat** button above the thread to bring it back. On narrow windows it opens
over the thread. Press **Escape** to dismiss it.

<!-- fork:end fork-sprint-thread-split -->

<!-- fork:begin fork-sprints-grid — see .fork/customizations.yaml#fork-sprints-grid -->

### Projects as a grid

To see more projects at once, open the settings menu on the **Projects** header and turn on
**Show as grid**. Each project is then just its tile. A tile's corner shows how many threads
need you, a blue dot when there is something new to read, a **!** when a thread failed, or a
moving mark while work is running. A tile with nothing to report is dimmed. With a mouse, hover a
tile to see its name; on a touchscreen, use the list view to see names. Each device keeps its own choice.

<!-- fork:end fork-sprints-grid -->

<!-- fork:begin no3y-projects-grid — see .fork/customizations.yaml#no3y-projects-grid -->

On iPhone, projects have their own **Projects** tab: tap the grid button at the top to switch
between rows and tiles. Tiles there keep their full colour, unlike on web and desktop.

<!-- fork:end no3y-projects-grid -->

<!-- fork:begin fork-project-tile-size — see .fork/customizations.yaml#fork-project-tile-size -->

### Project tile size

On web and desktop, **Tile size** in the **Projects** settings menu makes every project's tile small, medium or
large, in the list and the grid. Each device keeps its own choice. To resize the art inside one
project's tile instead, open that project, click its tile and change **Art size**.

<!-- fork:end fork-project-tile-size -->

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

- **Automatic settlement** runs even while your apps are closed. By default, the server settles a thread after 7 days of inactivity or when [its PR](#link-a-pull-request) merges or closes. Active work, pending questions or approvals, and background work the agent is waiting for block automatic settlement. Configure rules in **Settings → Threads** (per environment or **All environments**), including **Keep threads with a PR**. When an agent merges a PR or is woken by its merge or close, it can keep the thread open if work or a question for you is left.
- **Per-thread override**: Click the thread's title above the chat → **Auto-settle behavior → Never** to exempt a single thread.
- **Drag-to-settle** (web/desktop): Press and drag down/up from a thread's **Settle**, **Un-settle**, or **Wake** button to act on a contiguous range (`Esc` cancels).
- **Offline settle/snooze**: Queues locally (**Pending** / **Waiting to sync**) and syncs on reconnect; remote changes take precedence if the thread changed in the meantime.
- **Worktree cleanup on settle**: Enable **Run in the thread's worktree when the thread settles** on a project action (or `"runOnSettle": true` in `t3.json`), e.g. `cargo clean`, to reclaim disk space automatically in worktree threads.

![Dragging down from one thread's Settle button selects the threads below it; releasing settles all of them and the Settled count goes up](./images/drag-to-settle.webp)

### Snooze options

Customize presets in **Settings → Threads → Snooze options** (durations like `3 hours` or times like `9:00 PM tomorrow`), or pick **Snooze → Custom…** for an exact date/time or duration. **Snooze → Indefinitely** keeps a thread snoozed until you wake it (it still wakes early on approvals, questions, errors, or new messages). Choose **Wake thread** to bring a thread back early.

## Link a pull request

The server automatically links open PRs matching an unsettled thread's branch. On web/desktop, right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread** to override it.

Merging or closing a PR can settle the thread if you opened it there, checked it out there, or linked it yourself. This also applies to other PRs in the same stack. While any linked PR is open, merging or closing another PR cannot settle the thread.

An agent can also designate a PR for review when it launches a dedicated thread. That PR can settle the review thread even in a separate worktree. A fork keeps the PR link but loses the review designation. Asking for a review in an existing thread or having the agent link a PR for context doesn’t give it that designation.

## Find and reference work

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, PR, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy reference**: Copies the linked PR URL if one exists, otherwise a thread link that pastes into any composer as a thread chip. Use **Copy link** in the thread menu (or **Copy thread** on mobile) to force a thread link, or **Copy other → Thread ID** for scripts and the `t3` CLI.

## Usage limits, subagents, and thread details

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**—or enable defaults in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**). If the provider refuses a scheduled resume without giving a new reset time, T3 Code retries after 2, 5, and 15 minutes. Choose **Cancel auto-resume** or stop the thread to cancel the next retry.
- **Subagents**: Follow delegated work in the conversation or tap the agent count beside the collapsed work duration on mobile. On web and desktop, you can also use **Lineage** or the right panel's **Subagents** tab. With proactive panels enabled, the tab opens automatically when a new subagent starts. After you dismiss it, it stays closed until another subagent starts or you reopen it. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only. Message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Customize thread details**: Right-click the thread details card or open **Settings → Appearance → Thread details** to show or hide rows. [Git actions](./source-control.md#show-git-actions) is hidden by default on web and desktop.

## Open a thread beside the one you are in

On web and desktop, subagents, side chats, and [threads on linked machines](./remote-access.md#read-a-linked-machines-threads) open as a tab in the right panel by default so your main thread stays visible.

![The right panel, highlighted, open beside a thread. Its + button opens a new tab: Browser, Terminal, Files, Diff, Pull request, Linked items, Device, or Side chat](./images/right-panel.webp)

- Hold `Cmd`/`Ctrl` while clicking (or middle-click) to open in the main view instead.
- Change the default in **Settings → Chat → Open subagents and side chats in**.
- From a right-panel tab, choose **Open in main view** to promote it.
- On mobile, they open in the inspector where available, or full screen otherwise.

## Pop a thread out into its own window (beta)

In the desktop app, enable **Settings → Labs → Thread pop-out windows**. Then choose **Pop out into window** from the thread's title menu, its right-click menu in the sidebar, or the command palette. You can also bind a key to `thread.popout`. The thread opens in its own window, so you can keep it on another screen while you work in the main window.

- A pop-out shows one thread with its thread details, terminal, and right panel. Files, diffs, pull requests, and commands you open or run there stay in that window. It has no thread list.
- To bring a thread back, choose **Return to main window** from the pop-out's title menu, or **Bring back here** in the main window. Closing the pop-out also returns the thread, and leaves the main window where it is. A running turn and open terminals continue.
- When you follow a link to another thread from a pop-out, its own window comes forward if it has one. Otherwise, the thread opens in the main window. A quote takes you to the quoted text in the window that shows it.
- New threads, Settings, and the command palette open in the main window. The pop-out stays open.
- A browser tab that the desktop app hosts stays in the main window. Its tab in the pop-out offers **Return to main window to view browser**. Side chats and other threads opened as right-panel tabs show again when the thread returns.
- Pop-outs close with the main window.

## Side chats

Ask a quick side question about a thread without polluting its history. A side chat starts with the parent thread's context, folder, model, and permissions while the parent keeps working.

- **Start** (web/desktop): Send `/side <question>` or `/btw <question>`, or choose **Side chat** from the right panel's **+** menu.
- **Ask about a passage** (web/desktop): Select text in an assistant message or an HTML preview in the chat and click **Ask in side chat**. A new side chat opens with the selection quoted in its composer. Nothing is sent until you send it, and the parent thread's draft stays as it is. The action shows once the thread's worktree is set up, and needs a server that supports side chats.
- Side chats stay in their original project. To continue in another project, choose **Fork from this response** under a reply, then move the new thread. On web and desktop, **Context from** links back to the thread that supplied the side chat's context.
- **Find later**: Listed under **Side chats** in thread details (web/desktop) or above the composer (mobile); hidden from the main sidebar.
- **Bring results back**: Click **Add to chat** in the side chat, or `@`-mention its title in the parent composer (not readable by external OpenCode servers).
- **Lifecycle**: Closing an unused side chat deletes it. Deleting or archiving the parent thread deletes or archives its side chats.
