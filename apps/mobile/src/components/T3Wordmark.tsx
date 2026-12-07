/* fork:begin fork-brand-name — see .fork/customizations.yaml#fork-brand-name */
import { NO3Y_MARK_PATH } from "@t3tools/shared/forkNo3yMark";
/* fork:end fork-brand-name */
import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function T3Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  /* fork:begin fork-brand-name — see .fork/customizations.yaml#fork-brand-name */
  // The no3y mark in place of upstream's "T3" letters.
  return (
    <Svg
      accessibilityLabel="no3y"
      height={props.height}
      width={props.height}
      viewBox="-0.5 -0.5 16 16"
    >
      <ThemedPath
        d={NO3Y_MARK_PATH}
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
  /* fork:end fork-brand-name */
}
