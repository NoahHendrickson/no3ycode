/**
 * The old route of what is now a no3y Home tab (a `chat` link): it opens the tab and leaves — see `.fork/customizations.yaml#no3y-mobile-redesign`.
 */
import { StackActions, useNavigation } from "@react-navigation/native";
import { useEffect } from "react";
import { View } from "react-native";

import { useAppearancePreferences } from "../src/features/settings/appearance/AppearancePreferencesProvider";
import { flatGlassPalette } from "./flatGlassTheme";
import { useNo3yBottomNavEnabled } from "./no3yBottomNavEnabled";
import { setNo3yHomeTabsEnabled, showNo3yHomeTab } from "./no3yHomeTabs";

export function No3yChatLinkScreen() {
  const navigation = useNavigation();
  const enabled = useNo3yBottomNavEnabled();
  const { themeAppearance } = useAppearancePreferences();
  useEffect(() => {
    setNo3yHomeTabsEnabled(enabled);
    if (!showNo3yHomeTab(navigation, "chat")) navigation.dispatch(StackActions.popTo("Home"));
  }, [enabled, navigation]);
  return (
    <View style={{ flex: 1, backgroundColor: flatGlassPalette(themeAppearance).stageBackground }} />
  );
}
