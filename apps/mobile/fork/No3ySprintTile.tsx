/**
 * A sprint's tile on iOS — see `.fork/customizations.yaml#fork-sprint-tiles`. Reads the sprint's
 * `icon.json`, which the Mac or web client makes; until it exists the tile is the sprint's monogram.
 * The fill and glass edge are the same CSS strings the web tile draws for the theme.
 */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  decodeSprintTile,
  SPRINT_TILE_ASPECT,
  SPRINT_TILE_FILE,
  sprintMonogramTile,
  sprintTileLook,
  sprintTileMonogram,
} from "@t3tools/client-runtime/fork-sprint-tile";
import type { ProjectReadFileResult } from "@t3tools/contracts";
import { Image } from "expo-image";
import { AsyncResult, Atom } from "effect/reactivity";
import { memo } from "react";
import { View } from "react-native";

import { AppText as Text } from "../src/components/ui/AppText";
import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { projectEnvironment } from "../src/state/projects";

const NO_FILE = Atom.make(AsyncResult.initial<ProjectReadFileResult, never>(false)).pipe(
  Atom.withLabel("no3y-sprint-tile:none"),
);

export const No3ySprintTile = memo(function No3ySprintTile(props: {
  readonly sprint: Pick<EnvironmentThreadShell, "environmentId" | "title" | "worktreePath">;
  /** Height; the width follows SPRINT_TILE_ASPECT. */
  readonly size: number;
}) {
  const { sprint, size } = props;
  const { themeAppearance } = useAppearancePreferences();
  const result = useAtomValue(
    sprint.worktreePath === null
      ? NO_FILE
      : projectEnvironment.readFile({
          environmentId: sprint.environmentId,
          input: { cwd: sprint.worktreePath, relativePath: SPRINT_TILE_FILE, allowMissing: true },
        }),
  );
  const file = AsyncResult.getOrElse(result, () => null);
  const tile =
    (file === null || file.exists === false || file.truncated
      ? null
      : decodeSprintTile(file.contents)) ?? sprintMonogramTile(sprint.title);
  const mark = size * (tile.kind === "art" ? 0.64 : 0.56);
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
      {tile.image === undefined ? (
        <Text
          allowFontScaling={false}
          style={{
            fontWeight: "600",
            color: "#ffffff",
            fontSize: size * 0.46,
            lineHeight: size,
            includeFontPadding: false,
          }}
        >
          {sprintTileMonogram(sprint.title)}
        </Text>
      ) : (
        <Image
          source={{ uri: tile.image }}
          style={{ width: mark, height: mark }}
          contentFit="contain"
        />
      )}
    </View>
  );
});
