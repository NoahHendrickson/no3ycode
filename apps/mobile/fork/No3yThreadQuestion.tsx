/**
 * A thread's question answered in its project's chat on the phone — see
 * `.fork/customizations.yaml#no3y-sprint-transcript-rows`.
 */
import { useIsFocused } from "@react-navigation/native";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useEffect, useRef, useState } from "react";
import { Keyboard, type TextInputInstance, View, type ViewInstance } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useProject } from "../src/state/entities";
import { flatGlassPalette, NO3Y_CONTROL_SIZE, NO3Y_FONT } from "./flatGlassTheme";
import type { No3yAnswering } from "./no3yAnsweringHold";
import { type No3yRequestProps, useNo3yChildQuestion } from "./no3yChildRequests";
import { No3yGlassCard } from "./No3yGlassCard";
import { claimNo3yKeyboard } from "./no3yKeyboardOwner";
import { CARD_PADDING } from "./No3yMergeCards";
import { No3yPillButton } from "./No3yPillButton";
import { no3yInk, No3yQuestionOptions } from "./No3yQuestionOptions";
import { no3yQuestionFooter } from "./no3yQuestionPaging";
import {
  No3yDismissQuestion,
  No3yQuestionFooter,
  No3yStaleQuestionNote,
} from "./No3yQuestionParts";
import { useNo3yOpenThread } from "./No3yThreadParts";

/** A thread's question with its options, an answer of the owner's own, and the way to the thread.
    While it loads the thread's row stands alone. */
export function No3yThreadQuestion(props: No3yRequestProps) {
  const { answering, thread, requestId } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const openThread = useNo3yOpenThread();
  const screenFocused = useIsFocused();
  const body = useRef<ViewInstance>(null);
  const project = useProject(scopeProjectRef(thread.environmentId, thread.projectId));
  const controls = useNo3yChildQuestion(props);
  if (controls === null) return null;
  const { question, index, count } = controls;
  const footer = no3yQuestionFooter(index, count);
  const muted = { ...NO3Y_FONT.medium, fontSize: 14, color: palette.metaInk } as const;
  const advance = () => {
    if (footer.primary === "next") controls.setIndex(index + 1);
    else void controls.submit();
  };
  const card = (
    <View ref={body} style={{ padding: CARD_PADDING, gap: 14 }}>
      {count > 1 || controls.dismissible ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ flex: 1, ...muted, fontVariant: ["tabular-nums"] }}>
            {count > 1 ? `Questions ${index + 1}/${count}` : "Question"}
          </Text>
          {controls.dismissible ? (
            <No3yDismissQuestion
              palette={palette}
              responding={controls.responding}
              hitSlop={14}
              onDismiss={() => void controls.dismiss()}
            />
          ) : null}
        </View>
      ) : null}
      {controls.stale ? <No3yStaleQuestionNote palette={palette} /> : null}
      <No3yQuestionOptions
        palette={palette}
        question={question}
        draft={controls.draft}
        disabled={!controls.canAnswer}
        environmentId={thread.environmentId}
        threadId={thread.id}
        workspaceRoot={thread.worktreePath ?? project?.workspaceRoot ?? null}
        onSelect={controls.select}
      />
      {question.allowCustomAnswer === false ? null : (
        <TypedAnswer
          // The thread's own screen edits the same draft, which the native text does not follow.
          key={`${requestId}:${question.id}:${screenFocused}`}
          value={controls.draft?.customAnswer ?? ""}
          disabled={!controls.canAnswer}
          last={footer.primary === "submit"}
          hasOptions={question.options.length > 0}
          answering={answering}
          card={body}
          onChangeText={controls.type}
          onSubmit={advance}
        />
      )}
      <No3yQuestionFooter
        compact
        palette={palette}
        index={index}
        count={count}
        responding={controls.responding}
        canOperate={controls.canOperate}
        canSubmit={controls.canSubmit}
        onIndex={controls.setIndex}
        onSubmit={() => void controls.submit()}
      >
        <No3yPillButton
          compact
          palette={palette}
          label="Open thread"
          accessibilityLabel={`Open thread: ${thread.title}`}
          onPress={() => openThread(scopeThreadRef(thread.environmentId, thread.id))}
        />
      </No3yQuestionFooter>
    </View>
  );
  return props.inStack === true ? card : <No3yGlassCard palette={palette}>{card}</No3yGlassCard>;
}

/** Room between the card's end and the keyboard. */
const KEYBOARD_GAP = 12;

/** The owner's own answer, sent with Submit like the options. */
function TypedAnswer(props: {
  readonly value: string;
  readonly disabled: boolean;
  readonly last: boolean;
  readonly hasOptions: boolean;
  readonly answering: No3yAnswering;
  readonly card: { readonly current: ViewInstance | null };
  readonly onChangeText: (text: string) => void;
  readonly onSubmit: () => void;
}) {
  const { answering, card } = props;
  const { themeAppearance } = useAppearancePreferences();
  const palette = flatGlassPalette(themeAppearance);
  const ink = no3yInk(themeAppearance);
  const input = useRef<TextInputInstance>(null);
  // A controlled value makes Fabric rebuild the native text on every keystroke, which discards
  // iOS's pending autocorrection; the only outside write is a picked option clearing the draft.
  const [initialText] = useState(props.value);
  const nativeText = useRef(props.value);
  useEffect(() => {
    if (props.value !== "" || nativeText.current === "") return;
    nativeText.current = "";
    input.current?.clear();
  }, [props.value]);
  const [focused, setFocused] = useState(false);
  // An unmounted input never blurs, so the cleanup ends its typing.
  useEffect(() => {
    if (!focused) return;
    const clearKeyboard = () => {
      const top = Keyboard.metrics()?.screenY;
      if (top === undefined) return;
      card.current?.measureInWindow((_x, y, _width, height) => {
        const covered = y + height + KEYBOARD_GAP - top;
        if (covered > 0) answering.reveal(covered);
      });
    };
    clearKeyboard();
    const shown = Keyboard.addListener("keyboardDidShow", clearKeyboard);
    return () => {
      shown.remove();
      answering.typing(false);
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the hold is the row's, whichever render made its handle
  }, [focused]);
  return (
    <TextInput
      ref={input}
      accessibilityLabel="Your own answer"
      defaultValue={initialText}
      editable={!props.disabled}
      placeholder={props.hasOptions ? "Or type your own answer" : "Type your answer"}
      returnKeyType={props.last ? "send" : "next"}
      onChangeText={(text) => {
        nativeText.current = text;
        // A tap on another card took the hold. A correction committed on blur must not take it back.
        if (input.current?.isFocused()) answering.typing(true);
        props.onChangeText(text);
      }}
      onSubmitEditing={props.onSubmit}
      onFocus={() => {
        // The composer stays at rest under the keyboard.
        claimNo3yKeyboard("other");
        answering.typing(true);
        setFocused(true);
      }}
      onBlur={() => setFocused(false)}
      style={{
        ...NO3Y_FONT.regular,
        minHeight: NO3Y_CONTROL_SIZE,
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: ink(0.12),
        backgroundColor: ink(0.04),
        fontSize: 15,
        color: palette.foreground,
        opacity: props.disabled ? 0.5 : 1,
      }}
    />
  );
}
