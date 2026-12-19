import { useGT } from "gt-react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { OptionRow } from "../SidebarV2ChromeRows";
import { MenuIconTab, MenuTabs } from "../Tabs";
import { useProjectTileSize } from "./projectTileSize";

/** The Projects View settings menu's Tile size row, for the list and the grid alike — see
    `.fork/customizations.yaml#fork-project-tile-size`. */
export function ProjectTileSizeMenuRow() {
  const gt = useGT();
  const [size, setSize] = useProjectTileSize();
  const title = gt({ context: "sidebar view setting" })`Tile size`;
  const options = [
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
  ] as const;
  return (
    <OptionRow label={title}>
      <MenuTabs aria-label={title} value={size} onValueChange={setSize}>
        {options.map((option) => (
          <Tooltip key={option.value}>
            <TooltipTrigger
              delay={150}
              closeDelay={0}
              render={
                <MenuIconTab
                  value={option.value}
                  aria-label={option.label}
                  data-testid={`sidebar-v2-project-tile-size-${option.value}`}
                />
              }
            >
              <span className="text-xs font-medium">{option.short}</span>
            </TooltipTrigger>
            <TooltipPopup side="top">{option.label}</TooltipPopup>
          </Tooltip>
        ))}
      </MenuTabs>
    </OptionRow>
  );
}
