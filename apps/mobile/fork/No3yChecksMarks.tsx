/**
 * Pull request checks on no3y iOS: the CI pill inside the status pill's and the row chips' pull
 * request, and the marks on the linked pull request cards and the Pull requests list cards —
 * see `.fork/customizations.yaml#no3y-linked-pr-row`.
 */
import type { PullRequestChecksState } from "@t3tools/contracts/pullRequest";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { AppText as Text } from "../src/components/ui/AppText";
import { NO3Y_FONT, type FlatGlassPalette } from "./flatGlassTheme";

const MARK_SIZE = 16;

/** Figma's checks-running mark: a ring with a three-quarter pie. */
export function ChecksRunningMark(props: { readonly color: string }) {
  return (
    <View
      style={{
        width: MARK_SIZE,
        height: MARK_SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
        <Path
          d="M11 7C11 7.79113 10.7654 8.56448 10.3259 9.22228C9.88635 9.88008 9.26164 10.3928 8.53073 10.6955C7.79983 10.9983 6.99556 11.0775 6.21964 10.9231C5.44371 10.7688 4.73098 10.3878 4.17157 9.82843C3.61216 9.26902 3.2312 8.55629 3.07686 7.78036C2.92252 7.00444 3.00173 6.20017 3.30448 5.46927C3.60723 4.73836 4.11992 4.11365 4.77772 3.67412C5.43552 3.2346 6.20887 3 7 3V7H11Z"
          fill={props.color}
        />
        <Circle cx={7} cy={7} r={6.5} stroke={props.color} />
      </Svg>
    </View>
  );
}

/** The checks-failing mark: a solid dot the size of the running mark's inner pie. */
export function ChecksFailingMark(props: { readonly color: string }) {
  return (
    <View
      style={{
        width: MARK_SIZE,
        height: MARK_SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={14} height={14} viewBox="0 0 14 14">
        <Circle cx={7} cy={7} r={4} fill={props.color} />
      </Svg>
    </View>
  );
}

function checksColor(checks: PullRequestChecksState, palette: FlatGlassPalette): string {
  switch (checks) {
    case "pending":
      return palette.statusAttention;
    case "failing":
      return palette.statusFailed;
    case "passing":
      return palette.statusWorking;
  }
}

/** Inset from its chip's end by the chip's end padding less the negative margin, on every side,
    corners concentric: a 22pt row chip (11pt corners, 8pt padding) or the 32pt status pill (16pt
    corners, 12pt padding). */
const CI_PILL_GEOMETRY = {
  row: { height: 16, borderRadius: 8, paddingHorizontal: 5, marginRight: -5 },
  pill: { height: 24, borderRadius: 12, paddingHorizontal: 8, marginRight: -8 },
} as const;

/** An open pull request's CI as the Mac's PR chip draws it: an inset pill on a dark wash with a
    still dot (amber running, green passing, red failing) and "CI" in the chip's ink, at its
    chip's end. */
export function ChecksCiPill(props: {
  readonly checks: PullRequestChecksState;
  readonly ink: string;
  readonly palette: FlatGlassPalette;
  readonly size: keyof typeof CI_PILL_GEOMETRY;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        backgroundColor: props.palette.checksWash,
        ...CI_PILL_GEOMETRY[props.size],
      }}
    >
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: checksColor(props.checks, props.palette),
        }}
      />
      <Text style={{ ...NO3Y_FONT.regular, fontSize: 11, lineHeight: 16, color: props.ink }}>
        CI
      </Text>
    </View>
  );
}
