/**
 * Glass's 3D selected thread — see `.fork/customizations.yaml#fork-cool-darker-theme`.
 *
 * Off by default: the open thread's card takes Flat Glass's plain fill and row corner. On, the
 * root carries the attribute below and theme.custom.palettes.css draws the open card as a pane of
 * glass, with every thread card in the list rounded to match.
 */
import * as Schema from "effect/Schema";

import { createForkRootSetting } from "./forkRootSetting";

const FORK_GLASS_SELECTED_CARD_ATTRIBUTE = "data-fork-glass-selected-card";

export const DEFAULT_FORK_GLASS_SELECTED_CARD = false;

export const { initialize: initializeForkGlassSelectedCard, useValue: useForkGlassSelectedCard } =
  createForkRootSetting({
    storageKey: "t3code:fork:glass-selected-card:v1",
    attribute: FORK_GLASS_SELECTED_CARD_ATTRIBUTE,
    schema: Schema.Boolean,
    defaultValue: DEFAULT_FORK_GLASS_SELECTED_CARD,
    attributeValue: (on) => (on ? "on" : null),
  });
