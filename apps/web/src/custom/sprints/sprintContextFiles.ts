/**
 * Reading a sprint's library files from the browser — see `.fork/customizations.yaml#fork-sprints`.
 * Naming and encoding are client-runtime forkSprintFiles, shared with iOS.
 */
import {
  bytesToBase64,
  type ContextFileRead,
  contextFileName,
  decodeContextText,
} from "@t3tools/client-runtime/fork-sprint-files";

const MAX_TEXT_FILE_BYTES = 1_000_000;
const MAX_BINARY_FILE_BYTES = 20_000_000;

/** Text up to 1 MB as UTF-8; anything else (images, PDFs) up to 20 MB as base64. */
export async function readContextFile(file: File): Promise<ContextFileRead> {
  const name = contextFileName(file.name);
  if (file.size > MAX_BINARY_FILE_BYTES) return { kind: "skipped", name, reason: "large" };
  // A dropped folder, or a file gone since it was picked, cannot be read.
  const buffer = await file.arrayBuffer().catch(() => null);
  if (buffer === null) return { kind: "skipped", name, reason: "unreadable" };
  const bytes = new Uint8Array(buffer);
  const text = file.size > MAX_TEXT_FILE_BYTES ? null : decodeContextText(bytes);
  return text === null
    ? { kind: "file", name, contents: bytesToBase64(bytes), encoding: "base64" }
    : { kind: "file", name, contents: text, encoding: "utf8" };
}
