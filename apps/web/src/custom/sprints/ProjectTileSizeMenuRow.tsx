import { useGT } from "gt-react";

import { OptionTabsRow } from "../OptionTabsRow";
import { type ProjectTileSize, useProjectTileSize } from "./projectTileSize";

/** A Tile size row for a view menu. */
export function TileSizeMenuRow(props: {
  readonly size: ProjectTileSize;
  readonly onSizeChange: (size: ProjectTileSize) => void;
  readonly testId: string;
}) {
  const gt = useGT();
  return (
    <OptionTabsRow
      label={gt({ context: "sidebar view setting" })`Tile size`}
      value={props.size}
      onValueChange={props.onSizeChange}
      testId={props.testId}
      options={[
        {
          value: "small",
          label: gt({ context: "project tile size" })`Small`,
          short: gt({ context: "one-letter abbreviation of Small, a size" })`S`,
        },
        {
          value: "medium",
          label: gt({ context: "project tile size" })`Medium`,
          short: gt({ context: "one-letter abbreviation of Medium, a size" })`M`,
        },
        {
          value: "large",
          label: gt({ context: "project tile size" })`Large`,
          short: gt({ context: "one-letter abbreviation of Large, a size" })`L`,
        },
      ]}
    />
  );
}

/** The Projects View settings menu's Tile size row, for the list and the grid alike — see
    `.fork/customizations.yaml#fork-project-tile-size`. */
export function ProjectTileSizeMenuRow() {
  const [size, setSize] = useProjectTileSize();
  return (
    <TileSizeMenuRow size={size} onSizeChange={setSize} testId="sidebar-v2-project-tile-size" />
  );
}
