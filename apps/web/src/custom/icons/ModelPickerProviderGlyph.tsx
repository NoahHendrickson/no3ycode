/* The model picker's provider marks, see `.fork/customizations.yaml#fork-model-picker`.
   Codex's cloud masks a solid purple over a white patch that fills the prompt cutout; other
   providers keep their instance icon. Hosts size the marks through
   --fork-mark-size (Codex's alone through --fork-codex-mark-size). */
import type { ProviderDriverKind } from "@t3tools/contracts";
import type { CSSProperties, ReactNode } from "react";

import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { cn } from "~/lib/utils";
import type { ProviderInstanceEntry } from "~/providerInstances";
import { forkProviderMark } from "@t3tools/client-runtime/state/provider-instance-display";
import { PROVIDER_MARKS } from "./providerMarks";

/** True when the fork draws its own mark for a driver (Codex's cloud, Claude's mark). */
export function hasForkProviderMark(driver: ProviderDriverKind): boolean {
  return forkProviderMark(driver) !== null;
}

/** The fork's own mark for a driver, sized by --fork-mark-size; nothing for other providers. */
export function ForkProviderMark(props: { readonly driver: ProviderDriverKind }) {
  const mark = forkProviderMark(props.driver);
  if (!mark) return null;
  const Mark = PROVIDER_MARKS[mark];
  return <Mark />;
}

/** The fork's mark for `driver` at `size`, or `fallback` for a provider it draws none for. A null
    driver (a linked environment's task names its driver only as a label) always takes the fallback. */
export function ForkProviderMarkOr(props: {
  readonly driver: ProviderDriverKind | null;
  readonly size: string;
  readonly fallback: ReactNode;
  readonly className?: string | undefined;
}) {
  const mark = forkProviderMark(props.driver);
  if (!mark) return props.fallback;
  const Mark = PROVIDER_MARKS[mark];
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center", props.className)}
      style={{ "--fork-mark-size": props.size } as CSSProperties}
    >
      <Mark />
    </span>
  );
}

export function ModelPickerProviderGlyph(props: {
  readonly entry: ProviderInstanceEntry;
  /** Set when several instances share a driver, so the initials tell them apart. */
  readonly showBadge: boolean;
  readonly className?: string | undefined;
  readonly iconClassName?: string | undefined;
  readonly indicatorBackground?: string | undefined;
  readonly badgeClassName?: string | undefined;
}) {
  const { entry } = props;
  const mark = forkProviderMark(entry.driverKind);
  const icon = (className: string, iconClassName: string) => (
    <ProviderInstanceIcon
      driverKind={entry.driverKind}
      displayName={entry.displayName}
      accentColor={entry.accentColor}
      acpRegistryAgentId={entry.acpRegistryAgentId}
      acpRegistryIconUrl={entry.acpRegistryIconUrl}
      showBadge={props.showBadge}
      className={className}
      iconClassName={iconClassName}
      indicatorBackground={props.indicatorBackground ?? "var(--popover)"}
      badgeClassName={props.badgeClassName ?? "-right-1 -bottom-1 h-3 min-w-3 px-0.5 text-5xs"}
    />
  );
  if (!mark) return icon(cn("size-4", props.className), cn("size-4", props.iconClassName));
  const Mark = PROVIDER_MARKS[mark];
  // Upstream's icon with its glyph hidden, laid over the mark, draws the badge.
  return (
    <span
      className={cn(
        "relative inline-flex size-4 shrink-0 items-center justify-center",
        props.className,
      )}
    >
      <span className={cn("inline-flex items-center justify-center", props.iconClassName)}>
        <Mark />
      </span>
      {props.showBadge ? icon("absolute inset-0", "hidden") : null}
    </span>
  );
}
