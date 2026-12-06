/**
 * The "Mark all as read" button among a section header's hover controls — see
 * `.fork/customizations.yaml#sidebar-section-mark-read`. custom/SidebarV2SectionMarkRead decides when it shows.
 */
import { useGT } from "gt-react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { MailOpenIcon } from "./icons/lucide-hugeicons";
import { SidebarChromeButton } from "./SidebarChromeButton";

export function SidebarV2MarkReadButton(props: { readonly onClick: () => void }) {
  const gt = useGT();
  const label = gt({ context: "sidebar section button" })`Mark all as read`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <SidebarChromeButton
            shape="icon"
            type="button"
            aria-label={label}
            data-testid="sidebar-v2-mark-read"
            onClick={(event) => {
              event.stopPropagation();
              // The button unmounts once nothing is unread; the section's toggle keeps the focus.
              event.currentTarget.closest("li")?.querySelector("button")?.focus();
              props.onClick();
            }}
          />
        }
      >
        <MailOpenIcon className="size-4 shrink-0" />
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}
