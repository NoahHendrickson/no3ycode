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
  // The no3y mark in place of upstream's "T3" letters, traced as one outline so touching cells
  // leave no seams.
  return (
    <Svg
      accessibilityLabel="no3y"
      height={props.height}
      width={props.height}
      viewBox="-0.5 -0.5 16 16"
    >
      <ThemedPath
        d="M0 0H3V3H0ZM3 3H6V6H9V3H12V9H9V12H12V15H3V12H6V9H3ZM12 0H15V3H12ZM3 9V12H0V9ZM12 9H15V12H12Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
      />
    </Svg>
  );
  /* fork:end fork-brand-name */
}
