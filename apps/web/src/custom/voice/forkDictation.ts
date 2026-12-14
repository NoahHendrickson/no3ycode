import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { useEnvironmentSpeechInput } from "~/speech/useEnvironmentSpeechInput";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { useOwnsGlobalInput } from "../splitThreads/splitPaneContext";

type SpeechInput = ReturnType<typeof useEnvironmentSpeechInput>;

/**
 * The fork's dictation controls (ghost mic, send-slot check and X, notices)
 * drawn over upstream's environment speech input, which owns recording,
 * transcription, setup and Send-while-dictating.
 */
export function forkDictationFromSpeech(speech: SpeechInput) {
  const { state } = speech;
  return {
    isAvailable: speech.available,
    state,
    level: speech.level,
    error: state.phase === "error" ? state.error : null,
    errorAction: state.phase === "error" ? state.errorAction : null,
    blocksSubmission: speech.blocksSubmission,
    freezesEditor: speech.freezesEditor,
    start: () => {
      void speech.start();
    },
    stop: () => {
      void speech.stop();
    },
    cancel: speech.cancel,
    /** For a composer whose controls just left the screen: nothing would be left to end it. */
    settleWithoutControls: () => {
      if (state.phase === "recording") void speech.stop();
      else if (state.phase === "preparing") speech.cancel();
    },
  };
}

export type ForkDictation = ReturnType<typeof forkDictationFromSpeech>;

/** The live words, held through transcript cleanup, where upstream drops them mid-session. */
export function useForkDictationPreview(speech: SpeechInput): SpeechInput["preview"] {
  const [held, setHeld] = useState<SpeechInput["preview"]>(null);
  const preview = speech.blocksSubmission ? (speech.preview ?? held) : null;
  if (preview !== held) setHeld(preview);
  return preview;
}

export type ForkDictationTarget = {
  readonly view: Window;
  readonly dictation: () => ForkDictation;
  readonly canStart: () => boolean;
  readonly contains: (node: Element | null) => boolean;
  readonly ownsInput: () => boolean;
};

const targets = new Set<ForkDictationTarget>();

export function registerForkDictationTarget(target: ForkDictationTarget): () => void {
  targets.add(target);
  return () => {
    targets.delete(target);
  };
}

/** Like upstream's shortcut: the live session, then the composer holding focus, then the pane that owns input. */
function resolveTarget(view: Window): ForkDictationTarget | undefined {
  const all = [...targets].filter((target) => target.view === view);
  return (
    all.find((target) => target.dictation().blocksSubmission) ??
    all.find((target) => target.contains(view.document.activeElement)) ??
    all.find((target) => target.ownsInput())
  );
}

/**
 * Registers a composer for the right Command tap, which it takes while holding focus or owning
 * window input. Reads a layout-phase mirror: ChatComposer is memoized, so an effect event would
 * keep its first render's closure.
 */
export function useForkDictationHotkeyTarget(
  dictation: ForkDictation,
  disabled: boolean,
  containerRef: RefObject<HTMLElement | null>,
): void {
  const view = useOwnerWindow();
  const ownsInput = useOwnsGlobalInput();
  const latest = useRef({ dictation, disabled, ownsInput });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors the live session for the window-level hotkey, which reads it outside render
  useLayoutEffect(() => {
    latest.current = { dictation, disabled, ownsInput };
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this composer with the window-level right Command hotkey
  useEffect(
    () =>
      registerForkDictationTarget({
        view,
        dictation: () => latest.current.dictation,
        canStart: () => !latest.current.disabled,
        contains: (node) => node !== null && containerRef.current?.contains(node) === true,
        ownsInput: () => latest.current.ownsInput,
      }),
    [containerRef, view],
  );
  // Losing input (another pane focused, or Settings or Usage over the thread) leaves no
  // hotkey to end a live recording, so it settles into its own draft.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- settles a live recording when this pane stops owning window input
  useEffect(() => {
    if (!ownsInput) latest.current.dictation.settleWithoutControls();
  }, [ownsInput]);
}

function extraModifiersHeld(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.altKey || event.shiftKey;
}

/** Right Command by itself. Fires on keyup of a tap so ⌘C and friends stay chords. */
function isRightCommandTap(event: KeyboardEvent): boolean {
  return event.code === "MetaRight" && !event.repeat && !extraModifiersHeld(event);
}

/**
 * Window-level: a bare right Command tap starts dictation into the composer
 * on screen and a second tap finishes it. Arming on keydown and disarming on
 * any other key, pointer or wheel keeps ⌘-chords, ⌘-click and ⌘-scroll
 * intact; metaKey still true on keyup means left ⌘ is held too. Escape is
 * upstream's dictation shortcut's.
 */
export function installForkDictationHotkey(view: Window = window): () => void {
  let armed = false;
  const onKeyDown = (event: KeyboardEvent) => {
    armed = isRightCommandTap(event) && !event.defaultPrevented;
  };
  const onKeyUp = (event: KeyboardEvent) => {
    const tapped = armed && isRightCommandTap(event) && !event.metaKey && !event.defaultPrevented;
    armed = false;
    const target = tapped ? resolveTarget(view) : undefined;
    if (!target) return;
    const dictation = target.dictation();
    if (!dictation.isAvailable) return;
    if (dictation.blocksSubmission) {
      if (dictation.state.phase !== "recording") return;
      dictation.stop();
    } else if (target.canStart()) {
      dictation.start();
    } else {
      return;
    }
    event.preventDefault();
  };
  const disarm = () => {
    armed = false;
  };
  view.addEventListener("keydown", onKeyDown, true);
  view.addEventListener("keyup", onKeyUp, true);
  view.addEventListener("pointerdown", disarm, true);
  view.addEventListener("wheel", disarm, { capture: true, passive: true });
  view.addEventListener("blur", disarm);
  return () => {
    view.removeEventListener("keydown", onKeyDown, true);
    view.removeEventListener("keyup", onKeyUp, true);
    view.removeEventListener("pointerdown", disarm, true);
    view.removeEventListener("wheel", disarm, true);
    view.removeEventListener("blur", disarm);
  };
}
