/**
 * A sprint's tile — see `.fork/customizations.yaml#fork-sprint-tiles`: its base folder's favicon art on
 * a rounded rectangle a little wider than tall, with the PR chip's glass edge. The colour and
 * image come from the sprint's `icon.json`; without one the tile is the sprint's monogram.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  SPRINT_TILE_ASPECT,
  sprintTileMarkShare,
  type SprintTileDrawn,
  sprintTileLook,
  sprintTileToDraw,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type { CSSProperties } from "react";

import { cn } from "~/lib/utils";

import { sprintTileFileAtom } from "./sprintTileFile";
import "./SprintTile.css";

export const SPRINT_HEADER_TILE_HEIGHT = 20;

type TiledSprint = Pick<EnvironmentThreadShell, "environmentId" | "title" | "worktreePath">;

/** The sprint's tile as `icon.json` has it, else its monogram. */
export function useSprintTileDrawn(sprint: TiledSprint): SprintTileDrawn {
  const result = useAtomValue(sprintTileFileAtom(sprint));
  return sprintTileToDraw(
    AsyncResult.getOrElse(result, () => null),
    sprint.title,
  );
}

export function SprintTile(props: {
  readonly sprint: TiledSprint;
  /** Height in px. */
  readonly size: number;
  readonly className?: string;
}) {
  const { sprint } = props;
  const tile = useSprintTileDrawn(sprint);
  return (
    <SprintTileMark
      tile={tile}
      monogram={projectMonogram(sprint.title)}
      size={props.size}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

/** The tile as drawn: a favicon's mark, or the monogram on its colour. */
export function SprintTileMark(props: {
  readonly tile: SprintTileDrawn;
  readonly monogram: string;
  /** Height in px; the width follows SPRINT_TILE_ASPECT. */
  readonly size: number;
  readonly className?: string;
}) {
  const { tile, size } = props;
  const light = sprintTileLook(tile, "light", size);
  const dark = sprintTileLook(tile, "dark", size);
  return (
    <span
      aria-hidden="true"
      data-fork-sprint-tile={tile.kind}
      className={cn("inline-flex shrink-0 items-center justify-center", props.className)}
      style={
        {
          width: size * SPRINT_TILE_ASPECT,
          height: size,
          "--sprint-tile-fill": light.background,
          "--sprint-tile-edge": light.boxShadow,
          "--sprint-tile-radius": `${light.borderRadius}px`,
          "--sprint-tile-fill-dark": dark.background,
          "--sprint-tile-edge-dark": dark.boxShadow,
          "--sprint-tile-radius-dark": `${dark.borderRadius}px`,
        } as CSSProperties
      }
    >
      {tile.kind === "monogram" ? (
        <span
          className="font-semibold text-white leading-none select-none"
          style={{ fontSize: size * sprintTileMarkShare(tile) }}
        >
          {props.monogram}
        </span>
      ) : (
        <img
          src={tile.image}
          alt=""
          draggable={false}
          style={{
            maxWidth: size * sprintTileMarkShare(tile),
            maxHeight: size * sprintTileMarkShare(tile),
            filter:
              tile.kind === "glyph"
                ? `drop-shadow(0 ${size * 0.015}px ${size * 0.04}px rgba(0, 0, 0, 0.22))`
                : undefined,
          }}
        />
      )}
    </span>
  );
}
