import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { OptionRow } from "./SidebarV2ChromeRows";
import { MenuIconTab, MenuTabs } from "./Tabs";

/** A view menu's setting picked from a few short choices, such as S, M and L; each choice's
    tooltip and accessible name is its `label`. */
export function OptionTabsRow<T extends string>(props: {
  readonly label: string;
  readonly value: T;
  readonly onValueChange: (value: T) => void;
  readonly options: ReadonlyArray<{
    readonly value: T;
    readonly label: string;
    readonly short: string;
  }>;
  /** Each choice's test id is this, a dash and its value. */
  readonly testId: string;
}) {
  return (
    <OptionRow label={props.label}>
      <MenuTabs aria-label={props.label} value={props.value} onValueChange={props.onValueChange}>
        {props.options.map((option) => (
          <Tooltip key={option.value}>
            <TooltipTrigger
              delay={150}
              closeDelay={0}
              render={
                <MenuIconTab
                  value={option.value}
                  aria-label={option.label}
                  data-testid={`${props.testId}-${option.value}`}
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
