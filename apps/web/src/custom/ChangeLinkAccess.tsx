import { useAtomValue } from "@effect/atom-react";
import { linkBatchFailureLabel, linkWithMintedCode } from "@t3tools/client-runtime/link-batch";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { AuthAccessWriteScope } from "@t3tools/contracts/auth";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { PeerLinkSummary } from "@t3tools/contracts/peerLink";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import { T, useGT, useMessages, Var } from "gt-react";
import { type ReactNode, useRef, useState } from "react";

import { LinkAccessPicker } from "~/components/settings/LinkAccessPicker";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { useEnvironment } from "~/state/environments";
import { peerLinkEnvironment, useLinkableMachines, useLinkThroughRoutes } from "~/state/peerLinks";
import { mintPairingCodeOn } from "~/state/peerPairingCode";
import { useEnvironmentScope, usePreparedConnection } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { hasRemoteAddress, savedAddressesKnownFor } from "./linkAccess";

interface Target {
  readonly environmentId: EnvironmentId;
  readonly link: PeerLinkSummary;
}

export function ChangeLinkAccess({
  environmentId,
  link,
  disabled,
  onRequest,
}: Target & {
  readonly disabled: boolean;
  readonly onRequest?: () => void;
}) {
  const gt = useGT();
  const canLink = useAtomValue(peerLinkEnvironment.link.permissionAtom(environmentId));
  const [open, setOpen] = useState(false);
  if (!canLink || !hasRemoteAddress(link.urls)) return null;
  const button = (
    <Button
      size="xs"
      variant="outline"
      disabled={disabled}
      onClick={onRequest}
    >{gt`Change access…`}</Button>
  );
  if (onRequest) return button;
  return (
    <ChangeLinkAccessDialog
      environmentId={environmentId}
      link={link}
      open={open}
      onOpenChange={setOpen}
      trigger={<DialogTrigger render={button} />}
    />
  );
}

export function ChangeLinkAccessDialog({
  environmentId,
  link,
  open,
  onOpenChange,
  trigger,
}: Target & {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      {trigger}
      <DialogPopup className="max-w-md">
        <ChangeLinkAccessForm
          environmentId={environmentId}
          link={link}
          busy={busy}
          setBusy={setBusy}
          onSuccess={() => onOpenChange(false)}
        />
      </DialogPopup>
    </Dialog>
  );
}

function ChangeLinkAccessForm({
  environmentId,
  link,
  busy,
  setBusy,
  onSuccess,
}: Target & {
  readonly busy: boolean;
  readonly setBusy: (busy: boolean) => void;
  readonly onSuccess: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [access, setAccess] = useState(link.access);
  const [code, setCode] = useState("");
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const source = useEnvironment(environmentId);
  const saved = useLinkableMachines(environmentId, true);
  const connected = usePreparedConnection(link.environmentId);
  const writable = useEnvironmentScope(link.environmentId, AuthAccessWriteScope);
  const direct = Option.isSome(connected) && writable && savedAddressesKnownFor(link, saved);
  const route = useLinkThroughRoutes(environmentId, !direct && !manual).get(link.environmentId);
  const via = useEnvironment(route?.viaEnvironmentId ?? null);
  const canPair = useAtomValue(
    peerLinkEnvironment.pairLink.permissionAtom(route?.viaEnvironmentId ?? null, {
      environmentId: link.environmentId,
      access,
    }),
  );
  const through = canPair && route && savedAddressesKnownFor(link, [route]) ? via : null;
  const needsCode = manual || (!direct && !through);
  const quiet = { reportFailure: false, reportDefect: false };
  const pair = useAtomCommand(peerLinkEnvironment.pairLink, {
    label: "pair through a linked environment",
    ...quiet,
  });
  const renew = useAtomCommand(peerLinkEnvironment.link, { label: "change link access", ...quiet });
  const ready = access !== link.access && (!needsCode || code.trim().length > 0);

  async function submit() {
    if (inFlight.current || !ready) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const result = await linkWithMintedCode({
      machine: link,
      access,
      mint: async (target, level) => {
        if (needsCode) return Result.succeed(code.trim());
        if (direct) return mintPairingCodeOn(target, level);
        if (!through) return Result.fail(null);
        const response = await pair({
          environmentId: through.environmentId,
          input: { environmentId: target, access: level },
        });
        return response._tag === "Success" &&
          response.value.type === "credential" &&
          savedAddressesKnownFor(link, [response.value])
          ? Result.succeed(response.value.credential)
          : Result.fail(null);
      },
      link: async (input) => {
        const response = await renew({ environmentId, input });
        return response._tag === "Success"
          ? Result.succeed(response.value)
          : Result.fail(squashAtomCommandFailure(response));
      },
    });
    inFlight.current = false;
    setBusy(false);
    if (result.kind === "linked") return onSuccess();
    if (result.failure === "no_code") setManual(true);
    setError(result.detail ?? linkBatchFailureLabel(result.failure, m));
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {gt`Change access`} · {source?.label ?? environmentId} → {link.label}
        </DialogTitle>
        <DialogDescription>{gt`Linking again starts a new session. Without Full access, agents can’t message existing threads, even those this link started.`}</DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="space-y-4">
          <LinkAccessPicker value={access} onChange={setAccess} disabled={busy} />
          {needsCode ? (
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium">
                <T>Pairing code</T>
              </span>
              <Input
                nativeInput
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={busy}
                placeholder={gt`Paste the code`}
                autoComplete="one-time-code"
                spellCheck={false}
              />
              <span className="block text-xs text-muted-foreground">
                <T>
                  Create a link on <Var>{link.label}</Var>: Settings → Sharing & access → Authorized
                  clients → Create link, then paste its code here.
                </T>
              </span>
            </label>
          ) : through && !direct ? (
            <p className="text-xs text-muted-foreground">{gt`${{ via: through.label }} links to ${{ target: link.label }} at full access, so it gets the pairing code. No code to paste.`}</p>
          ) : null}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      </DialogPanel>
      <DialogFooter variant="bare">
        <DialogClose disabled={busy} render={<Button variant="outline" type="button" />}>
          <T>Cancel</T>
        </DialogClose>
        <Button disabled={busy || !ready} onClick={() => void submit()}>
          {busy ? gt`Linking…` : gt`Change access`}
        </Button>
      </DialogFooter>
    </>
  );
}
