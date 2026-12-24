import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { useClosedViewStore } from "../closedViewStore";
import { reopenClosedView } from "../reopenClosedView";
import ChatMarkdown from "../components/ChatMarkdown";
import { RightPanelSurfaceContent } from "../components/chat/RightPanelSurfaceContent";
import {
  fileSurfaceKey,
  hostRightPanel,
  selectActiveRightPanelSurface,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../rightPanelStore";

const host = scopeThreadRef(EnvironmentId.make("mac"), ThreadId.make("sprint"));
const remote = scopeThreadRef(EnvironmentId.make("windows"), ThreadId.make("child"));
const cwd = String.raw`C:\Users\alice\repo`;
const projectId = ProjectId.make("project");
const readFile = vi.hoisted(() => vi.fn());

vi.mock("../state/entities", async (original) => ({
  ...(await original<typeof import("../state/entities")>()),
  useQuietThreadShell: (ref: typeof remote | null) =>
    ref?.threadId === remote.threadId ? { ...remote, projectId, worktreePath: cwd } : null,
  useProject: (ref: ScopedProjectRef | null) =>
    ref?.environmentId === remote.environmentId
      ? { id: projectId, title: "repo", workspaceRoot: "C:/main" }
      : null,
}));
vi.mock("../state/filesystem", async (original) => ({
  ...(await original<typeof import("../state/filesystem")>()),
  useFilesystemReadAccess: () => ({ canReadFiles: true, isPending: false, error: null }),
}));
vi.mock("../state/projects", async (original) => {
  const actual = await original<typeof import("../state/projects")>();
  const { Atom, AsyncResult } = await import("effect/reactivity");
  const result = Atom.make(
    AsyncResult.success({
      relativePath: "look-at-settings.cmd",
      contents: "echo remote",
      byteLength: 11,
      truncated: false,
    }),
  );
  return {
    ...actual,
    projectEnvironment: {
      ...actual.projectEnvironment,
      readFile: (request: unknown) => {
        readFile(request);
        return result;
      },
    },
  };
});

it("reads Windows links from the embedded thread even after it leaves the Mac panel", async () => {
  readFile.mockClear();
  useRightPanelStore.setState({ byThreadKey: {} });
  useRightPanelStore.getState().open(host, "files");
  const unhost = hostRightPanel(remote, host);
  const path = "C:/Users/alice/review/look-at-settings.cmd";
  const other = String.raw`C:\Users\alice\review\other.cmd`;
  const markdown = `[other.cmd](${other}) \`${path}\``;
  const active = () =>
    selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, host);
  try {
    await using chat = await render(<ChatMarkdown threadRef={remote} cwd={cwd} text={markdown} />);
    const chips = chat.container.querySelectorAll(".chat-markdown-file-link");
    expect(chips).toHaveLength(2);
    await userEvent.click(chips[0]!);
    const first = active();
    expect(first).toMatchObject({ kind: "file", sourceThreadRef: remote });
    expect(first?.kind === "file" && first.relativePath.replaceAll("\\", "/")).toBe(
      other.replaceAll("\\", "/"),
    );
    await userEvent.click(chips[1]!);
    expect(active()).toMatchObject({ kind: "file", relativePath: path, sourceThreadRef: remote });
  } finally {
    unhost();
  }
  const store = useRightPanelStore.getState();
  expect(selectThreadRightPanelState(store.byThreadKey, host).surfaces).toContainEqual({
    kind: "files",
    id: "files",
  });
  store.reconcileFileSurfaces(host, false);
  expect(active()).toMatchObject({ relativePath: path, sourceThreadRef: remote });
  store.closeSurface(host, active()!.id);
  await reopenClosedView(useClosedViewStore.getState().entries[0]!, {
    workspaceAvailable: false,
    openPreview: vi.fn(),
  });
  const surface = active();
  expect(surface).toMatchObject({ kind: "file", relativePath: path, sourceThreadRef: remote });
  await import("../components/files/FilePreviewPanel");
  await using _panel = await render(
    <RightPanelSurfaceContent
      surface={surface}
      surfaces={surface ? [surface] : []}
      activeSurfaceId={surface?.id ?? null}
      visible
      threadRef={host}
      serverThreadRef={host}
      environmentId={host.environmentId}
      composerDraftTarget={host}
      keybindings={[]}
      previewScripts={undefined}
      workspaceMutationId={null}
      workspaceRevision={null}
      getShortcutContext={vi.fn()}
      onSendAnnotation={vi.fn()}
      onCloseSurface={vi.fn()}
      terminal={{} as never}
      pullRequest={{} as never}
      issuesSupported={false}
      sideChatParentPanel={{} as never}
      files={{
        projectName: "sprint",
        workspaceRoot: "/Users/me/sprint",
        availableEditors: [],
        pendingSurfaceIds: new Set(),
        onOpenFile: vi.fn(),
        onPendingChange: vi.fn(),
      }}
    />,
  );
  await vi.waitFor(() =>
    expect(readFile).toHaveBeenCalledWith({
      environmentId: remote.environmentId,
      input: { cwd, relativePath: path },
    }),
  );
  expect(
    readFile.mock.calls.every(([request]) => request.environmentId === remote.environmentId),
  ).toBe(true);
});

it("keeps a local preview temporary when the remote thread edits the same relative path", () => {
  useRightPanelStore.setState({ byThreadKey: {} });
  const store = useRightPanelStore.getState();
  const unhost = hostRightPanel(remote, host);
  try {
    store.openFile(remote, "C:/", undefined, "preview");
    store.keepFile(host, fileSurfaceKey("C:/", remote));
    expect(
      selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, host),
    ).not.toHaveProperty("tabMode");
    store.openFile(remote, "README.md");
    store.openFile(host, "README.md", undefined, "preview");
    store.keepFile(remote, "README.md");
    expect(
      selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, host),
    ).toMatchObject({
      id: "file:README.md",
      tabMode: "preview",
    });
  } finally {
    unhost();
  }
});
