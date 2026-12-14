import type { MenuAction } from "@react-native-menu/menu";
import { msg, useGT, useMessages } from "gt-react-native";
import type { ReactNode } from "react";
import { Pressable } from "react-native";

import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import { SymbolView } from "../../components/ui/AppSymbol";
import { Menu } from "../../components/ui/Menu";
import type { ComposerMediaSource } from "../../lib/composerImages";
/* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
import PlusIcon from "@hugeicons/core-free-icons/PlusIcon";
import {
  No3yComposerMenuButton,
  No3yComposerRoundButton,
  useNo3yComposerStyle,
} from "../../../fork/No3yComposerStyle";
import { NATIVE_LIQUID_GLASS_SUPPORTED } from "../../native/native-glass";
/* fork:end no3y-mobile-redesign */
/* fork:begin no3y-prompt-stash — see .fork/customizations.yaml#no3y-prompt-stash */
import { useNo3yStashMenu } from "../../../fork/No3yPromptStashSheet";
/* fork:end no3y-prompt-stash */
import { useComposerCamera } from "./ComposerCamera";

const MEDIA_MENU_ACTIONS: MenuAction[] = [
  { id: "camera", title: msg("Take Photo"), image: "camera" },
  { id: "photos", title: msg("Photo Library"), image: "photo" },
];
const FILES_MENU_ACTION: MenuAction = { id: "files", title: msg("Choose Files"), image: "folder" };

export function ComposerAttachmentButton(props: {
  readonly disabled?: boolean;
  readonly size?: "regular" | "large";
  readonly supportsFiles?: boolean;
  readonly children?: ReactNode;
  readonly onPickMedia: (source: ComposerMediaSource) => Promise<void>;
  readonly onPickFiles?: () => Promise<void>;
  /* fork:begin no3y-prompt-stash — see .fork/customizations.yaml#no3y-prompt-stash */
  readonly no3yStash?: { readonly draftKey: string; readonly projectTitle: string | null };
  /* fork:end no3y-prompt-stash */
}) {
  const gt = useGT();
  const m = useMessages();
  const { scale } = useAndroidControlSizing();
  const { camera, takePhoto } = useComposerCamera();
  const label = props.children ? gt`Add image` : gt`Add attachment`;
  /* fork:begin no3y-prompt-stash — see .fork/customizations.yaml#no3y-prompt-stash */
  const stashMenu = useNo3yStashMenu(props.no3yStash);
  /* fork:end no3y-prompt-stash */
  /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
  const no3yCard = useNo3yComposerStyle();
  const button =
    props.children ??
    (no3yCard ? (
      <No3yComposerRoundButton
        // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
        accessibilityLabel="Add attachment"
        icon={PlusIcon}
        leading
        disabled={props.disabled}
      />
    ) : (
      /* fork:end no3y-mobile-redesign */
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ disabled: props.disabled }}
        className="size-[44px] shrink-0 items-center justify-center rounded-full active:opacity-70 disabled:opacity-50"
        disabled={props.disabled}
      >
        <SymbolView
          name="plus"
          size={Math.round((props.size === "large" ? 26 : 20) * scale)}
          weight="regular"
          tintColorClassName="accent-icon"
          type="monochrome"
        />
      </Pressable>
    ));

  const actions = props.supportsFiles
    ? [...MEDIA_MENU_ACTIONS, FILES_MENU_ACTION]
    : MEDIA_MENU_ACTIONS;
  const pick = (id: string) => {
    if (id === "camera") void props.onPickMedia({ takePhoto });
    else if (id === "photos") void props.onPickMedia("library");
    else if (id === "files") void props.onPickFiles?.();
  };
  /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
  if (!props.children && no3yCard && NATIVE_LIQUID_GLASS_SUPPORTED && !props.disabled) {
    return (
      <>
        {camera}
        <No3yComposerMenuButton
          // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
          accessibilityLabel="Add attachment"
          icon={PlusIcon}
          actions={[...actions, ...(stashMenu?.actions ?? [])]}
          onPressAction={(id) => {
            if (!stashMenu?.handle(id)) pick(id);
          }}
        />
      </>
    );
  }
  /* fork:end no3y-mobile-redesign */
  /* fork:begin no3y-prompt-stash — see .fork/customizations.yaml#no3y-prompt-stash */
  if (stashMenu && !props.disabled) {
    return (
      <>
        {camera}
        <Menu
          accessible
          // oxlint-disable-next-line t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog)
          accessibilityLabel="Add attachment"
          accessibilityRole="button"
          actions={[...actions, ...stashMenu.actions]}
          onPressAction={({ nativeEvent }) => {
            if (!stashMenu.handle(nativeEvent.event)) pick(nativeEvent.event);
          }}
        >
          {button}
        </Menu>
      </>
    );
  }
  /* fork:end no3y-prompt-stash */
  if (props.disabled) {
    return (
      <>
        {camera}
        {button}
      </>
    );
  }

  return (
    <>
      {camera}
      <Menu
        accessible
        accessibilityLabel={label}
        accessibilityRole="button"
        actions={actions.map((action) => ({ ...action, title: m(action.title) }))}
        onPressAction={({ nativeEvent }) => pick(nativeEvent.event)}
      >
        {button}
      </Menu>
    </>
  );
}
