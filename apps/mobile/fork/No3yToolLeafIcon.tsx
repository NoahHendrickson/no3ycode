/**
 * The no3y tool mark on mobile work rows — see `.fork/customizations.yaml#fork-no3y-tool-leaf`.
 * Same leaf and stroke as the web's `custom/icons/No3yToolLeafIcon.tsx`.
 */
import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function No3yToolLeafIcon(props: {
  readonly size: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  return (
    <Svg accessibilityLabel="no3y" height={props.size} width={props.size} viewBox="0 0 24 24">
      <ThemedPath
        d="M12 3 18 9v7.5L13.5 21h-3L6 16.5V9zM12 6v15M9 11.5l3 3 3-3"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
