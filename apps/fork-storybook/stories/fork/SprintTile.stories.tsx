import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { SprintTileMark } from "~/custom/sprints/SprintTile";

import { Row, Stack } from "../Specimen.tsx";

/** A tile as drawn: an icon.json's favicon tile, or the monogram on its colour. */
type SprintTile = ComponentProps<typeof SprintTileMark>["tile"];

const SOURCE = { projectId: "story", revision: "1" };

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`)}`;

/** A one-colour favicon melted to its white mark, on its own colour. */
const GLYPH: SprintTile = {
  version: 1,
  kind: "glyph",
  color: "#2f5bff",
  source: SOURCE,
  image: svg(
    `<path fill="#fff" d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z"/>`,
  ),
};

/** A busy favicon kept as it is, on its main colour. */
const ART: SprintTile = {
  version: 1,
  kind: "art",
  color: "#e0b020",
  source: SOURCE,
  image: svg(
    `<circle cx="8" cy="8" r="6" fill="#e5484d"/><circle cx="16" cy="8" r="6" fill="#30a46c"/><circle cx="12" cy="16" r="6" fill="#3e63dd"/>`,
  ),
};

const meta = {
  title: "Fork/Sprint tile",
  component: SprintTileMark,
} satisfies Meta<typeof SprintTileMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A sprint whose folders have no favicon. */
const MONOGRAM: SprintTile = { kind: "monogram", color: "#6a7fd8" };

const TILES: ReadonlyArray<{ label: string; tile: SprintTile; monogram: string }> = [
  { label: "Glyph", tile: GLYPH, monogram: "LW" },
  { label: "Art", tile: ART, monogram: "SB" },
  { label: "Monogram", tile: MONOGRAM, monogram: "CR" },
];

export const Kinds: Story = {
  args: { tile: GLYPH, monogram: "LW", size: 16 },
  render: () => (
    <Stack>
      {[16, 24, 48].map((size) => (
        <Row key={size} label={`${size}px`}>
          {TILES.map(({ label, tile, monogram }) => (
            <SprintTileMark key={label} tile={tile} monogram={monogram} size={size} />
          ))}
        </Row>
      ))}
    </Stack>
  ),
};
