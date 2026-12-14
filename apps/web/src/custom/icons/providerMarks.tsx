import type { CSSProperties } from "react";
import codexMarkUrl from "../assets/codex-mark.png";

const CLAUDE_INK = "#D97757";
const CODEX_INK = "#8680ff";
const MARK_SIZE = "var(--fork-mark-size, 1rem)";

const CLAUDE_MARK_STYLE: CSSProperties = {
  width: MARK_SIZE,
};
const CODEX_MARK_SIZE = `var(--fork-codex-mark-size, ${MARK_SIZE})`;
const CODEX_MARK_STYLE: CSSProperties = { width: CODEX_MARK_SIZE, height: CODEX_MARK_SIZE };
const CODEX_PATCH_STYLE: CSSProperties = { backgroundColor: "#fff" };
const CODEX_CLOUD_STYLE: CSSProperties = {
  inset: 0.5,
  maskImage: `url(${codexMarkUrl})`,
  maskSize: "contain",
  maskRepeat: "no-repeat",
  maskPosition: "center",
  backgroundColor: CODEX_INK,
};

function ClaudeCodeMark({ className }: { readonly className?: string }) {
  return (
    <svg
      viewBox="0 0 256 161"
      className={className ?? "shrink-0"}
      fill={CLAUDE_INK}
      style={className ? undefined : CLAUDE_MARK_STYLE}
      aria-hidden
    >
      <path d="M223.979 63.79H256v33.087h-32v32.299h-15.861v31.157H192v-31.157h-15.861v31.157H160v-31.157H96v31.157H79.872v-31.157H64v31.157H47.861v-31.157H32v-32.31H0V63.8h32V.333h191.979zM64 63.79h15.872V33.42H64zm112.107 0H192V33.42h-15.893z" />
    </svg>
  );
}

function CodexMark({ className }: { readonly className?: string }) {
  return (
    <span
      className={className ? `relative ${className}` : "relative shrink-0"}
      style={className ? undefined : CODEX_MARK_STYLE}
      aria-hidden
    >
      {/* Inset a quarter, so it stays inside the cloud and shows only through the prompt. */}
      <span className="absolute inset-1/4" style={CODEX_PATCH_STYLE} />
      <span className="absolute" style={CODEX_CLOUD_STYLE} />
    </span>
  );
}

export const PROVIDER_MARKS = { mascot: ClaudeCodeMark, cloud: CodexMark };
