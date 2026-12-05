/**
 * A sprint's tile — see `.fork/customizations.yaml#fork-sprint-tiles`: its folders' favicon art on
 * a rounded rectangle a little wider than tall, with the PR chip's glass edge. The colour and
 * image come from the sprint's `icon.json`; until it exists the tile is the sprint's monogram.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  decodeSprintTile,
  SPRINT_TILE_ASPECT,
  SPRINT_TILE_FILE,
  sprintMonogramTile,
  sprintTileLook,
  sprintTileMonogram,
  type SprintTile as SprintTileFile,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { EnvironmentId, ProjectReadFileResult } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { type CSSProperties, useEffect } from "react";

import { cn } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";

import { keepSprintTile } from "./sprintTileMaker";
import "./SprintTile.css";

const NO_FILE = Atom.make(AsyncResult.initial<ProjectReadFileResult, never>(false)).pipe(
  Atom.withLabel("sprint-tile:none"),
);

/** How much of the tile's height its mark takes: a white glyph sits smaller than artwork. */
const GLYPH_SHARE = 0.56;
const ART_SHARE = 0.64;

export interface SprintTileSprint {
  readonly environmentId: EnvironmentId;
  readonly projectId: string;
  readonly title: string;
  /** The sprint's folder; null before its thread has one. */
  readonly worktreePath: string | null;
}

export function SprintTile(props: {
  readonly sprint: SprintTileSprint;
  /** Height in px; the width follows SPRINT_TILE_ASPECT. */
  readonly size?: number;
  readonly className?: string;
}) {
  const { sprint } = props;
  const size = props.size ?? 16;
  const folder = sprint.worktreePath;
  const result = useAtomValue(
    folder === null
      ? NO_FILE
      : projectEnvironment.readFile({
          environmentId: sprint.environmentId,
          input: { cwd: folder, relativePath: SPRINT_TILE_FILE, allowMissing: true },
        }),
  );
  const file = AsyncResult.getOrElse(result, () => null);
  const stored =
    file === null || file.exists === false || file.truncated
      ? null
      : decodeSprintTile(file.contents);
  const tile = stored ?? sprintMonogramTile(sprint.title);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- makes the sprint's icon.json on its host when it is missing or stale (once a session per sprint)
  useEffect(() => {
    if (folder === null) return;
    void keepSprintTile(appAtomRegistry, {
      folder: { environmentId: sprint.environmentId, cwd: folder },
      name: sprint.title,
      baseProjectId: sprint.projectId,
    });
  }, [folder, sprint.environmentId, sprint.projectId, sprint.title]);

  return (
    <SprintTileMark
      tile={tile}
      monogram={sprintTileMonogram(sprint.title)}
      size={size}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

/** The tile as drawn, from its file's contents; the monogram shows when the file has no image. */
export function SprintTileMark(props: {
  readonly tile: SprintTileFile;
  readonly monogram: string;
  /** Height in px; the width follows SPRINT_TILE_ASPECT. */
  readonly size: number;
  readonly className?: string;
}) {
  const { tile, size } = props;
  const mark = size * (tile.kind === "art" ? ART_SHARE : GLYPH_SHARE);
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
      {tile.image === undefined ? (
        <span
          className="font-semibold text-white leading-none select-none"
          style={{ fontSize: size * 0.46 }}
        >
          {props.monogram}
        </span>
      ) : (
        <img
          src={tile.image}
          alt=""
          draggable={false}
          style={{
            maxWidth: mark,
            maxHeight: mark,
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
