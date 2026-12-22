// oxlint-disable effecttsgo/node-builtin-import -- the guard reads the checkout with Node filesystem APIs
/** Fork guard — see `.fork/customizations.yaml#fork-coordinator-threads`. */

import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { coordinatorTilePath } from "@t3tools/client-runtime/fork-sprint-tile";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  FORK_BOT_THREAD_TAG,
  FORK_COORDINATOR_TAG,
  FORK_SPRINT_TAG,
  coordinatorMemoryPath,
  isForkCoordinatorThread,
} from "@t3tools/shared/forkBotTags";
import { FORK_COORDINATOR_GLYPH } from "@t3tools/shared/forkCoordinatorGlyph";
import { describe, expect, it } from "vite-plus/test";

import { filterSidebarV2VisibleThreads } from "../custom/forkSidebarVisibleThreads";
import {
  canStartCoordinating,
  COORDINATOR_MENU_ID,
  COORDINATOR_START_MESSAGE,
  coordinatorChildInputs,
  coordinatorMenuItems,
  listSidebarCoordinators,
} from "@t3tools/client-runtime/fork-coordinator-threads";
import { makeThreadFixture } from "../test-fixtures";
import type { Thread } from "../types";

const read = (path: string) =>
  NodeFS.readFileSync(NodeURL.fileURLToPath(new URL(path, import.meta.url)), "utf8");

const root = { rootThreadId: ThreadId.make("t"), parentThreadId: null, relationshipToParent: null };

describe("fork guard: fork-coordinator-threads", () => {
  it("opens member settings from the row and both chats, and creates from the Threads tab", () => {
    expect(read("../components/chat/ChatHeader.tsx")).toMatch(
      /fork:begin fork-project-thread-settings[^\n]*\n\s*\{isServerThread \? <ProjectThreadHeaderSettings threadRef=\{activeThreadRef\} \/>/u,
    );
    expect(read("../custom/bots/BotThreadRowActions.tsx")).toContain(
      "<ProjectThreadSettings thread={thread} row />",
    );
    expect(read("../custom/bots/BotThreadsChild.tsx")).toContain(
      "<ProjectThreadSettings thread={child} />",
    );
    const settings = read("../custom/sprints/ProjectThreadSettings.tsx");
    expect(settings).toContain("<SlidersHorizontalIcon");
    expect(settings).toContain("<ProjectThreadSettings thread={thread} inChat />");
    expect(read("../custom/sprints/SprintPanel.tsx")).toContain("controls={<SprintThreadModel");
    const actions = read("../custom/sprints/SprintThreadModel.tsx");
    expect(actions).toContain("<NewProjectThread");
    expect(actions).toContain("<PlusIcon");
    expect(actions).toContain("threadEnvironment.setProjectMembership");
  });

  it("switches a listed thread on and off, and never a bot or a subagent", () => {
    // One item; picking it flips the thread (useCoordinatorMenuPick), so only the label differs.
    const [on] = coordinatorMenuItems({ tags: [], lineage: root }, true);
    expect(on?.id).toBe(COORDINATOR_MENU_ID);
    expect(on?.label).toBe("Make coordinator");
    const [off] = coordinatorMenuItems({ tags: [FORK_COORDINATOR_TAG], lineage: root }, true);
    expect(off?.id).toBe(COORDINATOR_MENU_ID);
    expect(off?.label).toBe("Stop coordinating");
    expect(coordinatorMenuItems({ tags: [FORK_BOT_THREAD_TAG], lineage: root }, true)).toEqual([]);
    const subagent = {
      ...root,
      parentThreadId: ThreadId.make("p"),
      relationshipToParent: "subagent" as const,
    };
    expect(coordinatorMenuItems({ tags: [], lineage: subagent }, true)).toEqual([]);
    // An older delegated child carries the tag; it is no coordinator, nor is a tagged side chat.
    const tags = [FORK_COORDINATOR_TAG];
    expect(isForkCoordinatorThread({ tags, lineage: root })).toBe(true);
    expect(isForkCoordinatorThread({ tags, lineage: subagent })).toBe(false);
    expect(isForkCoordinatorThread({ tags, lineage: { ...root, sideChat: true } })).toBe(false);
    expect(isForkCoordinatorThread({ tags: [...tags, FORK_BOT_THREAD_TAG], lineage: root })).toBe(
      false,
    );
    // `/coordinate` applies exactly where the menu offers "Make coordinator".
    expect(canStartCoordinating({ tags: [], lineage: root })).toBe(true);
    expect(canStartCoordinating({ tags: [FORK_COORDINATOR_TAG], lineage: root })).toBe(false);
    expect(canStartCoordinating({ tags: [FORK_BOT_THREAD_TAG], lineage: root })).toBe(false);
    expect(canStartCoordinating({ tags: [], lineage: subagent })).toBe(false);
    expect(canStartCoordinating({ tags: [], lineage: { ...root, sideChat: true } })).toBe(false);
  });

  it("keeps a coordinating member in its project, with both forms of ownership", () => {
    const split = read("../custom/sprints/useSprintThreadSplit.tsx");
    expect(split).toContain("threadParentOf(thread)");
    const chat = read("../components/ChatView.tsx");
    expect(chat).toContain(
      "const hideSprintPanel = sprintSplit !== null && forkBotThreadsIsSprint;",
    );
    expect(chat).toContain("botThreadsThreadRef: hideSprintPanel ? null : activeThreadRef");
    expect(chat).toContain("!hideSprintPanel && forkBotThreadsBot !== null");
    const owner = {
      environmentId: EnvironmentId.make("remote"),
      threadId: ThreadId.make("lead"),
      joinedAtMs: 1,
    };
    for (const membership of [{ tags: ["bot-work:lead"] }, { tags: [], forkWorkOwner: owner }]) {
      const member = { ...membership, lineage: root };
      expect(canStartCoordinating(member)).toBe(true);
      const source = { ...member, tags: [...member.tags, FORK_COORDINATOR_TAG] };
      expect(isForkCoordinatorThread(source)).toBe(true);
      expect(coordinatorMenuItems(source, true)[0]?.label).toBe("Stop coordinating");
      expect(
        listSidebarCoordinators([{ source, lineage: root, archivedAt: null, createdAt: "" }]),
      ).toEqual([]);
      expect(
        coordinatorMenuItems(
          { ...source, delegatedFrom: { ...owner, title: owner.threadId } },
          true,
        ),
      ).toEqual([]);
    }
  });

  it("moves coordinators between their own section and the settled shelf", () => {
    const thread = (id: string, tags: ReadonlyArray<string>, archivedAt: string | null = null) => {
      const base = makeThreadFixture({ id: id as Thread["id"] });
      return { ...base, archivedAt, source: { ...base.source, tags } };
    };
    const plain = thread("plain", []);
    const coordinator = thread("coordinator", [FORK_COORDINATOR_TAG]);
    const archived = thread("archived", [FORK_COORDINATOR_TAG], "2026-11-27T00:00:00.000Z");
    const bot = thread("bot", [FORK_BOT_THREAD_TAG, FORK_SPRINT_TAG, FORK_COORDINATOR_TAG]);
    const threads = [plain, coordinator, archived, bot];
    expect(listSidebarCoordinators(threads).map((row) => row.id)).toEqual(["coordinator"]);
    expect(filterSidebarV2VisibleThreads(threads, null, new Set()).map((row) => row.id)).toEqual([
      "plain",
    ]);
    const settled = { ...coordinator, settledOverride: "settled" as const };
    const restored = {
      ...thread("restored", [FORK_COORDINATOR_TAG]),
      settledOverride: "active" as const,
    };
    const isSettled = (row: Thread) => row.settledOverride === "settled";
    const roster = (supported: boolean) => {
      const classify = (row: Thread) => supported && isSettled(row);
      return {
        cards: listSidebarCoordinators([settled, restored], classify),
        rows: filterSidebarV2VisibleThreads(
          [settled, restored],
          null,
          new Set(),
          undefined,
          classify,
        ),
      };
    };
    expect(roster(false)).toEqual({ cards: [settled, restored], rows: [] });
    expect(roster(true)).toEqual({ cards: [restored], rows: [settled] });
    // "Stop coordinating" drops the tag: it leaves the section and is back among the threads.
    const stopped = { ...coordinator, source: { ...coordinator.source, tags: [] } };
    expect(listSidebarCoordinators([plain, stopped])).toEqual([]);
    expect(
      filterSidebarV2VisibleThreads([plain, stopped], null, new Set()).map((row) => row.id),
    ).toEqual(["plain", "coordinator"]);

    const sidebar = read("../components/Sidebar.tsx");
    expect(sidebar).toContain("<SidebarV2CoordinatorsSection");
    expect(sidebar).toContain("coordinatorThreads.length === 0 ? null : (");
    expect(sidebar).toContain('toggleListSectionCollapsed("coordinators")');
    const section = read("../custom/coordinator/SidebarV2CoordinatorsSection.tsx");
    expect(section).toContain('label="Coordinators"');
    // The label leads with the coordinator glyph (kit icon/coordinator), as Sprints leads with its own.
    expect(section).toContain("icon={CoordinatorIcon}");
    // The header and sidebar use the same repository tile for a coordinator.
    const mascot = read("../custom/bots/BotHeaderIcon.tsx");
    expect(mascot).toContain("if (isSprintThread(shell.source)) return <SprintHeaderTile");
    expect(mascot).toContain("<CoordinatorHeaderTile thread={shell} />");
    expect(sidebar).toContain("<CoordinatorTile");
    const tile = read("../custom/coordinator/CoordinatorTile.tsx");
    const repositoryTile = read("../custom/sprints/repositoryTileAtom.ts");
    expect(repositoryTile).toContain(
      "get(environmentSession.preparedConnectionValueAtom(project.environmentId))",
    );
    expect(repositoryTile).toContain("projectFaviconResource(project.cwd, project.faviconPath)");
    expect(repositoryTile).toContain("environmentId: project.environmentId");
    expect(tile).toContain("repositoryTileAtom(");
    expect(tile).toContain("<SprintTilePicker");
    // One glyph for every coordinator surface: the shared literal (kit icon/coordinator), with
    // only its top node filled, drawn by web's CoordinatorIcon and the phone's host-kind map.
    expect(FORK_COORDINATOR_GLYPH.map(([, attrs]) => "fill" in attrs)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(read("../custom/icons/lucide-hugeicons.tsx")).toContain(
      'icon("coordinator", FORK_COORDINATOR_GLYPH, "stroke")',
    );
    expect(read("../../../mobile/fork/no3yHostSheet.ts")).toContain(
      "coordinator: FORK_COORDINATOR_GLYPH",
    );
    expect(read("../../../mobile/fork/No3yHostSections.tsx")).toContain(
      "icon: NO3Y_HOST_ICONS.coordinator",
    );
    expect(read("../../../mobile/fork/No3yScreenHeader.tsx")).toContain(
      "icon={NO3Y_HOST_ICONS[host.kind]}",
    );
    expect(read("../../../mobile/fork/No3yNewAgent.tsx")).toContain(
      "icon={NO3Y_HOST_ICONS.coordinator}",
    );
  });

  it("starts a new thread as a coordinator from the draft's toggle, rules before the task", () => {
    const composer = read("../components/chat/ChatComposer.tsx");
    expect(composer).toContain("const forkCoordinator = useCoordinatorComposer({");
    expect(composer).toContain("<CoordinatorDraftToggle");
    // Only a send in flight disables it: a draft with no project yet has no operate scope.
    expect(composer).toMatch(/<CoordinatorDraftToggle[^>]*disabled=\{isSendBusy\}/u);
    // The generic CheckboxPill, beside attach in the prompt row with no surface of its own.
    expect(composer).toMatch(/\{composerAttachAction\}\s*\{forkCoordinatorToggle\}/u);
    const toggle = read("../custom/coordinator/CoordinatorDraftToggle.tsx");
    expect(toggle).toContain("<CheckboxPill");
    expect(toggle).toContain("data-fork-coordinator-toggle");
    expect(toggle).toContain("icon={CoordinatorIcon}");
    const pill = read("../custom/CheckboxPill.tsx");
    expect(pill).toContain("<label");
    expect(pill).toContain('variant="contrast"');
    expect(read("../custom/CheckboxPill.css")).toMatch(
      /\[data-fork-checkbox-pill\] \{[^}]*color: var\(--basic-text-strong, var\(--foreground\)\);/u,
    );
    expect(read("../custom/ComposerShell.css")).toMatch(
      /\[data-fork-coordinator-toggle\] \{\s*background: transparent;\s*height: var\(--fork-composer-action-slot\);\s*padding-block: 0;/u,
    );
    const send = read("../components/chat/useComposerSend.ts");
    expect(send).toContain("const forkStartOwnerTurn = useCoordinatorDraftStart(");
    expect(send).toContain("const launch = forkStartOwnerTurn({");
    const firstSend = read("../../../../packages/client-runtime/src/forkCoordinatorThreads.ts");
    expect(firstSend).toContain("const rules = await steps.startTurn(turns.rules);");
    // An untagged thread gets no task: the composer keeps it in the draft.
    expect(firstSend).toContain('if (tagged._tag !== "Success") return tagged;');
    expect(firstSend).toContain("const task = await steps.startTurn(turns.task);");
  });

  it("offers /coordinate in the composer where it can apply", () => {
    expect(read("../composer-logic.ts")).toContain('| "coordinate"');
    const items = read("../components/chat/useComposerMenuItems.ts");
    expect(items).toContain("...(coordinateAvailable");
    expect(items).toContain('command: "coordinate"');
    const composer = read("../components/chat/ChatComposer.tsx");
    expect(composer).toContain("coordinateAvailable: forkCoordinator.commandAvailable,");
    expect(composer).toContain('if (item.command === "coordinate") {');
    expect(composer).toContain("forkCoordinator.runCommand();");
  });

  it("offers the switch in the sidebar's thread menu and the chat header's", () => {
    for (const path of ["../components/Sidebar.tsx", "../hooks/useThreadActionMenu.ts"]) {
      const source = read(path);
      expect(source).toContain("...coordinatorMenuItems(");
      expect(source).toContain("pickCoordinatorMenuItem(clicked.value, thread, ");
    }
    expect(read("../custom/coordinator/useSetCoordinator.ts")).toContain(
      "if (canOperate()) void setCoordinator(thread, !isForkCoordinatorThread(thread.source));",
    );
    for (const path of ["../components/Sidebar.tsx", "../hooks/useThreadActionMenu.ts"]) {
      expect(read(path)).toContain("const pickCoordinatorMenuItem = useCoordinatorMenuPick();");
    }
  });

  it("drops a coordinator's child question from the timeline's end, its card being inline", () => {
    const child = (
      id: string,
      pending: { readonly approval?: boolean; readonly question?: boolean },
      lineage: { readonly parentThreadId?: ThreadId; readonly sideChat?: boolean } = {},
    ) => ({
      id,
      hasPendingApprovals: pending.approval === true,
      source: { pendingRuntimeRequest: pending.question ? { kind: "user_input" } : null },
      lineage: {
        ...root,
        parentThreadId: ThreadId.make("coordinator"),
        relationshipToParent: "subagent" as const,
        ...lineage,
      },
    });
    const delegated = "thread:delegated-task:";
    const children = [
      child(`${delegated}question`, { question: true }),
      child(`${delegated}approval`, { approval: true }),
      child(`${delegated}both`, { approval: true, question: true }),
      // No inline card for these: each keeps its line. The first waits on a sign-in link.
      child(`${delegated}link`, {}),
      child(`${delegated}side`, { question: true }, { sideChat: true }),
      child(`${delegated}nested`, { question: true }, { parentThreadId: ThreadId.make("child") }),
      child("thread:provider:claude:native", { question: true }),
    ];
    expect(coordinatorChildInputs("coordinator", children).map((entry) => entry.id)).toEqual([
      `${delegated}approval`,
      `${delegated}both`,
      `${delegated}link`,
      `${delegated}side`,
      `${delegated}nested`,
      "thread:provider:claude:native",
    ]);
    expect(read("../components/chat/useThreadLifecycle.tsx")).toMatch(
      /forkIsCoordinator\s*\?\s*coordinatorChildInputs\(/u,
    );
  });

  it("leaves coordination to the model with one standing preference", () => {
    expect(COORDINATOR_START_MESSAGE.split("\n\n")[0]).toBe(
      "Favor using subagents in parallel. Use your judgment on routine next steps and bring the results back here.",
    );
  });

  it("keeps the owner on the coordinator when opening a helper", () => {
    const chatView = read("../components/ChatView.tsx");
    expect(chatView).toContain("coordinatorThreadHost(forkCoordinatorRef, Boolean(embedded))");
    expect(read("../custom/coordinator/coordinatorThreadHost.tsx")).toContain(
      "openThread(coordinatorRef, ref.threadId)",
    );
  });

  it("isolates coordinator notes and tile choices even for machine-qualified thread ids", () => {
    expect(coordinatorTilePath("mcp:abc/../other")).toBe(
      "coordinators/thread-mcp%3Aabc%2F..%2Fother/icon.json",
    );
    expect(coordinatorMemoryPath("mcp:abc/../other")).toBe(
      "coordinators/thread-mcp%3Aabc%2F..%2Fother/MEMORY.md",
    );
    expect(coordinatorMemoryPath("a/b")).not.toBe(coordinatorMemoryPath("a%2Fb"));
    expect(read("../../../server/src/orchestration-v2/ProviderTurnStartService.ts")).toContain(
      "coordinatorMemoryPath(thread.id)",
    );
  });

  it("answers a delegated child's question on its card where the host answers inline", () => {
    // A settled card keeps the question and its answer, read off the child.
    const host = read("../custom/coordinator/coordinatorThreadHost.tsx");
    expect(host).toContain("useChildAnswers(props.thread, props.requestId, props.kind)");
    expect(host).toContain("<ForkAnsweredRequestCard");
    // The server words a coordinator's wake for the card, not for asking the owner itself, and
    // its quiet reply hides the wake's turn, keeping the card (client-runtime forkQuietTranscript).
    const reactor = read("../../../server/src/orchestration-v2/DelegatedTaskQuestionReactor.ts");
    expect(reactor).toContain("isForkCoordinatorThread(");
    expect(reactor).toContain('otherwise reply exactly "${FORK_BOT_QUIET_REPLY}"');
    const timeline = read("../components/chat/MessagesTimeline.tsx");
    expect(timeline).toMatch(/forkIsCoordinator\s*\?\s*"coordinator"/u);
    expect(read("../../../../packages/client-runtime/src/forkQuietTranscript.ts")).toMatch(
      /coordinator: \{\s*reportedRunsOnly: true,\s*noticeStartsRun: true,\s*keepsDelegatedQuestions: true,/u,
    );
    // A coordinator host only: a sprint's delegated notices stay plain notices.
    expect(read("../custom/forkWorkReports.ts")).toContain(
      "host?.delegatedQuestionOf(item) ?? null",
    );
    expect(host).toContain("delegatedQuestionOf: forkDelegatedQuestionOf,");
    expect(read("../custom/sprints/sprintThreadHost.tsx")).toContain(
      "delegatedQuestionOf: () => null,",
    );
  });

  it("switches coordinating on the phone: the ⋯ menu, and the New agent pill through the outbox", () => {
    const mobile = "../../../mobile/";
    // The ⋯ menu runs web's switch steps (tag, then rules, the tag back if they fail).
    const coordinator = read(`${mobile}fork/no3yCoordinator.ts`);
    expect(coordinator).toContain("await switchCoordinator(on, {");
    expect(coordinator).toContain("coordinatorSwitchOf(shell.source)");
    expect(read(`${mobile}fork/No3yScreenHeader.tsx`)).toContain(
      "...(coordinatorItem === null ? [] : [coordinatorItem]),",
    );
    expect(read(`${mobile}src/features/threads/ThreadRouteScreen.tsx`)).toContain(
      "threadId: selectedThread.id,",
    );
    // The pill marks the queued task; the outbox sends the rules, the tag, then the task.
    expect(read(`${mobile}fork/No3yNewAgent.tsx`)).toContain(
      "leading={<No3yCheckboxMark checked={coordinator} palette={palette} />}",
    );
    expect(read(`${mobile}src/features/threads/NewTaskDraftScreen.tsx`)).toContain(
      "const task = coordinator ? { ...message, coordinator } : message;",
    );
    const delivery = read(`${mobile}src/state/threadOutboxDelivery.ts`);
    expect(delivery).toContain(
      "const { prelude, send } = no3yFirstSend(queuedMessage, launch, resumes);",
    );
    // A coordinator whose thread exists resumes after a restart instead of being handed back,
    // judged again on the thread the sending pass finds.
    expect(delivery).toMatch(
      /const resendsLaunch = [\s\S]{0,400}no3yCoordinatorResumes\(nextQueuedMessage, found, \{/u,
    );
    expect(delivery).toContain(
      "threadExists: liveThread !== undefined && !resendsLaunch(liveThread),",
    );
    expect(delivery).toContain(
      "const deliveryResult = yield* deliveryCommand(threadEnvironment.startTurn, send);",
    );
    // Once the rules made the thread, a rejection hands the task to it, never to a new draft.
    expect(delivery).toContain("return yield* handBack(failure.message);");
    expect(read(`${mobile}src/state/pending-thread-creation.ts`)).toContain(
      "creationMessageId: no3yCreationMessageId(creation.message),",
    );
    expect(read(`${mobile}fork/no3yCoordinatorDelivery.ts`)).toContain(
      "const turns = coordinatorFirstSendTurns(",
    );
    expect(read(`${mobile}src/state/thread-outbox-model.ts`)).toContain(
      "coordinator: Schema.optional(Schema.Boolean),",
    );
  });
});
