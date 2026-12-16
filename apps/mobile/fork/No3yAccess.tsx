/**
 * Access (runtime mode) on the no3y iPhone composer — see
 * `.fork/customizations.yaml#no3y-mobile-redesign`. The model sheet's Access page shows and sets
 * the mode through the thread settings session.
 */
import PenLineIcon from "@hugeicons/core-free-icons/PenLineIcon";
import ShieldCheckIcon from "@hugeicons/core-free-icons/ShieldCheckIcon";
import ShieldOffIcon from "@hugeicons/core-free-icons/ShieldOffIcon";
import SquareLock02Icon from "@hugeicons/core-free-icons/SquareLock02Icon";
import type { RuntimeMode } from "@t3tools/contracts";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { useMessages } from "gt-react-native";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import type { RuntimeModeChoice } from "../src/features/threads/thread-settings-options";
import { NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";
import { HugeIcon, type HugeIconData } from "./HugeIcon";

/**
 * The Mac's access icons (runtimeModeConfig.ts through lucide-hugeicons.tsx) with its weights:
 * the themed ones fill, Full access's crossed shield has no filled weight and stays a stroke.
 */
const ACCESS_ICONS: Readonly<
  Record<RuntimeMode, { readonly icon: HugeIconData; readonly filled: boolean }>
> = {
  "approval-required": { icon: SquareLock02Icon, filled: true },
  "auto-accept-edits": { icon: PenLineIcon, filled: true },
  auto: { icon: ShieldCheckIcon, filled: true },
  "full-access": { icon: ShieldOffIcon, filled: false },
};

/** A runtime mode's icon at the Mac's weight. */
export function No3yAccessIcon(props: {
  readonly mode: RuntimeMode;
  readonly size: number;
  readonly color: string;
}) {
  const access = ACCESS_ICONS[props.mode] ?? ACCESS_ICONS["approval-required"];
  return (
    <HugeIcon icon={access.icon} size={props.size} color={props.color} filled={access.filled} />
  );
}

export function No3yAccessPage(props: {
  readonly runtimeMode: RuntimeMode;
  readonly choices: ReadonlyArray<RuntimeModeChoice>;
  readonly onSelect: (mode: RuntimeMode) => void;
  readonly palette: FlatGlassPalette;
  readonly bottomInset: number;
}) {
  const m = useMessages();
  const { palette } = props;
  return (
    <ScrollView
      style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.hairline }}
      contentContainerStyle={{ paddingTop: 4, paddingBottom: props.bottomInset + 24 }}
    >
      {props.choices.map((choice) => {
        const selected = choice.mode === props.runtimeMode;
        const disabled = choice.disabledReason !== undefined;
        return (
          <Pressable
            key={choice.mode}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => props.onSelect(choice.mode)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              paddingHorizontal: 20,
              paddingVertical: 12,
              backgroundColor: pressed ? palette.rowPressed : undefined,
            })}
          >
            <No3yAccessIcon
              mode={choice.mode}
              size={19}
              color={disabled ? palette.faintInk : palette.foreground}
            />
            <View style={{ flex: 1, gap: 3 }}>
              <Text
                style={{
                  ...NO3Y_FONT.medium,
                  fontSize: 16,
                  color: disabled ? palette.quietInk : palette.foreground,
                }}
              >
                {m(choice.label)}
              </Text>
              <Text
                style={{
                  ...NO3Y_FONT.regular,
                  fontSize: 14,
                  lineHeight: 18,
                  color: palette.quietInk,
                }}
              >
                {choice.disabledReason ?? m(choice.description)}
              </Text>
            </View>
            <View style={{ width: 20 }}>
              {selected ? (
                <HugeIcon icon={Tick02Icon} size={20} color={palette.foreground} />
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
