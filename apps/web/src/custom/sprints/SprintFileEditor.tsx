/**
 * One of a sprint's files, read and edited in its Threads panel — see
 * `.fork/customizations.yaml#fork-sprints`. The file is read again whenever one of the sprint's
 * runs starts or ends, since the sprint writes these files too. The goal edits one line of
 * PLAN.md through the same hook, with a lens.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import { type ReactNode, useContext, useState } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import { Button } from "~/components/ui/button";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { useFilesystemReadAccess } from "~/state/filesystem";
import { projectEnvironment } from "~/state/projects";
import { revisionedQuery } from "@t3tools/client-runtime/state/revisionedQuery";

import { Tab, Tabs } from "../Tabs";
import {
  readHostFolderFile,
  writeSprintFile,
} from "@t3tools/client-runtime/fork-host-folder-files";
import {
  nextSprintFileDraft,
  type SprintFileDraft,
  type SprintFileEditorView,
  sprintFileEditorView,
  sprintFileSaveStep,
} from "@t3tools/client-runtime/fork-sprint-file-editor";
import { useSprintReadKey } from "./useSprintReadKey";

const NO_FILE = Atom.make(AsyncResult.initial<ProjectReadFileResult, never>(false)).pipe(
  Atom.withLabel("sprint-file:none"),
);

/** The part of a file an editor shows, and how a save puts it back. */
export interface SprintFileLens {
  readonly read: (file: string) => string;
  /** Applied to a fresh read, so the sprint's own changes to the rest of the file stay. */
  readonly write: (file: string, value: string) => string;
}

type SprintFileSave = "saved" | "failed" | "moved";

/** One rewrite of a file at a time, whichever view asks: each starts from a fresh read, and two at
    once would drop one's change. Only settled promises, so a failed one never stops the next. */
const rewriteQueues = new Map<string, Promise<unknown>>();

/** One of the sprint's files as an editor sees it: on disk, the owner's draft, and saving. */
export function useSprintFile(
  sprintRef: ScopedThreadRef,
  folder: string,
  relativePath: string,
  lens?: SprintFileLens,
) {
  const { environmentId } = sprintRef;
  const registry = useContext(RegistryContext);
  const { canReadFiles } = useFilesystemReadAccess(environmentId);
  const readKey = useSprintReadKey(sprintRef);
  // Bumped after a save, so the file is read again past the query's cache.
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<SprintFileDraft | null>(null);
  // The text just saved, for the read under this key only.
  const [saved, setSaved] = useState<{ readonly text: string; readonly key: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const query = canReadFiles
    ? projectEnvironment.readFile({
        environmentId,
        input: { cwd: folder, relativePath, allowMissing: true },
      })
    : NO_FILE;
  const result = useAtomValue(revisionedQuery(query, readKey(revision)));
  const file = AsyncResult.getOrElse(result, () => null);
  const contents = file === null ? null : file.exists === false ? "" : file.contents;
  const disk = contents === null ? null : lens === undefined ? contents : lens.read(contents);
  const view = sprintFileEditorView({
    disk,
    draft,
    saved: saved?.key === readKey(revision) ? saved.text : null,
    reading: result.waiting,
  });
  const target = { environmentId, cwd: folder };
  const access = { registry, projects: projectEnvironment };

  /** The file read past the cache; null when that failed or came back cut off. */
  const readFresh = async (): Promise<string | null> => {
    const fresh = await readHostFolderFile(access, target, relativePath);
    if (fresh._tag !== "Success" || fresh.value.truncated) return null;
    return fresh.value.exists === false ? "" : fresh.value.contents;
  };

  /** Rewrites the file from a fresh read, when that changes it; false when that failed or came back
      cut off. */
  const writeFresh = async (change: (current: string) => string): Promise<boolean> => {
    const current = await readFresh();
    if (current === null) return false;
    const next = change(current);
    if (next === current) return true;
    return writeSprintFile(access, target, relativePath, next, { announce: true });
  };

  /** Writes the owner's draft over the whole file, unless the file moved since they began. */
  const writeWhole = async (value: string, announce: boolean): Promise<SprintFileSave> => {
    const current = await readFresh();
    // A save runs from a dirty editor, so there is a draft.
    if (current === null || draft === null) return "failed";
    const warned = view.stale ? disk : null;
    if (sprintFileSaveStep({ fresh: current, draft, warned }) === "moved") return "moved";
    const written = await writeSprintFile(access, target, relativePath, value, { announce });
    return written ? "saved" : "failed";
  };

  return {
    canReadFiles,
    /** An image or PDF: the server reads text only. */
    unreadable: AsyncResult.isFailure(result),
    /** The whole file, null until it is read. */
    contents,
    /** A cut-off read, which a whole-file save would write over the whole file. */
    truncated: file?.truncated === true,
    disk,
    view,
    saving,
    edit: (text: string) => setDraft(nextSprintFileDraft(draft, view.value, text)),
    discard: () => setDraft(null),
    /** Saves `value` (through the lens, from a fresh read). "moved": a whole-file save found the
        file changed since the owner began and wrote nothing. The file is read again either way,
        so the editor shows what was saved, the change, or a file now too long to edit. `announce`
        tells the sprint on its next message; a lensed save always does. */
    save: async (value: string, announce: boolean): Promise<SprintFileSave> => {
      setSaving(true);
      const outcome: SprintFileSave =
        lens === undefined
          ? await writeWhole(value, announce)
          : (await writeFresh((current) => lens.write(current, value)))
            ? "saved"
            : "failed";
      setSaving(false);
      if (outcome === "saved") {
        setSaved({ text: value, key: readKey(revision + 1) });
        setDraft(null);
      }
      setRevision((current) => current + 1);
      return outcome;
    },
    /** Another change to the file, from a fresh read, outside the editor. It can be called after
        the view closed, as when a clone ends, so the read after it reaches every open view. */
    rewrite: (change: (current: string) => string): Promise<boolean> => {
      const queueKey = JSON.stringify([environmentId, folder, relativePath]);
      const rewrite = (rewriteQueues.get(queueKey) ?? Promise.resolve()).then(async () => {
        const written = await writeFresh(change);
        if (written) await readFresh();
        return written;
      });
      rewriteQueues.set(
        queueKey,
        rewrite.catch(() => {}),
      );
      return rewrite;
    },
  };
}

/** What the editor's draft stands as, and Discard or Reload, and Save. */
export function SprintFileFooter(props: {
  readonly view: SprintFileEditorView;
  readonly saving: boolean;
  readonly readOnly?: boolean;
  /** Said when the sprint rewrote what the owner is editing. */
  readonly staleNote: string;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
  readonly saveTestId: string;
}) {
  const { view } = props;
  const readOnly = props.readOnly === true;
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-border px-3.5 py-2">
      <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        {readOnly
          ? "Too long to edit here."
          : view.stale
            ? props.staleNote
            : view.dirty
              ? "Unsaved changes"
              : ""}
      </p>
      {view.dirty ? (
        <Button type="button" variant="ghost" size="xs" onClick={props.onDiscard}>
          {view.stale ? "Reload" : "Discard"}
        </Button>
      ) : null}
      <Button
        type="button"
        size="xs"
        disabled={!view.dirty || props.saving || readOnly}
        onClick={props.onSave}
        data-testid={props.saveTestId}
      >
        Save
      </Button>
    </div>
  );
}

export function NoSprintFileAccess() {
  return (
    <p className="px-3.5 py-3 text-sm text-muted-foreground">
      This machine does not let you read files.
    </p>
  );
}

/** A markdown file rendered, or a hint while it is empty; nothing until it is read. */
function SprintFilePreview(props: {
  readonly text: string;
  readonly loading: boolean;
  readonly sprintRef: ScopedThreadRef;
  readonly folder: string;
}) {
  if (props.loading) return null;
  if (props.text.trim() === "") {
    return (
      <p className="text-sm text-muted-foreground">
        {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
        Nothing here yet. Switch to Raw to write.
      </p>
    );
  }
  return (
    <ChatMarkdown
      text={props.text}
      cwd={props.folder}
      environmentId={props.sprintRef.environmentId}
      threadRef={props.sprintRef}
    />
  );
}

export function SprintFileEditor(props: {
  readonly sprintRef: ScopedThreadRef;
  readonly folder: string;
  readonly relativePath: string;
  /** Shown above the text: what the file is for. */
  readonly description: ReactNode;
  readonly placeholder?: string | undefined;
  /** Tell the sprint on its next message that the owner changed this file. */
  readonly announceEdits: boolean;
  /** The file is markdown: it opens rendered, with a switch to its raw text. */
  readonly markdown?: boolean;
}) {
  const file = useSprintFile(props.sprintRef, props.folder, props.relativePath);
  const { view, truncated: readOnly } = file;
  const loading = file.disk === null;
  const [mode, setMode] = useState<"preview" | "raw">(props.markdown === true ? "preview" : "raw");

  const save = async () => {
    if (!view.dirty || file.saving || readOnly) return;
    if ((await file.save(view.value, props.announceEdits)) !== "failed") return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: `Could not save ${props.relativePath}`,
        description: "Your changes are still here. Try again.",
      }),
    );
  };

  if (!file.canReadFiles) return <NoSprintFileAccess />;
  if (file.unreadable) {
    return (
      <p className="px-3.5 py-3 text-sm text-muted-foreground" data-fork-sprint-file-unreadable="">
        This file is not text, so it cannot be shown here. The project and its threads read it by
        its path.
      </p>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-fork-sprint-file={props.relativePath}>
      <div className="flex shrink-0 items-start gap-3 px-3.5 pt-2.5">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">{props.description}</p>
        {props.markdown === true ? (
          <Tabs
            aria-label={`${props.relativePath} view`}
            value={[mode]}
            onValueChange={(next) => {
              const picked = next[0];
              if (picked === "preview" || picked === "raw") setMode(picked);
            }}
          >
            <Tab value="preview">
              {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
              Preview
            </Tab>
            <Tab value="raw">
              {/* oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
              Raw
            </Tab>
          </Tabs>
        ) : null}
      </div>
      {mode === "preview" ? (
        <div
          className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5"
          data-testid="sprint-file-preview"
        >
          <SprintFilePreview
            text={view.value}
            loading={loading}
            sprintRef={props.sprintRef}
            folder={props.folder}
          />
        </div>
      ) : null}
      <textarea
        hidden={mode === "preview"}
        aria-label={props.relativePath}
        className="min-h-0 flex-1 resize-none bg-transparent px-3.5 py-2.5 font-mono text-xs/5 text-foreground outline-none placeholder:text-muted-foreground"
        value={view.value}
        placeholder={loading ? "" : props.placeholder}
        readOnly={readOnly || loading}
        spellCheck={false}
        onChange={(event) => file.edit(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "s") {
            event.preventDefault();
            void save();
          }
        }}
        data-testid="sprint-file-editor"
      />
      <SprintFileFooter
        view={view}
        saving={file.saving}
        readOnly={readOnly}
        staleNote="The project or a thread changed this file since you began. Saving replaces that change."
        onSave={() => void save()}
        onDiscard={file.discard}
        saveTestId="sprint-file-save"
      />
    </div>
  );
}
