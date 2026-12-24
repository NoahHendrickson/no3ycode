import { isActiveSubagentStatus } from "@t3tools/client-runtime/state/subagentRuntime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2TurnItemStatus } from "@t3tools/contracts/orchestrationV2";
import type { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { useGT, useMessages } from "gt-react";

import { threadRelationshipStatusLabel } from "~/components/chat/ThreadRelationshipIcon";
import { EnvironmentSubagentAvatar } from "~/components/chat/V2LifecycleRow";
import { BotIcon } from "../icons/lucide-hugeicons";
import { ForkProviderMarkOr } from "../icons/ModelPickerProviderGlyph";
import { SidebarV2StatusBadge, type SidebarV2TopStatusMark } from "../SidebarV2StatusIndicator";

type AgentIcon = {
  readonly environmentId: EnvironmentId;
  readonly providerInstanceId: ProviderInstanceId | undefined;
  readonly driver: ProviderDriverKind | undefined;
  readonly seed: string;
  readonly status: OrchestrationV2TurnItemStatus;
  readonly request?: "approval" | "user_input" | null;
};

export function CoordinatorAgentIcon(props: AgentIcon) {
  const gt = useGT();
  const m = useMessages();
  const { environmentId, providerInstanceId, driver, seed, status, request } = props;
  const label =
    request === "approval"
      ? gt`Needs approval`
      : request
        ? gt`Needs input`
        : threadRelationshipStatusLabel(status, m);
  const mark: SidebarV2TopStatusMark | null = request
    ? { mark: "dot", tone: request === "approval" ? "approval" : "input", label }
    : isActiveSubagentStatus(status)
      ? { mark: "working", label }
      : status === "failed" || status === "completed"
        ? { mark: "dot", tone: status === "failed" ? "failed" : "done", label }
        : null;
  return (
    <>
      <SidebarV2StatusBadge cutout status={{ mark, seed, celebrate: false }}>
        <ForkProviderMarkOr
          driver={driver ?? null}
          size="1rem"
          fallback={
            providerInstanceId ? (
              <EnvironmentSubagentAvatar
                plain
                environmentId={environmentId}
                providerInstanceId={providerInstanceId}
                driver={driver}
                className="size-4"
                iconClassName="size-4"
              />
            ) : (
              <BotIcon className="size-4" />
            )
          }
        />
      </SidebarV2StatusBadge>
      <span className="sr-only">{label}</span>
    </>
  );
}

export type CoordinatorAgentDetails = AgentIcon & {
  readonly model: string | null;
  readonly machine: string | null;
};

export function CoordinatorAgent(props: CoordinatorAgentDetails & { readonly title: string }) {
  const details = [props.model, props.machine].filter(Boolean).join(" · ");
  return (
    <>
      <span className="mt-0.5 self-start">
        <CoordinatorAgentIcon {...props} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{props.title}</span>
        {details ? (
          <span className="block truncate text-xs text-muted-foreground">{details}</span>
        ) : null}
      </span>
    </>
  );
}
