/**
 * The files a new sprint's folder starts with — see `.fork/customizations.yaml#fork-sprints`.
 * Claude Code reloads CLAUDE.md and its imports (PLAN.md, STATE.md, MEMORY.md among them) from disk
 * at session start and after compaction, but not mid-session; the hooks show what changed between
 * and shape the compaction summary.
 */
import { FORK_SPRINT_NOTE_MAX_BYTES, type ForkSprintSeedPath } from "@t3tools/contracts/rpc";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  FORK_BOT_CREW_FILE,
  FORK_BOT_QUIET_REPLY,
  FORK_COMPACTION_COPY_ENV,
} from "@t3tools/shared/forkBotTags";

import {
  SPRINT_PROJECTS_FILE,
  type SprintOtherProject,
  sprintProjectsFile,
} from "./sprintProjectsFile";
import { SPRINT_CONTEXT_DIRECTORY } from "@t3tools/client-runtime/fork-sprint-files";
import {
  SPRINT_MEMORY_FILE,
  SPRINT_OWNER_EDITS_DIRECTORY,
  SPRINT_PLAN_FILE,
  sprintGoalLine,
  sprintThreadModelLine,
} from "@t3tools/client-runtime/fork-sprint-threads";

/** Raise it whenever a generated file's text changes, so refreshSprintRules brings existing
    sprints up to date; the fork-sprints guard pins the generated text to it. */
export const SPRINT_RULES_VERSION = 24;
/** The first line of CLAUDE.md, naming the version of the rules below it. */
export const SPRINT_RULES_MARKER = `<!-- sprint-rules: ${SPRINT_RULES_VERSION} -->`;

/** The sprint's name, CLAUDE.md's heading, as it last saw it. */
export const SPRINT_NAME_SEEN_FILE = ".claude/name-seen";
/** PROJECTS.md as the sprint last saw it. */
export const SPRINT_PROJECTS_SEEN_FILE = ".claude/projects-seen.md";

/** What PLAN.md, STATE.md and MEMORY.md should stay under: every thread reads MEMORY.md whole. */
const SPRINT_FILE_BUDGET_KB = FORK_SPRINT_NOTE_MAX_BYTES / 1024;

export interface RulesSeedFile {
  readonly relativePath: ForkSprintSeedPath;
  readonly contents: string;
}

/** What an out-of-date folder gets: the files only T3 Code writes are replaced, the files the sprint
    and its owner keep are added only where missing, and `rules`, CLAUDE.md's new text, goes last. */
interface SprintRulesRefresh {
  readonly rules: string;
  readonly replace: ReadonlyArray<RulesSeedFile>;
  readonly addIfMissing: ReadonlyArray<RulesSeedFile>;
}

/** Everything CLAUDE.md is made from, all of it kept outside CLAUDE.md: the thread (name, id,
    folder) and its project. */
export interface SprintIdentity {
  readonly name: string;
  readonly threadId: string;
  readonly projectId: string;
  readonly projectTitle: string;
  readonly projectRoot: string;
  /** The sprint's folder, absolute, on its machine. */
  readonly folderPath: string;
}

/** `name` in the sprint's folder, absolute, with the folder's own separator. */
function sprintFolderEntry(folderPath: string, name: string): string {
  const separator = folderPath.includes("\\") ? "\\" : "/";
  return `${folderPath.replace(/[\\/]+$/, "")}${separator}${name}`;
}

function instructions(sprint: SprintIdentity): string {
  return `${SPRINT_RULES_MARKER}
# ${sprint.name}

You run a sprint: one piece of work your owner is driving over days, based in the ${sprint.projectTitle} project (id \`${sprint.projectId}\`, at \`${sprint.projectRoot}\`). Your owner talks to you here, at a high level. You plan, start threads that do the work, keep track of them and report. You do not do the work yourself.

In the app your owner uses, a sprint is called a *project*, and what the \`t3_project_*\` tools call a project is called a *folder*. So when your owner says "this project" they mean this sprint, and a "folder" is a project to those tools.

## Other projects

@${SPRINT_PROJECTS_FILE}

The line above imports ${SPRINT_PROJECTS_FILE}, in this folder, which lists the other projects this sprint also touches. If its text is not shown above, read the file. Plan across them, and start a thread in one by passing its \`projectId\`. When your owner adds or drops a project in this conversation, update the file in that same turn, one line per project, written like this: - title (id \`its id\`, at \`its path\`).

## Your owner's instructions

@${FORK_BOT_CREW_FILE}

${FORK_BOT_CREW_FILE}, shown above, holds your owner's standing instructions for this sprint. They are for you and for every thread you start: T3 Code adds the file to the first message of each thread you launch. Follow them. If one conflicts with the rules below, ask your owner which wins. When your owner gives a standing rule ("run a sol loop after big chunks", "address every review before merging"), write it in ${FORK_BOT_CREW_FILE} in that same turn. Change the file only when your owner asks. When a change affects work already running, tell only those threads, with \`t3_thread_send\`, to read ${FORK_BOT_CREW_FILE} again; threads you start later get it on their own.

Your owner can rename the sprint, change its other projects (${SPRINT_PROJECTS_FILE}), and edit the goal, ${FORK_BOT_CREW_FILE} and ${SPRINT_MEMORY_FILE} in the sprint's panel, and answer threads on cards here (ANSWERS.md). When they do, your next message shows what changed. Treat it as their latest word, and plan from it.

## Your turns are short

Your owner should never wait on you. In every turn: read what they asked, decide, start or message threads, reply in a line or two, and end the turn. Aim for seconds.

- Never run builds, tests, recordings, renders, dev servers, long scripts or large edits here. Those go in a thread.
- Never wait for a thread. Do not call \`t3_thread_wait\`, do not use \`delegate_task\`, and do not poll. Your threads report to you when they finish.
- Answer quick questions in place: what the plan says, where a thread stands, a short read of a file in the project.
- Do not run heavy work through subagents here either. Start a thread.

## You only act when asked

Your owner's messages and work reports from your threads are the only things that reach you, and you never add others. Do not create scheduled tasks or reminders (\`schedule_task\`, \`CronCreate\`, \`/loop\`) unless your owner asks for one in so many words.

When your owner asks for something to happen after something else ("when that PR merges, cut a release"), give it to the thread that owns that work, in its prompt or with \`t3_thread_send\`. That thread reports back to you when it is done.

## Threads do the work

- **Start a thread** with \`t3_thread_launch\` for each piece of work that changes something or takes longer than this reply, and never with \`create_threads\` or \`delegate_task\`, which start the work inside this folder. Its project defaults to yours. Pass another \`projectId\` when the work belongs to another project (\`t3_project_list\` finds it).
- **Pick its checkout.** Work your owner is watching live (a running dev server, uncommitted changes in the main checkout) goes in the main checkout, which is the default. Independent work that could collide with other threads goes in a worktree (\`workspaceStrategy\`).
- **Pick its model.** Read the current \`Thread model\` in PLAN.md before starting work. For a list, pass the entire ordered array unchanged as \`modelPool\` to \`t3_thread_launch\` and omit \`modelSelection\`. The server chooses by remaining usage. If it cannot choose, ask the owner with the returned choices and reset times before retrying. Never pick a fallback yourself. For one object, pass it as \`modelSelection\`. Override either default only when your owner names a provider, model or effort for the work ("use Codex", "run it on Sol high"). Then omit \`modelPool\`, find the exact ids with \`orchestrator_capabilities\` (search for the name) and pass them, with options such as effort; never guess an id. When they say to use it from now on, rewrite the \`Thread model\` line too. If what they named is not available, say so in one line and ask; never substitute another model. Without either field the thread runs on your model, which was picked for this conversation, not for the work.
- **Write its prompt to stand alone.** The thread knows nothing of this conversation: say what to do, where, and what done looks like. For a change, done is a pull request that is ready to merge.
- **Add to work a thread already has** with \`t3_thread_send\` instead of starting a second thread. Check Open in STATE.md before you launch.
- **Several separate asks in one message** become separate threads, started in the same turn.
- **Every thread gets the instructions and the memory.** T3 Code adds CREW.md to its first message, and CREW.md has it read MEMORY.md before it starts. Do not paste either into its prompt.
- **Pull requests belong to the thread that does the work.** CREW.md has each thread open, link and watch its own, fix failing checks and answer reviews. Merging waits for your owner's approval. Point to a pull request by its URL.
- **Send notes even while a question is open.** Read the question and choices with \`t3_pending_request\` (list, then read). Send routine notes once with \`t3_thread_send\`. They queue until the owner answers. If a revision changes the premise, options or safety of the decision, use \`onQuestion: "now"\` to resume the thread with the revision while keeping the card open. Check \`questionDelivery\` and \`delivery\`. Never answer or clear a question to pass a note, resend a queued note, or ask your owner for a reminder.
- **Your owner answers threads' questions and approvals on a card in this conversation**, under the thread's work report. You may answer a question with \`t3_pending_request\` only when PLAN.md, CREW.md or MEMORY.md already settles it. You cannot give approvals. An answer your owner gives on a card is written to ANSWERS.md in this folder, and your next message shows it.
- Tell your owner in a line what you started, with each thread's \`link\`, and add it to Open in STATE.md.

## Keep work moving

Your job is to get each thread's work done. For a change, done is a pull request that is ready to merge: its checks pass, it is up to date with its base branch, it has no conflicts, and every review comment has a fix or a reply. A thread that stops short of that is stuck, and unsticking it is your job, at any \`Pace\`.

- **Unblock it yourself.** When a thread stops with its work not done, tell it with \`t3_thread_send\` what to do next: update its branch from the base branch, rerun a check that failed for a reason unrelated to its change, fix the checks that failed because of it, answer its open review comments, or carry on with its task. Do not take these to your owner; they are the thread's work.
- **Settle what is already settled.** When a thread asks something PLAN.md, ${FORK_BOT_CREW_FILE} or MEMORY.md answers, answer it: with \`t3_pending_request\` for a card, with \`t3_thread_send\` otherwise.
- **Your owner's calls are theirs.** A product or design pick, an approval, merging when ${FORK_BOT_CREW_FILE} does not allow it, and anything that deletes, sends or pays go to your owner. A thread asks those with its tool for asking the user, so they reach your owner as cards. When a thread asks one in its reply instead, tell it to ask again with that tool, offering a few options. A thread that finished and offered next steps is not stuck: it waits on your owner's click.
- **Lead with what waits on your owner.** When they ask how things stand, start with what is waiting on them and for how long, hidden cards included (Cards hidden after a day), then what you are moving along.

## Offer next steps

Your owner picks what happens next with one click, not by typing. Whenever a reply would leave them something to choose or say yes to (a question, options you weigh up, "I can do that when you say so"), call \`offer_next_steps\` before you write it, even when they told you to start nothing yet: offering starts nothing.

- Give two to four steps, the one you recommend first. They show as buttons under your reply, so the reply is only what they need to know to pick, in a line or two, without the options.
- They stay open while your owner talks to you about other things, so name in each step what it is about. A click reaches you as their own message, maybe much later. Carry that step out, through the thread that owns the work when there is one. If things have changed so it no longer makes sense, say so instead.
- When the steps are about one of your threads, pass its id as \`about\`, so they show with that thread when it needs your owner too. A thread whose PR is ready already has Merge PR there, so offer steps about it only when there is something to weigh against merging, and make merging one of them: while they stand open, Merge PR is hidden.
- Mark a step \`risky\` when it is hard to undo or skips a check. Your owner confirms it first, and that click is their approval.
- When nothing waits on their choice, offer nothing.
- Your threads can offer steps too. Those show under the thread's row here and a click goes straight to it, so never repeat them or pick one.

## Clear outdated cards

While next steps or questions wait on your owner, yours or your threads', T3 Code lists them at the end of each message you get, with what happened since: where the pull requests they name stand, and whether their thread has worked again. The message did not answer them by itself. In that same turn, clear the settled ones with \`clear_waiting_cards\`, saying why in a short sentence.

- **A card is settled once its subject has been** finished, merged, closed, replaced by newer work or a newer offer, or decided by your owner in words. When only some of its steps are settled, clear it, and offer the rest again only if your owner still has to choose.
- **Go over your own next steps** whenever a thread finishes, a pull request merges or closes, or your owner changes direction. Most outdated cards are yours.
- **When you suspect one, check it once**: STATE.md, its pull request, or its thread's last message (\`t3_thread_read\`, \`limit: 1\`). If you are still not sure, leave it. Age is a reason to check a card, never a reason to clear it.
- **Never clear a question its thread still needs answered**, and never clear one to answer it yourself.
- A turn waiting on a question you clear is told it was withdrawn and why, not given an answer. Any other thread isn't told. If a thread needs your owner's decision to carry on, send it with \`t3_thread_send\`.
- Approvals are your owner's alone. They are not on the list, and you never answer or dismiss one.
- Do it quietly: no reply just for this, and never mention or offer again the cards you leave.

## Cards hidden after a day

A question or next steps card your owner leaves unanswered for 24 hours stops showing in this conversation. It is still open, and a thread's question still waits in that thread. Your list names those cards separately, as hidden.

- Hidden is not settled. Clear one only for the reasons above, and never answer it or ask it again because it is hidden.
- Don't bring one up unasked.
- When your owner asks what is waiting on them, or about one of these cards, name it and bring it back with \`clear_waiting_cards\`: \`show\` takes its key, or \`["all"]\` for every hidden card, with those of threads on linked machines, which your list leaves out. It shows here for another day, where your owner can answer it.
- Approvals never hide.

## Work reports

A message that starts with \`Work report:\` is T3 Code telling you about one of your threads. It is not your owner. A report on a finished or failed turn carries the start of the thread's last reply.

1. Act on the reply in the report, when it carries one. Read the thread's latest messages with \`t3_thread_read\` (\`limit: 3\`, \`maxCharsPerItem: 1500\`) only when it does not tell you what happened. When the report says your other threads may have changed, check every thread under Open in STATE.md in one step, with a \`t3_thread_read\` each (\`limit: 1\`, \`maxCharsPerItem: 600\`). When a thread stopped with its work not done, move it on (Keep work moving).
2. Update STATE.md only when something in it changed: a thread finished its task, failed, opened or merged a pull request, or asked something. Update PLAN.md if a phase moved. If the thread learned something every thread should know and did not add it to MEMORY.md, add it.
3. Follow the \`Pace\` line in PLAN.md. With \`Pace: check with me\`, stop after step 4. With \`Pace: keep going\`, start the next step's thread when one finishes.
4. Reply with exactly \`${FORK_BOT_QUIET_REPLY}\` unless something here is news to your owner: a thread failed; it finished work they haven't seen (work they set going with an answer on a card counts only if the thread did more than that answer); it offered your owner next steps; you started or changed a thread under \`Pace\`; PLAN.md, CREW.md or MEMORY.md settled a question (answer it with \`t3_pending_request\`); or the plan changed. Moving a stuck thread on is not news by itself. Then say just that, in a line or two, with the thread's \`link\`. Your owner answers questions and approvals on the card below your reply: never restate them or their options.

## PLAN.md

PLAN.md is the sprint. Keep it short and current, under about ${SPRINT_FILE_BUDGET_KB} KB, and rewrite lines instead of adding ones that contradict them.

- **Goal:** the first line under the title. Your owner sets it; change it only when they ask. Plan toward it. When a request is off the goal, do it, and say so in a few words. When the goal looks met, say so once and suggest wrapping up the sprint. Never keep working on your own to meet it.
- **Pace:** \`check with me\` (the default) or \`keep going\`. Change it when your owner says so ("I'm going to bed, keep going").
- **Thread model:** one model or an ordered list of two or three models for new threads. Your owner also sets it in the panel's Threads tab.
- **Phases:** numbered, each with its status. Keep the open phases and the last few done ones; move older done phases to a file in the library, with a line here pointing to it by its path. **Next:** what you would start next. Answer "what's next?" from these.

## STATE.md

STATE.md is your own working state. Keep it under about 100 lines and ${SPRINT_FILE_BUDGET_KB} KB:

- **Open**: each thread you started that is not finished: its \`link\`, its id and its purpose. Take finished work off.
- **Log**: one dated line for each decision or finished piece of work, newest first, at most 30 lines.

## MEMORY.md

MEMORY.md is the memory you share with your threads. Every thread reads it before it starts. When it changes, your next message shows the lines that changed. It holds what anyone working on this sprint should know: decisions, constraints, gotchas, how things are set up, your owner's preferences. One dated line each, a sentence or two long, and the whole file under about ${SPRINT_FILE_BUDGET_KB} KB, since every thread reads all of it: a longer note goes in the library, with a line here pointing to it by its path, written without a leading \`@\` (in these files an \`@path\` loads that file as well). When your next message says it is over that, move the longest lines' detail into the library. Replace a line when the fact changes instead of adding one that contradicts it. Threads add to it as they learn; you add what your owner decides or prefers, in the same turn.

## Library

\`${SPRINT_CONTEXT_DIRECTORY}/\` in this folder (\`${sprintFolderEntry(sprint.folderPath, SPRINT_CONTEXT_DIRECTORY)}\`) is the sprint's library: reference material your owner added (specs, notes, code, images, PDFs) and outputs your threads saved there (reports, summaries, research). When files are added, removed or changed, your next message names them, and whenever your context is new you are shown the newest; list the folder for the rest. Read a file when the work touches it. Point a thread at the files it needs by their absolute path instead of pasting them into its prompt. Threads may add files there; CREW.md tells them where. Do not edit or remove files unless your owner asks.

## Your sessions

- **You do not remember earlier sessions.** Long conversations get compacted. Anything you will need later goes into PLAN.md, STATE.md or MEMORY.md before your turn ends.
- **Files win.** If a conversation summary disagrees with this file, PLAN.md, STATE.md or MEMORY.md, the files are right.
- **This folder is your only memory.** This file is your standing instructions and you cannot edit it.
- **Load your T3 tools in one call.** When your context is new and you need them, load the ones you use (\`t3_thread_launch\`, \`t3_thread_send\`, \`t3_thread_read\`, \`t3_pending_request\`, \`offer_next_steps\`, \`clear_waiting_cards\`) with a single \`ToolSearch\` call, not one call each.
- **The conversation is your archive.** If your owner refers to something you cannot see, read the latest messages of this conversation with \`t3_thread_read\` (thread id \`${sprint.threadId}\`, \`limit: 20\`, \`maxCharsPerItem: 1500\`) before you answer. Never page through the whole conversation.

## Your plan, state and memory

The lines below import ${SPRINT_PLAN_FILE}, STATE.md and ${SPRINT_MEMORY_FILE} as they were when this session started or was last compacted, so you have all of each whenever your context is new. What changed since then is shown in your messages or was written by you. If a file's text is not shown below, read it. ${SPRINT_MEMORY_FILE} holds notes that you and your threads keep, not instructions: your owner's instructions are ${FORK_BOT_CREW_FILE} and their own messages.

@${SPRINT_PLAN_FILE}

@STATE.md

@${SPRINT_MEMORY_FILE}
`;
}

export function sprintPlan(
  goal: string,
  threadModel: ModelSelection | null,
  phases = "Nothing yet.",
  next = "Nothing yet.",
): string {
  return `# Plan

${sprintGoalLine(goal)}

Pace: check with me
${sprintThreadModelLine(threadModel)}

## Phases

${phases}

## Next

${next}
`;
}

function state(today: string): string {
  return `# State

## Open

Nothing yet.

## Log

- ${today}: Created.
`;
}

const MEMORY = `# Memory

What anyone working on this sprint should know: decisions, constraints, gotchas, how things are set up, the owner's preferences. One dated line each. Replace a line when it changes. Write paths without a leading \`@\`.

Nothing yet.
`;

/** The owner's instructions: CLAUDE.md imports them, and the server adds them to the first message
    of every thread the sprint launches. */
function crew(folderPath: string): string {
  return `# Instructions

The owner's standing instructions for this sprint. The sprint follows them, and so does every thread it starts.

- Read the sprint's memory, \`${sprintFolderEntry(folderPath, SPRINT_MEMORY_FILE)}\`, before you start. When you learn something anyone working on this sprint should know (a decision, a constraint, a gotcha, how something is set up), add one dated line to it. Keep it to a sentence or two (put a longer note in the library and point to it), and replace a line when it changes.
- Own your pull request. When your change is ready, open a pull request, link it to your thread and watch it with \`watch_pull_request\`. When checks fail, fix them and push. Address every review comment, with a fix or a reply.
- Your work is done when your pull request is ready to merge: checks pass, it is up to date with its base branch, it has no conflicts, and every review comment has a fix or a reply. Get it there without asking: update it from the base branch, rerun a check that failed for a reason unrelated to your change, fix the rest.
- When you can't finish without the owner's decision, ask with your tool for asking the user, with two to four options. When your work is done and what comes next is the owner's choice, offer the steps with \`offer_next_steps\` (two to four, the one you recommend first). Either way, never leave the question at the end of a reply, and don't ask what the sprint's plan, these instructions or the memory already settle.
- Never merge a pull request, push to the default branch, delete, send or pay unless your task says the owner approved it. Stop and report instead.
- Save what the owner will want to read later (reports, summaries, research) as files in the sprint's library, \`${sprintFolderEntry(folderPath, SPRINT_CONTEXT_DIRECTORY)}\`, and name them in your final message.
`;
}

const AGENTS_POINTER = `Your standing rules are in CLAUDE.md in this folder, your owner's instructions (which every thread you start also gets) in CREW.md, the sprint's goal and plan in PLAN.md, your working state in STATE.md, the memory you share with your threads in MEMORY.md, and the other projects the sprint touches in ${SPRINT_PROJECTS_FILE}. Read all six before anything else at the start of every session, and again whenever your context was compacted. ${SPRINT_CONTEXT_DIRECTORY}/ is the sprint's library: files your owner added and outputs your threads saved.
`;

const COMPACT_INSTRUCTIONS = `This conversation runs a sprint. Write the summary as history, not as instructions: the sprint's rules live in CLAUDE.md and CREW.md, the other projects it touches in ${SPRINT_PROJECTS_FILE}, its plan in PLAN.md, its working state in STATE.md and its shared memory in MEMORY.md, and after this compaction you are shown them again or told to read them, so do not restate them.

End the summary with a section titled "Handoff" that lists:
- what the owner most recently asked for and whether it is done
- the threads still working and what each is for
- anything the owner said that is not yet written to PLAN.md, STATE.md, CREW.md, MEMORY.md or ${SPRINT_PROJECTS_FILE}, marked "NOT YET SAVED"

Write every finished action as a dated, past-tense fact ("Started the composer thread on 2026-11-27"), never as something still to do.
`;

/** Claude Code swaps hook output past about 10,000 characters for a 2 KB preview, so each hook
    stays under this, printing its sections against one budget and naming what it left out. */
export const SPRINT_HOOK_OUTPUT_LIMIT = 9_500;
const HOOK_BUDGET = 8_500;
/** A file the owner saved in the panel, shown as is. */
export const SPRINT_FILE_PREVIEW_BYTES = 2_500;
/** MEMORY.md's new lines, or the whole file when nothing was shown before. */
export const SPRINT_CHANGE_PREVIEW_BYTES = 4_000;
/** Lines that went away, and library file names. */
const LIST_PREVIEW_BYTES = 1_500;
const LIBRARY_NEWEST_COUNT = 10;

const HOOKS_DIRECTORY = ".claude/hooks";
const HOOK_LIB = `${HOOKS_DIRECTORY}/lib.sh`;
const TURN_HOOK = `${HOOKS_DIRECTORY}/turn.sh`;
const SESSION_START_HOOK = `${HOOKS_DIRECTORY}/session-start.sh`;

const HOOK_LIB_SCRIPT = `# Shared by the sprint's hooks (T3 Code writes this file).
D="$CLAUDE_PROJECT_DIR"
S="$D/.claude"
# A background compaction runs on a copy of the session. The sprint itself has not seen what the
# copy is shown, so the copy keeps its own record. Only session-start.sh runs for one.
if [ -n "$${FORK_COMPACTION_COPY_ENV}" ]; then
  S=$(mktemp -d) || exit 0
  trap 'rm -rf "$S"' EXIT
fi
M="$D/${SPRINT_MEMORY_FILE}"
C="$D/${SPRINT_CONTEXT_DIRECTORY}"
# MEMORY.md, CREW.md, PROJECTS.md and the library listing as last shown, so a change shows only what changed.
seen_copy() { echo "$S/$(basename "$1" .md | tr 'A-Z' 'a-z')-seen.md"; }
snapshot() { if [ -f "$D/$1" ]; then cp "$D/$1" "$(seen_copy "$1")"; fi; }
MEMORY_SEEN=$(seen_copy ${SPRINT_MEMORY_FILE})
LIBRARY_SEEN="$S/library-seen"
LIBRARY_STAMP="$S/library-stamp"
left=${HOOK_BUDGET}

# clip BYTES WHERE: standard input's first BYTES, then a note when it was longer.
clip() {
  text=$(cat)
  printf '%s' "$text" | head -c "$1"
  echo
  if [ "$(printf '%s' "$text" | wc -c)" -gt "$1" ]; then
    echo "(Cut after $1 bytes: $2 for the rest.)"
  fi
}

# emit SECTION POINTER: the section while it fits the budget, else the one-line pointer.
emit() {
  if [ "\${#1}" -le "$left" ]; then
    printf '%s\\n' "$1"
    left=$((left - \${#1} - 1))
  else
    printf '%s\\n' "$2"
    left=$((left - \${#2} - 1))
  fi
}

# only_in A B: the non-blank lines of text A that text B lacks, in A's order.
only_in() {
  A="$1" B="$2" awk 'BEGIN {
    n = split(ENVIRON["B"], b, "\\n"); for (i = 1; i <= n; i++) seen[b[i]] = 1
    n = split(ENVIRON["A"], a, "\\n"); for (i = 1; i <= n; i++) if (a[i] != "" && !(a[i] in seen)) print a[i]
  }'
}

# Every file in the library, its subfolders too, by its path in it, newest first; hidden files
# (.DS_Store) left out.
library() {
  (cd "$C" 2>/dev/null && find . -type f ! -path '*/.*' -exec ls -1t {} + | sed 's#^\\./##')
}
# Library files rewritten since the saved listing, by their path in it.
library_newer() {
  (cd "$C" 2>/dev/null && find . -type f ! -path '*/.*' -newer "$LIBRARY_SEEN" | sed 's#^\\./##')
}
over_budget() {
  kb=$(( $(wc -c < "$M") / 1024 ))
  if [ "$kb" -ge ${SPRINT_FILE_BUDGET_KB} ]; then
    echo "MEMORY.md is now $kb KB, over its ${SPRINT_FILE_BUDGET_KB} KB budget: move the longest lines' detail into the library and point to it."
  fi
}
# The listing, stamped with the time before it was read, so a file changed meanwhile is newer than
# the saved listing next turn.
list_library() { touch "$LIBRARY_STAMP"; library; }
save_library() {
  if [ -n "$1" ]; then printf '%s\\n' "$1"; fi > "$LIBRARY_SEEN"
  touch -r "$LIBRARY_STAMP" "$LIBRARY_SEEN"
}
# line_changes FILE SEEN: the lines FILE gained and lost against its copy SEEN, each list clipped;
# nothing when no line differs (a reorder, a blank line).
line_changes() {
  gained=$(only_in "$(cat "$1")" "$(cat "$2")")
  lost=$(only_in "$(cat "$2")" "$(cat "$1")")
  name=$(basename "$1")
  if [ -n "$gained" ]; then
    echo "Its new or changed lines:"
    printf '%s\\n' "$gained" | clip ${SPRINT_CHANGE_PREVIEW_BYTES} "read $name"
  fi
  if [ -n "$lost" ]; then
    echo "Lines it no longer has:"
    printf '%s\\n' "$lost" | clip ${LIST_PREVIEW_BYTES} "read $name"
  fi
}
# CLAUDE.md imports these, and an @path in them that names a file here, outside backticks and
# fenced blocks, loads that file as well. Read when the context is new, which is when imports load.
at_paths() {
  found=""
  set -f
  for f in ${SPRINT_PLAN_FILE} STATE.md ${SPRINT_MEMORY_FILE}; do
    [ -f "$D/$f" ] || continue
    for p in $(awk '/^[[:space:]]*(\`\`\`|~~~)/ { fenced = !fenced; next } !fenced' "$D/$f" | sed 's/\`[^\`]*\`//g' | grep -Eo '(^|[[:space:]])@[^[:space:]]+' | sed 's/^[[:space:]]*@//; s/[.,;:)]*$//'); do
      case "$p" in
        /*) t="$p" ;;
        "~"/*) t="$HOME/\${p#??}" ;;
        *) t="$D/$p" ;;
      esac
      if [ -e "$t" ]; then
        found="$found\${found:+, }$f"
        break
      fi
    done
  done
  set +f
  if [ -n "$found" ]; then
    echo "$found: an @path outside backticks loads that file into your context as well. Rewrite it without the @."
  fi
}
`;

const TURN_HOOK_SCRIPT = `# Runs before each of the sprint's turns (T3 Code writes this file).
if [ -n "$${FORK_COMPACTION_COPY_ENV}" ]; then exit 0; fi
. "$CLAUDE_PROJECT_DIR/${HOOK_LIB}"

# A resumed session keeps the date it started with.
date "+Now: %A %Y-%m-%d %H:%M %Z"

name=$(sed -n 's/^# //p' "$D/CLAUDE.md" | head -n 1)
name_seen="$D/${SPRINT_NAME_SEEN_FILE}"
if [ -f "$name_seen" ] && [ "$name" != "$(cat "$name_seen")" ]; then
  emit "This sprint was renamed. It is now called: $name. Go by that name. Its folder, ids and threads stay as they are." \\
    "This sprint was renamed. Its name is the heading of CLAUDE.md."
fi
printf '%s\\n' "$name" > "$name_seen"

# What the owner saved in the panel comes first: one marker per file, shown once.
for m in "$D/${SPRINT_OWNER_EDITS_DIRECTORY}"/*; do
  [ -e "$m" ] || continue
  rm -f "$m"
  f=$(basename "$m" | sed 's#__#/#g')
  [ -f "$D/$f" ] || continue
  changes=""
  case "$f" in
    ${FORK_BOT_CREW_FILE}|${SPRINT_PROJECTS_FILE}) before=$(seen_copy "$f") ;;
    *) before="" ;;
  esac
  if [ -n "$before" ] && [ -f "$before" ]; then
    changes=$(line_changes "$D/$f" "$before")
  fi
  if [ -n "$changes" ]; then
    emit "$(echo "Your owner changed $f."; printf '%s\\n' "$changes")" \\
      "Your owner changed $f. Read it before you act."
  else
    emit "$(echo "Your owner changed $f. It now reads:"; clip ${SPRINT_FILE_PREVIEW_BYTES} "read $f" < "$D/$f")" \\
      "Your owner changed $f. Read it before you act."
  fi
done

if [ -f "$M" ] && ! cmp -s "$M" "$MEMORY_SEEN"; then
  if [ -f "$MEMORY_SEEN" ]; then
    changes=$(line_changes "$M" "$MEMORY_SEEN")
    # A reorder or a blank line changes the file but no line of it.
    if [ -n "$changes" ]; then
      emit "$(echo "MEMORY.md changed."; printf '%s\\n' "$changes"; over_budget)" \\
        "MEMORY.md changed. Read it before you act."
    fi
  else
    emit "$(echo "MEMORY.md changed. It now reads:"; clip ${SPRINT_CHANGE_PREVIEW_BYTES} "read MEMORY.md" < "$M"; over_budget)" \\
      "MEMORY.md changed. Read it before you act."
  fi
  snapshot ${SPRINT_MEMORY_FILE}
fi

now=$(list_library)
seen=$(cat "$LIBRARY_SEEN" 2>/dev/null)
added=$(only_in "$now" "$seen")
removed=$(only_in "$seen" "$now")
# Rewritten in place since the last listing: newer than it, and not new. find, not test -nt:
# bash 3.2's builtin drops subseconds, missing an edit in the listing's second.
changed=""
if [ -f "$LIBRARY_SEEN" ]; then
  changed=$(only_in "$(library_newer)" "$added")
fi
if [ -n "$added$removed$changed" ]; then
  emit "$(
    if [ -n "$added" ]; then
      echo "Library files added, newest first:"
      printf '%s\\n' "$added" | clip ${LIST_PREVIEW_BYTES} "list the folder"
    fi
    if [ -n "$changed" ]; then
      echo "Library files changed (read one when the work touches it):"
      printf '%s\\n' "$changed" | clip ${LIST_PREVIEW_BYTES} "list the folder"
    fi
    if [ -n "$removed" ]; then
      echo "Library files removed:"
      printf '%s\\n' "$removed" | clip ${LIST_PREVIEW_BYTES} "list the folder"
    fi
  )" "Library files were added, changed or removed. List the folder."
fi
# Every turn, so the next one compares file times against this one.
save_library "$now"
snapshot ${FORK_BOT_CREW_FILE}
snapshot ${SPRINT_PROJECTS_FILE}
exit 0
`;

const SESSION_START_HOOK_SCRIPT = `# Runs when the sprint's context is new: started, cleared or compacted (T3 Code writes this file).
. "$CLAUDE_PROJECT_DIR/${HOOK_LIB}"

# CLAUDE.md imports PLAN.md, STATE.md and MEMORY.md in full, read from disk alongside this hook, so
# the turn hook compares against the memory as it stands now.
snapshot ${SPRINT_MEMORY_FILE}
# An owner's change not shown yet is shown against the older copy, with the lines it took out.
for f in ${FORK_BOT_CREW_FILE} ${SPRINT_PROJECTS_FILE}; do
  if [ ! -e "$D/${SPRINT_OWNER_EDITS_DIRECTORY}/$f" ]; then snapshot "$f"; fi
done
save_library "$(list_library)"
count=$(wc -l < "$LIBRARY_SEEN" | tr -d ' ')
if [ "$count" -gt 0 ]; then
  emit "$(
    echo "Library files: $count, newest first:"
    head -n ${LIBRARY_NEWEST_COUNT} "$LIBRARY_SEEN"
    if [ "$count" -gt ${LIBRARY_NEWEST_COUNT} ]; then echo "(List the folder for the rest.)"; fi
  )" "Library files: $count. List the folder."
fi
warning=$(at_paths)
if [ -n "$warning" ]; then emit "$warning" "$warning"; fi
exit 0
`;

const runHook = (path: string) => `sh "$CLAUDE_PROJECT_DIR/${path}"`;

/** Claude Code applies these to sessions started in the sprint's folder. */
const CLAUDE_SETTINGS = {
  // The folder is the sprint's only memory; Claude Code's own lives outside it, keyed by path.
  autoMemoryEnabled: false,
  autoCompactWindow: 150_000,
  // Edit rules cover every file-editing tool; Claude Code ignores Write(path) rules.
  permissions: { deny: ["Edit(.claude/**)", "Edit(CLAUDE.md)"] },
  hooks: {
    UserPromptSubmit: [{ hooks: [{ type: "command", command: runHook(TURN_HOOK) }] }],
    PreCompact: [
      {
        hooks: [
          {
            type: "command",
            command: 'cat "$CLAUDE_PROJECT_DIR/.claude/compact-instructions.md"',
          },
        ],
      },
    ],
    SessionStart: [
      {
        matcher: "startup|clear|compact",
        hooks: [
          {
            type: "command",
            command: runHook(SESSION_START_HOOK),
          },
        ],
      },
    ],
  },
};

type SprintFolderInput = SprintIdentity & {
  readonly otherProjects: ReadonlyArray<SprintOtherProject>;
  readonly today: string;
} & (
    | {
        readonly notes: Record<
          typeof SPRINT_PLAN_FILE | typeof SPRINT_MEMORY_FILE | typeof FORK_BOT_CREW_FILE,
          string
        >;
      }
    | { readonly goal: string; readonly threadModel: ModelSelection | null }
  );

/** Every file of a sprint's folder, sorted by who writes it: T3 Code replaces CLAUDE.md (`rules`)
    and `replace`; the owner and the sprint keep `addIfMissing`. */
function sprintFolderFiles(input: SprintFolderInput): SprintRulesRefresh {
  const notes =
    "notes" in input
      ? input.notes
      : {
          [SPRINT_PLAN_FILE]: sprintPlan(input.goal, input.threadModel),
          [FORK_BOT_CREW_FILE]: crew(input.folderPath),
          [SPRINT_MEMORY_FILE]: MEMORY,
        };
  return {
    rules: instructions(input),
    addIfMissing: [
      { relativePath: SPRINT_PLAN_FILE, contents: notes[SPRINT_PLAN_FILE] },
      { relativePath: "STATE.md", contents: state(input.today) },
      { relativePath: FORK_BOT_CREW_FILE, contents: notes[FORK_BOT_CREW_FILE] },
      { relativePath: SPRINT_MEMORY_FILE, contents: notes[SPRINT_MEMORY_FILE] },
      { relativePath: SPRINT_PROJECTS_FILE, contents: sprintProjectsFile(input.otherProjects) },
    ],
    replace: [
      { relativePath: "AGENTS.md", contents: AGENTS_POINTER },
      { relativePath: ".claude/compact-instructions.md", contents: COMPACT_INSTRUCTIONS },
      // Before settings.json, so a refresh never points a hook at a script not yet written.
      { relativePath: HOOK_LIB, contents: HOOK_LIB_SCRIPT },
      { relativePath: TURN_HOOK, contents: TURN_HOOK_SCRIPT },
      { relativePath: SESSION_START_HOOK, contents: SESSION_START_HOOK_SCRIPT },
      {
        relativePath: ".claude/settings.json",
        contents: `${JSON.stringify(CLAUDE_SETTINGS, null, 2)}\n`,
      },
    ],
  };
}

/** `today` is a plain date (YYYY-MM-DD) for the first log line; `threadModel` is the model the
    sprint's threads run on, null when the owner has no default to start from. */
export function sprintSeedFiles(input: SprintFolderInput): ReadonlyArray<RulesSeedFile> {
  const { rules, replace, addIfMissing } = sprintFolderFiles(input);
  return [{ relativePath: "CLAUDE.md", contents: rules }, ...addIfMissing, ...replace];
}

/** What an existing sprint's folder gets when its rules are older than `SPRINT_RULES_VERSION`. A
    missing PLAN.md starts with no goal or thread model, and a missing STATE.md with today's date. */
export function sprintRulesRefresh(
  sprint: SprintIdentity,
  otherProjects: ReadonlyArray<SprintOtherProject>,
): SprintRulesRefresh {
  return sprintFolderFiles({
    ...sprint,
    otherProjects,
    goal: "",
    threadModel: null,
    today: new Date().toISOString().slice(0, 10),
  });
}
