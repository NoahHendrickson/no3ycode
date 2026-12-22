/**
 * Choosing a project or coordinator tile's fill, how it shows its favicon, and the mark's size — see `.fork/customizations.yaml#fork-sprint-tiles`.
 * The tile in the stage header opens it. Each swatch shows the current tile in that fill;
 * Automatic goes back to the colour made from its favicon.
 */
import { RegistryContext } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import {
  SPRINT_TILE_MARK_SCALE,
  type SprintTileDrawn,
  type SprintTileChoices,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { T, useGT } from "gt-react";
import { type ReactElement, useContext, useState } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { cn } from "~/lib/utils";

import { MinusIcon, PlusIcon } from "../icons/lucide-hugeicons";
import { SPRINT_HEADER_TILE_HEIGHT, SprintTileMark, useSprintTileDrawn } from "./SprintTile";
import { setSprintTileChoices } from "./sprintTileMaker";

/** Deep enough to carry a white mark in both themes. */
const FILLS = [
  "#102a4c",
  "#1d4ed8",
  "#4338ca",
  "#7e22ce",
  "#be185d",
  "#b91c1c",
  "#c2410c",
  "#b45309",
  "#4d7c0f",
  "#15803d",
  "#0f766e",
  "#3f3f46",
] as const;

const SWATCH_SIZE = 20;

/** Rounded to hundredths, so repeated presses never drift. */
const stepScale = (scale: number, by: number) => {
  const { min, max, step } = SPRINT_TILE_MARK_SCALE;
  return Math.min(max, Math.max(min, Math.round((scale + by * step) * 100) / 100));
};

type SaveTile = (patch: SprintTileChoices) => Promise<void>;
type TileSaver = { readonly saving: boolean; readonly save: SaveTile };

/** Saves a project's tile picks, or null when it has no folder to keep them in. */
export function useSprintTileSaver(
  sprint: Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "worktreePath">,
): TileSaver | null {
  const registry = useContext(RegistryContext);
  const { environmentId, projectId, worktreePath } = sprint;
  return useTileSaver(
    worktreePath === null
      ? null
      : (patch) =>
          setSprintTileChoices(
            registry,
            { folder: { environmentId, cwd: worktreePath }, baseProjectId: projectId },
            patch,
          ),
  );
}

/** One save at a time, with a toast when it fails. Everything that changes one tile shares it. */
export function useTileSaver(onChange: SaveTile | null): TileSaver | null {
  const gt = useGT();
  const [saving, setSaving] = useState(false);
  if (onChange === null) return null;
  const save = async (patch: SprintTileChoices) => {
    if (saving) return;
    setSaving(true);
    await onChange(patch).catch(() => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not change the tile`,
          description: gt`Try again.`,
        }),
      );
    });
    setSaving(false);
  };
  return { saving, save };
}

export function SprintHeaderTile(props: {
  readonly sprint: Pick<
    EnvironmentThreadShell,
    "environmentId" | "projectId" | "title" | "worktreePath"
  >;
}) {
  const { sprint } = props;
  const tile = useSprintTileDrawn(sprint);
  const monogram = projectMonogram(sprint.title);
  const saver = useSprintTileSaver(sprint);
  return <SprintTilePicker tile={tile} monogram={monogram} saver={saver} />;
}

export function SprintTilePicker({
  tile,
  monogram,
  saver,
  trigger,
}: {
  readonly tile: SprintTileDrawn;
  readonly monogram: string;
  readonly saver: TileSaver | null;
  /** The button that opens it, in place of the header's tile. */
  readonly trigger?: ReactElement;
}) {
  const gt = useGT();
  if (saver === null) {
    return (
      <SprintTileMark
        tile={tile}
        monogram={monogram}
        size={SPRINT_HEADER_TILE_HEIGHT}
        className="mr-1.5"
      />
    );
  }
  const { saving, save } = saver;
  const current = tile.fill ?? null;
  const scale = tile.markScale ?? 1;

  const pick = (fill: string | null) => {
    if (fill !== current) void save({ fill: fill ?? undefined });
  };
  const resize = (by: number) => {
    const next = stepScale(scale, by);
    if (next !== scale) void save({ markScale: next === 1 ? undefined : next });
  };

  const swatch = (fill: string | null, label: string) => {
    const { fill: _current, ...base } = tile;
    return (
      <button
        key={fill ?? "automatic"}
        type="button"
        aria-label={label}
        aria-pressed={current === fill}
        disabled={saving}
        className={cn(
          "flex items-center justify-center rounded-md p-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          current === fill && "bg-accent",
        )}
        onClick={() => pick(fill)}
      >
        <SprintTileMark
          tile={fill === null ? base : { ...base, fill }}
          monogram={monogram}
          size={SWATCH_SIZE}
        />
      </button>
    );
  };

  return (
    <Popover>
      {trigger === undefined ? (
        <PopoverTrigger
          aria-label={gt`Change the tile`}
          // oxlint-disable-next-line shadcn/no-restyle -- the tile is the trigger: an unstyled button around it, spaced from the title
          className="mr-1.5 flex shrink-0 cursor-pointer items-center rounded-sm py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <SprintTileMark tile={tile} monogram={monogram} size={SPRINT_HEADER_TILE_HEIGHT} />
        </PopoverTrigger>
      ) : (
        <PopoverTrigger render={trigger} />
      )}
      <PopoverPopup
        side="bottom"
        align={trigger === undefined ? "start" : "end"}
        sideOffset={8}
        padding="compact"
      >
        <p className="px-1 pb-2 text-xs font-medium text-muted-foreground">
          <T>Tile colour</T>
        </p>
        <div className="flex items-center gap-1 pb-1">
          {swatch(null, gt`Automatic`)}
          <span className="px-1 text-xs text-muted-foreground">
            <T>Automatic</T>
          </span>
        </div>
        <div className="grid grid-cols-6 gap-0.5" role="group" aria-label={gt`Tile colours`}>
          {FILLS.map((fill) => swatch(fill, fill))}
        </div>
        <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-xs text-muted-foreground hover:bg-accent">
          <input
            ref={(input) => {
              // React's onChange fires on every move in the system colour panel; the native
              // change event fires once, when the pick is made.
              if (input === null) return;
              const commit = () => pick(input.value);
              input.addEventListener("change", commit);
              return () => input.removeEventListener("change", commit);
            }}
            type="color"
            className="size-5 cursor-pointer rounded-sm border-0 bg-transparent p-0"
            defaultValue={current ?? FILLS[0]}
            disabled={saving}
          />
          <T>Custom colour…</T>
        </label>
        {/* A monogram has no favicon to show, unless a pick made nothing and must be undone. */}
        {tile.kind === "monogram" && tile.markKind === undefined ? null : (
          <div className="mt-2 flex items-center gap-1 pl-1">
            <span className="flex-1 text-xs font-medium text-muted-foreground">
              <T>Art</T>
            </span>
            {/* Neither pressed is Automatic: the kind guessed from the favicon. */}
            <ToggleGroup
              aria-label={gt`Art`}
              value={tile.markKind === undefined ? [] : [tile.markKind]}
              disabled={saving}
              onValueChange={(value) => {
                const next = value[0];
                void save({ markKind: next === "glyph" || next === "art" ? next : undefined });
              }}
            >
              <Toggle value="glyph">
                <T context="a tile's art drawn as a plain white mark">White</T>
              </Toggle>
              <Toggle value="art">
                <T context="a tile's art shown in its own colours">Original</T>
              </Toggle>
            </ToggleGroup>
          </div>
        )}
        <div className="mt-2 flex items-center gap-1 pl-1">
          <span className="flex-1 text-xs font-medium text-muted-foreground">
            <T>Art size</T>
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={gt`Smaller art`}
            disabled={saving || scale <= SPRINT_TILE_MARK_SCALE.min}
            onClick={() => resize(-1)}
          >
            <MinusIcon />
          </Button>
          <span className="w-9 text-center text-xs tabular-nums select-none">
            {Math.round(scale * 100)}%
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={gt`Bigger art`}
            disabled={saving || scale >= SPRINT_TILE_MARK_SCALE.max}
            onClick={() => resize(1)}
          >
            <PlusIcon />
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
