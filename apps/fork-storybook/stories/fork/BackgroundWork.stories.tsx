import type { Meta, StoryObj } from "@storybook/react-vite";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";

import {
  ComposerBackgroundWorkChip,
  ComposerBackgroundWorkChips,
  type ComposerBackgroundWorkViewProps,
} from "~/custom/ComposerBackgroundWork";
import { SubagentCellsMark } from "~/custom/SubagentCellsMark";
import type { ForkSubagentTreeRow } from "~/custom/forkSubagentTree";

import { Stack } from "../Specimen.tsx";
import { StoryComposer } from "../StoryComposer.tsx";

const SUBAGENT: ForkSubagentTreeRow = {
  id: "subagent-1",
  title: "Research jellyfish",
  titled: true,
  status: "running",
  mark: "working",
  model: "claude-opus-5-5",
  modelSelection: undefined,
  startedAt: new Date(Date.now() - 150_000).toISOString(),
  completedAt: null,
  childThreadId: ThreadId.make("thread-child-1"),
  remote: undefined,
  driver: ProviderDriverKind.make("claudeAgent"),
  providerInstanceId: ProviderInstanceId.make("claudeAgent"),
  statusLabel: "Running",
};

const TASKS: ComposerBackgroundWorkViewProps["items"] = [
  {
    taskId: "subagent-1",
    kind: "subagent",
    label: "Research jellyfish",
    childThreadId: ThreadId.make("thread-child-1"),
    needsUserAction: false,
    subagent: SUBAGENT,
  },
  {
    taskId: "monitor-1",
    kind: "monitor",
    label: "Watch CI on #377",
    childThreadId: undefined,
    needsUserAction: false,
  },
];

/** The subagents chip takes its provider's colour; several each get a pill. */
const CODEX_TASKS: ComposerBackgroundWorkViewProps["items"] = [
  {
    ...TASKS[0]!,
    taskId: "subagent-2",
    subagent: {
      ...SUBAGENT,
      model: "gpt-5.6-codex",
      driver: ProviderDriverKind.make("codex"),
      providerInstanceId: ProviderInstanceId.make("codex"),
    },
  },
];

const base = {
  stopping: false,
  canStop: true,
  onStop: () => {},
  onOpenThread: () => {},
  environmentId: EnvironmentId.make("story"),
} as const;

const MONITORING: ComposerBackgroundWorkViewProps = {
  ...base,
  kind: "monitoring",
  items: TASKS.slice(1),
};
const WORKING: ComposerBackgroundWorkViewProps = {
  ...base,
  kind: "subagents",
  items: TASKS.slice(0, 1),
};

/** The composer with the work chip above it. */
function Composer(props: ComposerBackgroundWorkViewProps) {
  return (
    <div className="mt-28 w-[736px] max-w-full">
      <StoryComposer statusChips={<ComposerBackgroundWorkChip {...props} />} />
    </div>
  );
}

const meta: Meta<typeof Composer> = {
  title: "Fork/Background work",
  component: Composer,
  tags: ["autodocs"],
  parameters: { surface: "composer" },
  args: WORKING,
};

export default meta;
type Story = StoryObj<typeof Composer>;

/** Subagents and monitoring each ride a chip above the composer; its label lists them, a
    subagent's row opening its thread, and the square stops them. */
export const Playground: Story = {};

/** Both kinds, each alone, stopping, and a client with nothing to stop (no square). */
export const States: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <Stack gap={4}>
      <div className="mt-28 w-[736px] max-w-full">
        <StoryComposer
          statusChips={
            <ComposerBackgroundWorkChips
              {...base}
              items={TASKS}
              threadId={ThreadId.make("story-thread")}
            />
          }
        />
      </div>
      <Composer {...WORKING} />
      <Composer {...WORKING} items={CODEX_TASKS} />
      <Composer {...WORKING} items={[...WORKING.items, ...CODEX_TASKS]} />
      <Composer {...MONITORING} />
      <Composer {...MONITORING} stopping />
      <Composer {...MONITORING} canStop={false} />
    </Stack>
  ),
};

/** The subagents chip's mark: the honeycomb outline with a fill that travels cell to cell.
    Reduced motion keeps the outline alone. */
export const CellsMark: Story = {
  name: "Cells mark",
  parameters: { surface: "stage", controls: { disable: true } },
  render: () => (
    <span data-fork-composer-status-chip="background-work" className="flex text-foreground">
      <span
        data-fork-liveness-mark
        aria-hidden
        className="flex size-3.5 items-center justify-center"
      >
        <SubagentCellsMark />
      </span>
    </span>
  ),
};
