import type { ReactNode } from "react";
/* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
import {
  type FlatGlassPalette,
  NO3Y_BUTTON_TEXT,
  no3yControlFinish,
} from "../../../fork/flatGlassTheme";
/* fork:end no3y-mobile-redesign */
import { SymbolView, type AppSymbolName } from "./AppSymbol";
import { Pressable } from "react-native";
import { AppActivityIndicator } from "./AppActivityIndicator";
import { AppText } from "./AppText";
import { cn } from "../../lib/cn";

export interface ButtonProps {
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly icon?: AppSymbolName;
  /** A mark that is not a system symbol, such as a provider's logo; shown in place of `icon`. */
  readonly leading?: ReactNode;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly accessibilityHint?: string;
  readonly loading?: boolean;
  readonly tone?: "primary" | "secondary" | "danger" | "text" | "contrast";
  readonly fullWidth?: boolean;
  readonly size?: "default" | "compact";
  /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
  /** Set in a no3y card: the glass control edge, type and states over this button's own colours. */
  readonly no3yPalette?: FlatGlassPalette | undefined;
  /* fork:end no3y-mobile-redesign */
}

const TONE_CLASS_NAMES = {
  contrast: ["bg-foreground", "text-screen"],
  primary: ["bg-primary", "text-primary-foreground"],
  secondary: ["bg-secondary", "text-secondary-foreground"],
  danger: ["bg-danger", "text-danger-foreground"],
  text: ["bg-transparent", "text-primary-text"],
} as const;

export function Button(props: ButtonProps) {
  const [containerClassName, labelClassName] = TONE_CLASS_NAMES[props.tone ?? "secondary"];
  const disabled = Boolean(props.disabled || props.loading);
  /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
  const { no3yPalette } = props;
  const no3yTone = !disabled && (props.tone === "primary" || props.tone === "danger");
  /* fork:end no3y-mobile-redesign */
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityHint={props.accessibilityHint}
      accessibilityState={{ disabled, busy: Boolean(props.loading) }}
      disabled={disabled}
      onPress={props.onPress}
      className={cn(
        "flex-row items-center justify-center gap-2 rounded-full active:opacity-70",
        props.size === "compact" ? "min-h-10 px-5" : "min-h-[44px] px-6 android:min-h-[48px]",
        props.fullWidth ? "w-full" : "self-start",
        disabled ? "bg-subtle-strong" : containerClassName,
        props.disabled && "opacity-50",
        /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
        no3yPalette && (props.disabled ? "opacity-40" : "active:opacity-100"),
        /* fork:end no3y-mobile-redesign */
      )}
      /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
      style={
        no3yPalette &&
        (({ pressed }) => no3yControlFinish(no3yPalette, no3yTone ? "tinted" : "neutral", pressed))
      }
      /* fork:end no3y-mobile-redesign */
    >
      {props.loading ? (
        <AppActivityIndicator colorClassName="accent-foreground-muted" />
      ) : props.leading ? (
        props.leading
      ) : props.icon ? (
        <SymbolView
          name={props.icon}
          size={18}
          tintColorClassName={
            disabled ? "accent-foreground-muted" : labelClassName.replace("text-", "accent-")
          }
        />
      ) : null}
      <AppText
        className={cn(
          "min-w-0 shrink text-center font-t3-medium",
          disabled ? "text-foreground-muted" : labelClassName,
        )}
        /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
        style={no3yPalette && NO3Y_BUTTON_TEXT.medium}
        /* fork:end no3y-mobile-redesign */
      >
        {props.label}
      </AppText>
    </Pressable>
  );
}
