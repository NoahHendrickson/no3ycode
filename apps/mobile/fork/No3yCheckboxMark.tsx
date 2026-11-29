/** A 16pt checkbox mark for a pill switch (iOS kit 33:473): a faint ring off, a filled square with
    a tick on. Drawing only; the pill it sits in is the control. */
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { View } from "react-native";

import type { FlatGlassPalette } from "./flatGlassTheme";
import { HugeIcon } from "./HugeIcon";

export function No3yCheckboxMark(props: {
  readonly checked: boolean;
  readonly palette: FlatGlassPalette;
}) {
  const { checked, palette } = props;
  return (
    <View
      style={{
        width: 16,
        height: 16,
        borderRadius: 4,
        borderWidth: checked ? 0 : 1,
        borderColor: palette.faintInk,
        backgroundColor: checked ? palette.primaryFill : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked ? (
        <HugeIcon icon={Tick02Icon} size={12} color={palette.primaryInk} strokeWidth={3} />
      ) : null}
    </View>
  );
}
