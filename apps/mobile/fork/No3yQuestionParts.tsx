/**
 * What the composer's Questions card and a project chat's question card both draw around the
 * options — see `.fork/customizations.yaml#fork-pending-user-input`.
 */
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { type FlatGlassPalette, NO3Y_FONT } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";
import { No3yPillButton } from "./No3yPillButton";
import { no3yQuestionFooter } from "./no3yQuestionPaging";

export function No3yDismissQuestion(props: {
  readonly palette: FlatGlassPalette;
  readonly responding: boolean;
  readonly hitSlop: number;
  readonly onDismiss: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Dismiss question without answering"
      disabled={props.responding}
      hitSlop={props.hitSlop}
      onPress={props.onDismiss}
      style={{ opacity: props.responding ? 0.4 : 1 }}
    >
      <HugeIcon icon={Cancel01Icon} size={16} color={props.palette.quietInk} />
    </Pressable>
  );
}

/** Stands over a question whose provider is gone, so nobody can answer it. */
export function No3yStaleQuestionNote(props: { readonly palette: FlatGlassPalette }) {
  return (
    <Text style={{ ...NO3Y_FONT.regular, fontSize: 14, color: props.palette.metaInk }}>
      The provider process for this request is no longer available. Interrupt or restart the run to
      continue.
    </Text>
  );
}

/** Previous, then Next or the last question's Submit. */
export function No3yQuestionFooter(props: {
  readonly palette: FlatGlassPalette;
  readonly outline: string;
  readonly index: number;
  readonly count: number;
  readonly compact?: boolean;
  readonly responding: boolean;
  readonly canOperate: boolean;
  readonly canSubmit: boolean;
  readonly onIndex: (index: number) => void;
  readonly onSubmit: () => void;
  /** Another button, before Next or Submit. */
  readonly children?: ReactNode;
}) {
  const { palette, outline, index, compact } = props;
  const footer = no3yQuestionFooter(index, props.count);
  return (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {footer.previous ? (
          <No3yPillButton
            compact={compact}
            palette={palette}
            label="Previous"
            outline={outline}
            onPress={() => props.onIndex(index - 1)}
          />
        ) : null}
        <View style={{ flex: 1 }} />
        {props.children}
        {footer.primary === "next" ? (
          <No3yPillButton
            compact={compact}
            palette={palette}
            label="Next"
            outline={outline}
            onPress={() => props.onIndex(index + 1)}
          />
        ) : (
          <No3yPillButton
            compact={compact}
            palette={palette}
            label={props.responding ? "Submitting…" : "Submit"}
            primary
            outline={outline}
            disabled={!props.canSubmit}
            onPress={props.onSubmit}
          />
        )}
      </View>
      {props.canOperate ? null : (
        <Text style={{ fontSize: 12, color: palette.faintInk }}>
          This connection cannot submit answers.
        </Text>
      )}
    </>
  );
}
