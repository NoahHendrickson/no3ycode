/**
 * A sprint's tile on iOS — see `.fork/customizations.yaml#fork-sprint-tiles`. Reads the sprint's
 * `icon.json`, which the Mac or web client makes; without one the tile is the sprint's monogram.
 * The fill and glass edge are the same CSS strings the web tile draws for the theme.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  SPRINT_TILE_ASPECT,
  SPRINT_TILE_FILE,
  type SprintTileDrawn,
  sprintTileMarkShare,
  SPRINT_TILE_NO_FILE,
  sprintTileLook,
  sprintTileToDraw,
} from "@t3tools/client-runtime/fork-sprint-tile";
import { projectMonogram } from "@t3tools/shared/projectMonogram";
import { Image } from "expo-image";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { memo } from "react";
import { View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { projectEnvironment } from "../src/state/projects";

export type TiledSprint = Pick<EnvironmentThreadShell, "environmentId" | "title" | "worktreePath">;

export function no3ySprintTileFileAtom(sprint: TiledSprint) {
  return sprint.worktreePath === null
    ? SPRINT_TILE_NO_FILE
    : projectEnvironment.readFile({
        environmentId: sprint.environmentId,
        input: { cwd: sprint.worktreePath, relativePath: SPRINT_TILE_FILE, allowMissing: true },
      });
}

export const No3ySprintTile = memo(function No3ySprintTile(props: {
  readonly sprint: TiledSprint;
  /** Height; the width follows SPRINT_TILE_ASPECT. */
  readonly size: number;
}) {
  const { sprint, size } = props;
  const result = useAtomValue(no3ySprintTileFileAtom(sprint));
  const tile = sprintTileToDraw(
    AsyncResult.getOrElse(result, () => null),
    sprint.title,
  );
  return <No3ySprintTileMark tile={tile} monogram={projectMonogram(sprint.title)} size={size} />;
});

/** The tile as drawn: a favicon's mark, or the monogram on its colour. */
export function No3ySprintTileMark(props: {
  readonly tile: SprintTileDrawn;
  readonly monogram: string;
  readonly size: number;
}) {
  const { tile, size } = props;
  const { themeAppearance } = useAppearancePreferences();
  const look = sprintTileLook(tile, themeAppearance === "dark" ? "dark" : "light", size);
  return (
    <View
      style={{
        width: size * SPRINT_TILE_ASPECT,
        height: size,
        borderRadius: look.borderRadius,
        alignItems: "center",
        justifyContent: "center",
        experimental_backgroundImage: look.background,
        boxShadow: look.boxShadow,
      }}
    >
      {tile.kind === "monogram" ? (
        <Text
          allowFontScaling={false}
          style={{
            fontWeight: "600",
            color: "#ffffff",
            fontSize: size * sprintTileMarkShare(tile),
            lineHeight: size,
            includeFontPadding: false,
          }}
        >
          {props.monogram}
        </Text>
      ) : (
        <Image
          source={{ uri: tile.image }}
          style={{
            width: size * sprintTileMarkShare(tile),
            height: size * sprintTileMarkShare(tile),
          }}
          contentFit="contain"
        />
      )}
    </View>
  );
}
