/**
 * An icon button that opens a menu, for a No3yButtonGroup, which draws the glass — see
 * `.fork/customizations.yaml#no3y-mobile-redesign`. On iOS 26 it is a plain SwiftUI Menu (@expo/ui,
 * already in the app), whose glass menu grows out of the button and collapses back; earlier iOS
 * keeps an RN button under @react-native-menu's menu, which only pops.
 */
import { Host, Menu as SwiftUIMenu, RNHostView, Section } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  buttonStyle,
  contentShape,
  menuIndicator,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import type { MenuAction } from "@react-native-menu/menu";
import * as Equal from "effect/Equal";
import { memo, useCallback, useLayoutEffect, useRef } from "react";
import { View } from "react-native";

import { Menu } from "../src/components/ui/Menu";
import { NATIVE_LIQUID_GLASS_SUPPORTED } from "../src/native/native-glass";
import { NO3Y_CONTROL_SIZE, type FlatGlassPalette } from "./flatGlassTheme";
import { HugeIcon, type HugeIconData } from "./HugeIcon";
import { No3yCircleButton, No3ySelectedWash } from "./No3yControls";
import { No3yMenuItems } from "./No3yMenuItems";

const ICON_SIZE = 20;

type GlassMenuButtonProps = {
  readonly icon: HugeIconData;
  readonly filled?: boolean;
  readonly palette: FlatGlassPalette;
  readonly accessibilityLabel: string;
  readonly title?: string;
  readonly selected?: boolean;
  readonly actions: ReadonlyArray<MenuAction>;
  readonly onPressAction: (id: string) => void;
};

function glassMenuButtonPropsEqual(
  prev: GlassMenuButtonProps,
  next: GlassMenuButtonProps,
): boolean {
  return (
    prev.palette === next.palette &&
    prev.accessibilityLabel === next.accessibilityLabel &&
    prev.title === next.title &&
    prev.selected === next.selected &&
    prev.icon === next.icon &&
    prev.filled === next.filled &&
    Equal.equals(prev.actions, next.actions)
  );
}

function No3yGlassMenuButtonInner(props: GlassMenuButtonProps) {
  const { palette, onPressAction } = props;
  const items =
    props.title === undefined ? (
      <No3yMenuItems actions={props.actions} onPressAction={onPressAction} />
    ) : (
      <Section title={props.title}>
        <No3yMenuItems actions={props.actions} onPressAction={onPressAction} />
      </Section>
    );
  const content = (
    <HugeIcon
      icon={props.icon}
      size={ICON_SIZE}
      color={palette.foreground}
      filled={props.filled ?? true}
    />
  );

  if (!NATIVE_LIQUID_GLASS_SUPPORTED) {
    return (
      <Menu
        {...(props.title === undefined ? {} : { title: props.title })}
        actions={[...props.actions]}
        onPressAction={({ nativeEvent }) => onPressAction(nativeEvent.event)}
      >
        <No3yCircleButton
          palette={palette}
          accessibilityLabel={props.accessibilityLabel}
          {...(props.selected === undefined ? {} : { selected: props.selected })}
        >
          {content}
        </No3yCircleButton>
      </Menu>
    );
  }

  return (
    <Host
      // The hosting view otherwise insets its content for the home indicator and keyboard,
      // lifting the button off its slot: 1pt at rest, much more while the keyboard moves.
      ignoreSafeArea="all"
      alignment="center"
      style={{ width: NO3Y_CONTROL_SIZE, height: NO3Y_CONTROL_SIZE }}
    >
      <SwiftUIMenu
        label={
          // Sized to its own content, so SwiftUI centres it in the button.
          <RNHostView matchContents>
            {/* The SwiftUI button takes the tap; the content only draws. */}
            <View
              pointerEvents="none"
              accessible={false}
              style={{
                width: NO3Y_CONTROL_SIZE,
                height: NO3Y_CONTROL_SIZE,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {props.selected ? <No3ySelectedWash palette={palette} /> : null}
              {content}
            </View>
          </RNHostView>
        }
        modifiers={[
          buttonStyle("plain"),
          contentShape(shapes.rectangle()),
          menuIndicator("hidden"),
          accessibilityLabel(props.accessibilityLabel),
        ]}
      >
        {items}
      </SwiftUIMenu>
    </Host>
  );
}

const MemoizedGlassMenuButton = memo(No3yGlassMenuButtonInner, glassMenuButtonPropsEqual);

export function No3yGlassMenuButton(props: GlassMenuButtonProps) {
  const onPressActionRef = useRef(props.onPressAction);
  useLayoutEffect(() => {
    onPressActionRef.current = props.onPressAction;
  }, [props.onPressAction]);
  const handlePressAction = useCallback((id: string) => {
    onPressActionRef.current(id);
  }, []);
  return <MemoizedGlassMenuButton {...props} onPressAction={handlePressAction} />;
}
