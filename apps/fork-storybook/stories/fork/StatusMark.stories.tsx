import type { Meta, StoryObj } from "@storybook/react-vite";
import { ProviderDriverKind } from "@t3tools/contracts/providerInstance";

import { ForkProviderMarkOr } from "~/custom/icons/ModelPickerProviderGlyph";
import { type SidebarV2CardStatusKind, sidebarV2CardTopStatus } from "~/custom/sidebarV2CardStatus";
import {
  PullRequestChecksDot,
  SIDEBAR_V2_WORKING_MARK_FORMS,
  SidebarV2DraftMark,
  SidebarV2IdleMark,
  SidebarV2StatusBadge,
  SidebarV2StatusMark,
  SidebarV2StillMonitoringMark,
  SidebarV2StillWorkingMark,
  SidebarV2WorkingMark,
} from "~/custom/SidebarV2StatusIndicator";
import { FORK_WORKING_MARK_LABELS, FORK_WORKING_MARKS } from "~/custom/forkWorkingMark";

import { Row, Stack } from "../Specimen.tsx";

// Every card status kind, so a new kind fails typecheck until the gallery shows it.
const KINDS: Record<SidebarV2CardStatusKind, true> = {
  working: true,
  waiting: true,
  review: true,
  approval: true,
  action: true,
  input: true,
  request: true,
  limited: true,
  failed: true,
  woke: true,
  done: true,
  monitoring: true,
  connection: true,
};

const meta = {
  title: "Fork/Status mark",
  component: SidebarV2StatusMark,
  tags: ["autodocs"],
  parameters: { surface: "sidebar" },
  args: {
    status: sidebarV2CardTopStatus("done", { goalActive: false }),
    seed: "story",
    idle: "dot",
  },
} satisfies Meta<typeof SidebarV2StatusMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Playground: Story = {};

/** Every mark a thread card, tab or subagent card can show, labelled as the app labels it. */
export const Statuses: Story = {
  render: () => (
    <Stack gap={3}>
      {(Object.keys(KINDS) as SidebarV2CardStatusKind[]).map((kind) => {
        const status = sidebarV2CardTopStatus(kind, { goalActive: false, reviewDriver: null });
        return (
          <Row key={kind} label={status?.label ?? kind}>
            <SidebarV2StatusMark status={status} seed={kind} idle="dot" />
          </Row>
        );
      })}
      {["codex", "antigravity", "claudeAgent"].map((reviewDriver) => (
        <Row key={reviewDriver} label={`Reviewing · ${reviewDriver}`}>
          <SidebarV2StatusMark
            status={sidebarV2CardTopStatus("review", { goalActive: false, reviewDriver })}
            seed={reviewDriver}
            idle="dot"
          />
        </Row>
      ))}
      <Row label="Goal">
        <SidebarV2StatusMark
          status={sidebarV2CardTopStatus("working", { goalActive: true })}
          seed="goal"
          idle="dot"
        />
      </Row>
      <Row label="Idle">
        <SidebarV2StatusMark status={null} seed="idle" idle="dot" />
      </Row>
      <Row label="Draft">
        <SidebarV2StatusMark status={null} seed="draft" idle="draft" />
      </Row>
    </Stack>
  ),
};

/** The working forms Settings › Appearance offers; the palette picks the default. */
export const WorkingForms: Story = {
  name: "Working forms",
  render: () => (
    <Stack gap={3}>
      {FORK_WORKING_MARKS.map((mark) => {
        const Form = SIDEBAR_V2_WORKING_MARK_FORMS[mark];
        return (
          <Row key={mark} label={FORK_WORKING_MARK_LABELS[mark]}>
            <Form seed={mark} />
          </Row>
        );
      })}
    </Stack>
  ),
};

/** The marks by name, for call sites that draw one outside a status: the working mark in the
    Appearance setting's form (moving, then still), the idle and draft marks, and the still
    working and waiting marks a status chip in a message draws, and the CI dot the PR chip's
    inner pill draws (running, passing, failing). */
export const Marks: Story = {
  render: () => (
    <Stack gap={3}>
      <Row label="Working">
        <SidebarV2WorkingMark seed="marks" />
        <SidebarV2WorkingMark seed="marks" still />
      </Row>
      <Row label="Idle">
        <SidebarV2IdleMark />
      </Row>
      <Row label="Draft">
        <SidebarV2DraftMark />
      </Row>
      <Row label="Still working">
        <SidebarV2StillWorkingMark />
      </Row>
      <Row label="Still waiting">
        <SidebarV2StillMonitoringMark />
      </Row>
      <Row label="CI checks">
        <PullRequestChecksDot state="pending" />
        <PullRequestChecksDot state="passing" />
        <PullRequestChecksDot state="failing" />
      </Row>
    </Stack>
  ),
};

const BADGED: ReadonlyArray<SidebarV2CardStatusKind | null> = [
  "working",
  "done",
  null,
  "failed",
  "input",
  "approval",
];

/** The status worn in a provider mark's corner, as subagent lines and a conversation's thread
    rows draw it: working, done, idle, failed, a question and an approval. */
export const Badges: Story = {
  render: () => (
    <Stack gap={3}>
      {BADGED.map((kind) => {
        const status = sidebarV2CardTopStatus(kind, { goalActive: false, reviewDriver: null });
        return (
          <Row key={kind ?? "idle"} label={status?.label ?? "Idle"}>
            <SidebarV2StatusBadge status={{ mark: status, seed: kind ?? "idle", celebrate: false }}>
              <ForkProviderMarkOr
                driver={ProviderDriverKind.make("claudeAgent")}
                size="1rem"
                fallback={null}
              />
            </SidebarV2StatusBadge>
            <SidebarV2StatusBadge
              status={{ mark: status, seed: kind ?? "idle", celebrate: false }}
            />
          </Row>
        );
      })}
    </Stack>
  ),
};
