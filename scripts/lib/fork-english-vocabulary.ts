/**
 * Fork vocabulary rewrite — see `.fork/customizations.yaml#fork-english-vocabulary`.
 * Renames upstream's T3 "project" to "folder" in GT message text only, never in code.
 * Import-free with the parser passed in: the Vite plugin and the Metro transformer both load it.
 */

/** Messages whose plain rename would read wrong, keyed by their exact text (one text node). */
export const REWORDED: Readonly<Record<string, string>> = {
  // A project's own tracked folders: once the project is a folder, they are its repositories.
  "Repositories inside this folder are part of the project as soon as they are there. Add a folder to bring in one from somewhere else.":
    "Repositories inside this folder are part of it as soon as they are there. Add a repository to bring in one from somewhere else.",
  "Repositories inside this project's folder are part of it as soon as they are there.":
    "Repositories inside this folder are part of it as soon as they are there.",
  "Track a repository or folder anywhere on this project's machine.":
    "Track a repository anywhere on this folder's machine.",
  "Add folder": "Add repository",
  "Failed to add folder": "Failed to add repository",
  "Failed to remove folder": "Failed to remove repository",
  "Rewind chat to before this message. Your prompt and attachments return to the composer. “Revert repositories too” also undoes your own edits in this thread’s repository worktrees. Files in the project folder itself stay as they are.":
    "Rewind chat to before this message. Your prompt and attachments return to the composer. “Revert repositories too” also undoes your own edits in this thread’s repository worktrees. Files in the folder itself stay as they are.",
  "Project folder": "Folder",
  // Settings search keywords.
  "beta folders project tree classic sidebar": "beta folders tree classic sidebar",
  "project folders": "folders",
  "Project folder updated": "Folder updated",
  "Change project folder": "Change folder",
  " under the Add project folder, like ": " under the Add folder base directory, like ",
  "Group sidebar threads into project folders. Pinned threads stay on top, and Snoozed and Settled stay below the folders.":
    "Group sidebar threads into folders. Pinned threads stay on top, and Snoozed and Settled stay below the folders.",
  "Press Enter to create this folder and add it as a project.":
    "Press Enter to create this folder and add it.",
  "Only folders can be added as projects": "Only folders can be added",
  "Drop folders to add projects": "Drop folders to add them",
  "Browsers do not share folder paths. Use Add project to choose a folder.":
    "Browsers do not share folder paths. Use Add folder to choose one.",
  "The folder for threads without a project could not be created.":
    "The workspace for threads without a folder could not be created.",
  "The folder for threads without a project has not reached this device yet. Try again.":
    "The workspace for threads without a folder has not reached this device yet. Try again.",
};

/** Phrases where "project" names something other than a T3 project; kept as written. */
export const KEPT_PHRASES: ReadonlyArray<string> = [
  // The fork action makes a sprint. Upstream’s “Turn into project” still makes a folder.
  "Turn into a project",
  "Sort and filter projects",
  "Expo project",
  "GCP project",
  "Google Cloud project",
  "Jira project",
  "Project Skill",
  "~/projects/",
  "projectId",
  "repository, project, or workspace",
  "before choosing a project",
  // An open-source package's own website, on the licenses screen.
  "the project website",
];

const WORD = /\b([Pp])roject(s?)\b/gu;
const KEPT_MARK = /\u0000(\d+)\u0000/gu;

/** Text with each kept phrase swapped for a mark no word pattern matches, and the way back. */
function maskKeptPhrases(text: string) {
  const kept: string[] = [];
  const masked = KEPT_PHRASES.reduce(
    (current, phrase) => current.replaceAll(phrase, () => `\u0000${kept.push(phrase) - 1}\u0000`),
    text,
  );
  const restore = (edited: string) =>
    edited.replace(KEPT_MARK, (_match, index: string) => kept[Number(index)] ?? "");
  return { masked, restore };
}

/** A message's text in the fork's vocabulary, or null when it has nothing to rename. */
export function renameText(text: string): string | null {
  const reworded = REWORDED[text];
  if (reworded !== undefined) return reworded;
  if (!/project/iu.test(text)) return null;
  const { masked, restore } = maskKeptPhrases(text);
  const renamed = restore(
    masked.replace(WORD, (_match, initial: string, plural: string) =>
      initial === "P" ? `Folder${plural}` : `folder${plural}`,
    ),
  );
  return renamed === text ? null : renamed;
}

/** Whether message text still calls a T3 project a "project", in any case. */
export function saysProject(text: string): boolean {
  return /\bprojects?\b/iu.test(maskKeptPhrases(text).masked);
}

/** The slice of an ESTree node the walk reads; oxc's offsets are UTF-16, as `code` is. */
interface AstNode {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [key: string]: unknown;
}

export type ParseProgram = (
  filename: string,
  code: string,
) => { readonly program: unknown; readonly errors: ReadonlyArray<unknown> };

/** One piece of message text in a source file. */
export interface MessageText {
  readonly start: number;
  readonly end: number;
  /** The message text: string escapes resolved, JSX line breaks collapsed, JSX entities as written. */
  readonly text: string;
  /** Writes replacement text back in this piece's source syntax. */
  readonly encode: (text: string) => string;
}

const GT_TAGS = new Set(["gt", "msg", "part"]);
// <T> children that are values or code, not copy.
const T_SKIPPED = new Set(["Var", "Num", "Currency", "DateTime", "code", "kbd", "pre"]);

const isNode = (value: unknown): value is AstNode =>
  typeof value === "object" && value !== null && typeof (value as AstNode).type === "string";

const nameOf = (node: unknown): string | undefined =>
  isNode(node) && (node.type === "Identifier" || node.type === "JSXIdentifier")
    ? (node.name as string)
    : undefined;

const childNodes = (node: AstNode): AstNode[] =>
  Object.entries(node).flatMap(([key, value]) =>
    key === "parent"
      ? []
      : Array.isArray(value)
        ? value.filter(isNode)
        : isNode(value)
          ? [value]
          : [],
  );

const isGtTag = (tag: unknown): boolean =>
  GT_TAGS.has(nameOf(tag) ?? "") ||
  (isNode(tag) && tag.type === "CallExpression" && GT_TAGS.has(nameOf(tag.callee) ?? ""));

const escapeTemplate = (text: string) => text.replace(/[`\\]|\$\{/gu, (match) => `\\${match}`);

/** Every piece of GT message text in a parsed program. */
export function messageTexts(code: string, program: unknown): MessageText[] {
  const found: MessageText[] = [];

  const stringLiteral = (node: AstNode) => {
    if (node.type !== "Literal" || typeof node.value !== "string") return;
    const singleQuoted = code[node.start] === "'";
    found.push({
      start: node.start + 1,
      end: node.end - 1,
      text: node.value,
      encode: (text) =>
        singleQuoted ? text.replace(/[\\']/gu, "\\$&") : JSON.stringify(text).slice(1, -1),
    });
  };

  const templateQuasis = (template: AstNode) => {
    for (const quasi of template.quasis as AstNode[]) {
      const value = quasi.value as { readonly raw: string; readonly cooked: string | null };
      // oxc spans a quasi with its delimiters (`` ` `` or `}` before, `` ` `` or `${` after).
      const start = quasi.start + 1;
      const end = start + value.raw.length;
      if (value.cooked === null || code.slice(start, end) !== value.raw) continue;
      found.push({ start, end, text: value.cooked, encode: escapeTemplate });
    }
  };

  const jsxMessage = (node: AstNode) => {
    if (node.type === "JSXElement") {
      for (const attribute of (node.openingElement as AstNode).attributes as AstNode[]) {
        // <Plural one={<>…</>}> and <Branch a={…}> hold message branches.
        if (isNode(attribute.value)) walk(attribute.value, true);
      }
      if (T_SKIPPED.has(nameOf((node.openingElement as AstNode).name) ?? "")) return;
    }
    for (const child of (node.children as AstNode[] | undefined) ?? []) {
      if (child.type !== "JSXText") {
        walk(child, true);
        continue;
      }
      const raw = code.slice(child.start, child.end);
      const lead = /^\s*/u.exec(raw)?.[0].length ?? 0;
      const trail = /\s*$/u.exec(raw)?.[0].length ?? 0;
      if (lead === raw.length) continue;
      const body = raw.slice(lead, raw.length - trail);
      const lineBreaks = body.split("\n").length - 1;
      found.push({
        start: child.start + lead,
        end: child.end - trail,
        text: body.replace(/\s*\n\s*/gu, " "),
        // JSX joins lines with one space, so turning spaces back into the original number of line
        // breaks reads the same and keeps source maps line-accurate.
        encode: (text) => {
          let left = lineBreaks;
          return text.replace(/ /gu, (space) => (left-- > 0 ? "\n" : space));
        },
      });
    }
  };

  const walk = (node: AstNode, inMessage: boolean): void => {
    if (node.type === "TaggedTemplateExpression" && isGtTag(node.tag)) {
      templateQuasis(node.quasi as AstNode);
      walk(node.quasi as AstNode, true);
      return;
    }
    if (node.type === "CallExpression") {
      const callee = nameOf(node.callee);
      const args = node.arguments as AstNode[];
      if (callee === "msg" && args[0]) stringLiteral(args[0]);
      if (inMessage && (callee === "plural" || callee === "select")) {
        const branches = args[1];
        if (branches?.type === "ObjectExpression") {
          for (const property of branches.properties as AstNode[]) {
            if (isNode(property.value)) stringLiteral(property.value);
          }
        }
      }
    }
    if (
      (node.type === "JSXElement" || node.type === "JSXFragment") &&
      (inMessage ||
        (node.type === "JSXElement" && nameOf((node.openingElement as AstNode).name) === "T"))
    ) {
      jsxMessage(node);
      return;
    }
    for (const child of childNodes(node)) walk(child, inMessage);
  };

  if (isNode(program)) walk(program, false);
  return found;
}

/** A source file with its GT message text in the fork's vocabulary, or null when unchanged. */
export function rewriteForkVocabulary(
  code: string,
  filename: string,
  parse: ParseProgram,
): string | null {
  if (!/project/iu.test(code)) return null;
  const { program, errors } = parse(filename, code);
  if (errors.length > 0) return null;
  const edits = messageTexts(code, program).flatMap((piece) => {
    const renamed = renameText(piece.text);
    return renamed === null ? [] : [{ ...piece, replacement: piece.encode(renamed) }];
  });
  if (edits.length === 0) return null;
  let rewritten = code;
  for (const edit of edits.toSorted((a, b) => b.start - a.start)) {
    rewritten = rewritten.slice(0, edit.start) + edit.replacement + rewritten.slice(edit.end);
  }
  return rewritten;
}
