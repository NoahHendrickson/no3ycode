/**
 * A sprint's files — see `.fork/customizations.yaml#fork-sprints`. What a sprint file tab shows
 * while the owner and the sprint both write the file, and how library files are named and encoded.
 * Shared by the Mac (custom/sprints) and iOS.
 */

/** The owner's edit, and the file's text on disk when they began it. */
export interface SprintFileDraft {
  readonly text: string;
  readonly base: string;
}

export interface SprintFileEditorView {
  readonly value: string;
  /** The owner has changes that are not on disk. */
  readonly dirty: boolean;
  /** The file changed on disk since the owner began editing, so a save would overwrite that. */
  readonly stale: boolean;
}

/**
 * `disk` is null until the first read. `saved` is the text just written, shown until the read
 * that follows the save lands, so the editor never flashes back to the old text.
 */
export function sprintFileEditorView(input: {
  readonly disk: string | null;
  readonly draft: SprintFileDraft | null;
  readonly saved: string | null;
  readonly reading: boolean;
}): SprintFileEditorView {
  const { disk, draft, saved } = input;
  if (draft !== null && draft.text !== draft.base) {
    return {
      value: draft.text,
      dirty: draft.text !== disk,
      stale: disk !== null && disk !== draft.base && disk !== draft.text,
    };
  }
  const value = saved !== null && (input.reading || disk === null) ? saved : (disk ?? "");
  return { value, dirty: false, stale: false };
}

/** The draft after a keystroke: its base stays the text the owner began from. */
export function nextSprintFileDraft(
  draft: SprintFileDraft | null,
  shown: string,
  text: string,
): SprintFileDraft {
  return { text, base: draft !== null && draft.text !== draft.base ? draft.base : shown };
}

/** A sprint's library: reference material the owner adds (specs, notes, code, images, PDFs),
    copied into `context/` in the sprint's folder, which keeps its first name so existing sprints'
    hooks and paths still hold. Binary files go as base64. */
export const SPRINT_CONTEXT_DIRECTORY = "context";

/** Text up to 1 MB goes as UTF-8; anything else (images, PDFs) up to 20 MB as base64. */
export const MAX_TEXT_FILE_BYTES = 1_000_000;
export const MAX_BINARY_FILE_BYTES = 20_000_000;

export type ContextFileRead =
  | {
      readonly kind: "file";
      readonly name: string;
      readonly contents: string;
      readonly encoding: "utf8" | "base64";
    }
  | { readonly kind: "skipped"; readonly name: string; readonly reason: "large" | "unreadable" };

/** A file name that stays one entry inside `context/`: no folders, no hidden files. */
export function contextFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .replace(/^\.+/, "");
  return cleaned === "" ? "file" : cleaned;
}

/** The file as text, or null when it holds a NUL byte or is not valid UTF-8. */
export function decodeContextText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Chunked, since spreading megabytes into String.fromCharCode overflows the stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

/** One line for a toast naming the files that were not copied. */
export function skippedContextSummary(read: ReadonlyArray<ContextFileRead>): string | null {
  const skipped = read.flatMap((file) =>
    file.kind === "skipped"
      ? [
          `${file.name} (${file.reason === "large" ? `larger than ${MAX_BINARY_FILE_BYTES / 1_000_000} MB` : "could not be read"})`,
        ]
      : [],
  );
  return skipped.length === 0 ? null : `${skipped.join(", ")}.`;
}
