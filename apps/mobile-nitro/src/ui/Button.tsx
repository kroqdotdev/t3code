import { Text } from "nitro-ui-renderer";

import { Icon } from "./Icon.tsx";
import { Pressable } from "./Pressable.tsx";
import { type Theme, useTheme } from "./theme.ts";
import { useTextRoles } from "./typography.ts";

export type ButtonTone = "primary" | "secondary" | "outline" | "danger" | "text" | "contrast";

function toneColors(
  theme: Theme,
  tone: ButtonTone,
): { readonly background?: string; readonly foreground: string; readonly border?: string } {
  switch (tone) {
    case "primary":
      return { background: theme.primary, foreground: theme.primaryForeground };
    case "secondary":
      return { background: theme.secondaryButton, foreground: theme.secondaryButtonForeground };
    case "outline":
      return {
        background: theme.inputBackground,
        foreground: theme.foreground,
        border: theme.inputBorder,
      };
    case "danger":
      return { background: theme.dangerBackground, foreground: theme.danger };
    case "text":
      return { foreground: theme.primaryText };
    case "contrast":
      return { background: theme.foreground, foreground: theme.screen };
  }
}

/** apps/mobile's Button: a 44 pt capsule in one of its tones, muted while disabled. */
export function Button(props: {
  readonly label: string;
  readonly onPress: () => void;
  readonly tone?: ButtonTone;
  readonly icon?: string;
  readonly disabled?: boolean;
  readonly fullWidth?: boolean;
  readonly compact?: boolean;
}) {
  const theme = useTheme();
  const disabled = props.disabled === true;
  const size = useTextRoles();
  const colors = toneColors(theme, props.tone ?? "secondary");
  // An outline keeps its shape; a filled button shows it is off by losing its color.
  const background = disabled && !colors.border ? theme.subtleStrong : colors.background;
  const foreground = disabled ? theme.muted : colors.foreground;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={disabled}
      layout={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        minHeight: props.compact ? 40 : 44,
        paddingLeft: props.compact ? 20 : 24,
        paddingRight: props.compact ? 20 : 24,
        alignSelf: props.fullWidth ? "stretch" : "flex-start",
        ...(colors.border === undefined ? {} : { borderWidth: 1 }),
      }}
      style={{
        ...(background === undefined ? {} : { background, cornerRadius: 22 }),
        ...(colors.border === undefined ? {} : { borderColor: colors.border }),
        ...(disabled ? { opacity: 0.5 } : {}),
      }}
    >
      {props.icon ? <Icon name={props.icon} size={18} color={foreground} /> : null}
      <Text
        fontSize={size("body")}
        fontWeight="medium"
        color={foreground}
        textAlign="center"
        layout={{ flexShrink: 1 }}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}
