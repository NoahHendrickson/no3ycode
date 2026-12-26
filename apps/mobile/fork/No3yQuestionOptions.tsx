/**
 * One question of an agent's, with its options as radios or checkboxes, as the Mac's Questions
 * card draws it (`.fork/customizations.yaml#fork-pending-user-input`). The composer's Questions card
 * and a project chat's question card share it.
 */
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { useNavigation } from "@react-navigation/native";
import { projectPanelPath } from "@t3tools/client-runtime/project-entry-path";
import {
  isPendingUserInputOptionSelected,
  type PendingUserInputDraftAnswer,
} from "@t3tools/client-runtime/state/pending-user-input";
import type { ThreadUserInputQuestion } from "@t3tools/client-runtime/state/thread-requests";
import { markdownProseDirection } from "@t3tools/shared/textDirection";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { useMarkdownPreviewStyles } from "../src/features/files/FileMarkdownPreview";
import {
  fileRoutePathSegments,
  resolveFileLinkPath,
  resolveWorkspaceRelativeFilePath,
} from "../src/features/files/filePath";
import { resolveMarkdownLinkPresentation } from "../src/lib/markdownLinks";
import { SelectableMarkdownText } from "../src/native/SelectableMarkdownText";
import { useOpenPullRequest } from "../src/native/useOpenPullRequest";
import { appAtomRegistry } from "../src/state/atom-registry";
import { useLiveThreadLinkLabels } from "../src/state/entities";
import { serverEnvironment } from "../src/state/server";
import { type FlatGlassPalette, NO3Y_FONT } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";

/** The Mac's theme-adaptive foreground alphas, never a primary tint. */
export const no3yInk = (appearance: "light" | "dark") => (alpha: number) =>
  appearance === "dark" ? `rgba(255, 255, 255, ${alpha})` : `rgba(20, 22, 24, ${alpha})`;

function QuestionMarkdown(props: {
  readonly markdown: string;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly workspaceRoot: string | null;
}) {
  const styles = useMarkdownPreviewStyles();
  const markdown = useLiveThreadLinkLabels(props.markdown, props.environmentId);
  const navigation = useNavigation();
  const openPullRequest = useOpenPullRequest();
  const openLink = (href: string) => {
    const link = resolveMarkdownLinkPresentation(href);
    if (link.kind !== "file") {
      void openPullRequest(href);
      return;
    }
    const path = resolveFileLinkPath(
      props.workspaceRoot,
      link.path,
      appAtomRegistry.get(serverEnvironment.configValueAtom(props.environmentId))?.homeDirectory,
    );
    if (path === null) return;
    navigation.navigate("ThreadFile", {
      environmentId: String(props.environmentId),
      threadId: String(props.threadId),
      path: fileRoutePathSegments(
        projectPanelPath(resolveWorkspaceRelativeFilePath(props.workspaceRoot, path) ?? path),
      ),
      ...(link.line ? { line: String(link.line) } : {}),
    });
  };
  const direction = markdownProseDirection(markdown);
  return (
    <SelectableMarkdownText
      markdown={markdown}
      textStyle={styles.nativeTextStyle}
      writingDirection={direction}
      textAlign={direction === "rtl" ? "right" : "left"}
      onLinkPress={openLink}
      preserveSoftBreaks
    />
  );
}

function OptionControl(props: {
  readonly palette: FlatGlassPalette;
  readonly multiSelect: boolean;
  readonly selected: boolean;
  readonly ring: string;
}) {
  const { palette } = props;
  return (
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: props.multiSelect ? 4 : 8,
        borderWidth: props.selected ? 0 : 1,
        borderColor: props.ring,
        backgroundColor: props.selected ? palette.primaryFill : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {props.selected ? (
        props.multiSelect ? (
          <HugeIcon icon={Tick02Icon} size={12} color={palette.primaryInk} strokeWidth={3} />
        ) : (
          <View
            style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: palette.primaryInk }}
          />
        )
      ) : null}
    </View>
  );
}

export function No3yQuestionOptions(props: {
  readonly palette: FlatGlassPalette;
  readonly question: ThreadUserInputQuestion;
  readonly draft: PendingUserInputDraftAnswer | undefined;
  readonly disabled: boolean;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly workspaceRoot: string | null;
  readonly onSelect: (optionValue: string) => void;
}) {
  const { palette, question, draft } = props;
  const ink = no3yInk(useAppearancePreferences().themeAppearance);
  const muted = { fontSize: 14, color: palette.metaInk } as const;
  const multiSelect = question.multiSelect === true;
  const customAnswerActive = (draft?.customAnswer ?? "").trim().length > 0;
  return (
    <>
      <View style={{ gap: 2 }}>
        <QuestionMarkdown
          markdown={question.question}
          environmentId={props.environmentId}
          threadId={props.threadId}
          workspaceRoot={props.workspaceRoot}
        />
        <Text style={muted}>{multiSelect ? "Select one or more" : "Select one"}</Text>
      </View>
      <View accessibilityRole={multiSelect ? undefined : "radiogroup"} style={{ gap: 8 }}>
        {question.options.map((option) => {
          const optionValue = option.value ?? option.label.trim();
          const selected =
            !customAnswerActive && isPendingUserInputOptionSelected(question, draft, optionValue);
          const description = option.description !== option.label ? option.description : undefined;
          return (
            <View key={optionValue} style={{ gap: 4 }}>
              <Pressable
                accessibilityRole={multiSelect ? "checkbox" : "radio"}
                accessibilityState={{ checked: selected, disabled: props.disabled }}
                disabled={props.disabled}
                onPress={() => props.onSelect(optionValue)}
                style={({ pressed }) => ({
                  gap: 4,
                  padding: 10,
                  borderRadius: 10,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: selected ? ink(0.24) : "transparent",
                  backgroundColor: selected ? ink(0.08) : pressed ? ink(0.04) : undefined,
                  opacity: props.disabled ? 0.5 : 1,
                })}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <OptionControl
                    palette={palette}
                    multiSelect={multiSelect}
                    selected={selected}
                    ring={ink(0.5)}
                  />
                  <Text
                    style={{
                      flex: 1,
                      ...NO3Y_FONT.medium,
                      fontSize: 15,
                      color: palette.titleInk,
                    }}
                  >
                    {option.label}
                  </Text>
                </View>
                {description ? (
                  <Text
                    style={{
                      paddingLeft: 24,
                      fontSize: 14,
                      color: selected ? ink(0.8) : palette.quietInk,
                    }}
                  >
                    {description}
                  </Text>
                ) : null}
              </Pressable>
              {option.preview ? (
                <View style={{ paddingLeft: 34 }}>
                  <QuestionMarkdown
                    markdown={option.preview}
                    environmentId={props.environmentId}
                    threadId={props.threadId}
                    workspaceRoot={props.workspaceRoot}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </>
  );
}
