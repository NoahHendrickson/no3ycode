// url=https://www.figma.com/design/kUDQTOR0ndxERlBCqgy3nk/no3y-code-%E2%80%94-Basic-UI-kit?node-id=563-11362
// source=https://github.com/NoahHendrickson/no3ycode/blob/custom/apps/web/src/custom/StarterCard.tsx
// component=StarterCard
import figma from "figma";

// Kind=Split agent is SplitDraftStarters' card, Kind=Sprint is SprintEmptyConversation's; each
// passes its own starters, and a row hands its prompt back to be added to the composer.
export default {
  example: figma.tsx`<StarterCard starters={starters} onPick={insertStarter} />`,
  imports: ['import { StarterCard } from "~/custom/StarterCard";'],
  id: "starter-card",
};
