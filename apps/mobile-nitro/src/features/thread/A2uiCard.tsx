import { useAtom, useAtomValue } from "@effect/atom-react";
import {
  a2uiControls,
  a2uiDraftAtom,
  doneA2uiItems,
  type A2uiControls,
} from "@t3tools/client-runtime/a2ui";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  a2uiButtonLabel,
  a2uiChoices,
  a2uiComponent,
  a2uiText,
  type A2uiComponent,
  type A2uiComponentOf,
  type A2uiSurface,
} from "@t3tools/shared/a2ui";
import { msg } from "gt-i18n";
import { Platform } from "nitro-ui-core";
import { Text, View } from "nitro-ui-renderer";
import { useState } from "react";

import { m as mNow } from "../../i18n/messages.ts";
import { useEnvironmentScope } from "../../state/server.ts";
import { environmentThreadDetails, sendMessage } from "../../state/threads.ts";
import { Button } from "../../ui/Button.tsx";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { useTheme } from "../../ui/theme.ts";
import { rem, useTextRoles } from "../../ui/typography.ts";
import { dismissKeyboard, showAlert } from "../../ui/uikit.ts";
import { ChoiceRow, ToggleRow } from "../settings/controls.tsx";
import { reportFailure } from "../workflows/WorkflowStepCard.tsx";
import { MessageMarkdown } from "./MessageMarkdown.tsx";
import { Card, RequestField } from "./RequestCards.tsx";

const BUTTON_TONES = { primary: "primary", default: "outline", borderless: "text" } as const;

/** Controls an agent showed with `ui_render`, drawn with the app's own. */
export function A2uiCard(props: {
  readonly threadRef: ScopedThreadRef;
  readonly itemId: string;
  readonly surface: A2uiSurface;
}) {
  const { threadRef } = props;
  const [draft, setDraft] = useAtom(a2uiDraftAtom(threadRef.threadId, props.itemId));
  const done = useAtomValue(
    environmentThreadDetails.quietVisibleTurnItemsValueAtom(threadRef, doneA2uiItems),
  );
  const canSend = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const controls = a2uiControls({
    surface: props.surface,
    draft,
    setDraft,
    done: done[props.itemId],
    send: canSend
      ? async (text) => {
          const failed = mNow(msg("Could not send the answer"));
          const result = await sendMessage({ ...threadRef, text, followUp: "queue" });
          if (result === null) void showAlert(failed, mNow(msg("The environment request failed.")));
          else reportFailure(failed, result);
          if (result?._tag !== "Success") return false;
          dismissKeyboard();
          return true;
        }
      : undefined,
  });
  return (
    <View layout={{ paddingLeft: 16, paddingRight: 16, paddingTop: 4, paddingBottom: 8 }}>
      <A2uiNode id="root" controls={controls} threadRef={threadRef} />
    </View>
  );
}

function rowChildLayout(child: A2uiComponent | undefined) {
  if (child?.component === "Button") return { flexShrink: 1 };
  return child?.component === "CheckBox"
    ? { width: "100%" as const }
    : { flexGrow: 1, flexShrink: 1, minWidth: 120 };
}

function A2uiNode(props: {
  readonly id: string;
  readonly controls: A2uiControls;
  readonly threadRef: ScopedThreadRef;
}) {
  const theme = useTheme();
  const size = useTextRoles();
  const { controls, threadRef } = props;
  const { surface, model } = controls;
  const component = a2uiComponent(surface, props.id);
  if (component === undefined) return null;
  switch (component.component) {
    case "Text": {
      const text = a2uiText(model, component.text);
      return component.variant === "caption" ? (
        <Text fontSize={size("footnote")} color={theme.muted} numberOfLines={0}>
          {text}
        </Text>
      ) : (
        <MessageMarkdown threadRef={threadRef} text={text} />
      );
    }
    case "Row":
      return (
        <View
          layout={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            columnGap: 8,
            rowGap: 12,
          }}
        >
          {component.children.map((child) => (
            <View key={child} layout={rowChildLayout(a2uiComponent(surface, child))}>
              <A2uiNode id={child} controls={controls} threadRef={threadRef} />
            </View>
          ))}
        </View>
      );
    case "Column":
      return (
        <View layout={{ gap: 12 }}>
          {component.children.map((child) => (
            <A2uiNode key={child} id={child} controls={controls} threadRef={threadRef} />
          ))}
        </View>
      );
    case "Card":
      return (
        <Card>
          <A2uiNode id={component.child} controls={controls} threadRef={threadRef} />
        </Card>
      );
    case "Divider":
      return <View layout={{ height: 1 }} style={{ background: theme.border }} />;
    case "Button":
      return (
        <Button
          label={a2uiButtonLabel(surface, component, model)}
          tone={BUTTON_TONES[component.variant ?? "default"]}
          disabled={!controls.canPress}
          onPress={() => controls.press(component)}
        />
      );
    case "CheckBox":
      return (
        <GroupedSection>
          <ToggleRow
            title={component.label}
            value={a2uiText(model, component.value) === "true"}
            disabled={!controls.canEdit}
            onChange={(checked) => controls.set(component, checked)}
          />
        </GroupedSection>
      );
    case "TextField":
      return <A2uiTextField component={component} controls={controls} />;
    case "ChoicePicker": {
      const chosen = a2uiChoices(model, component.value);
      return (
        <GroupedSection
          separated
          {...(component.label === undefined ? {} : { title: component.label })}
        >
          {component.options.map((option) => (
            <ChoiceRow
              key={option.value}
              title={option.label}
              selected={chosen.includes(option.value)}
              disabled={!controls.canEdit}
              onPress={() => controls.toggle(component, option.value)}
            />
          ))}
        </GroupedSection>
      );
    }
  }
}

function A2uiTextField(props: {
  readonly component: A2uiComponentOf<"TextField">;
  readonly controls: A2uiControls;
}) {
  const theme = useTheme();
  const size = useTextRoles();
  const { component, controls } = props;
  // The native input keeps its own text; a new default would replace it under the cursor.
  const [initial] = useState(() => a2uiText(controls.model, component.value));
  return (
    <View layout={{ gap: 6 }} style={{ opacity: controls.canEdit ? 1 : 0.5 }}>
      <Text
        fontSize={size("footnote")}
        fontWeight="medium"
        color={theme.muted}
        numberOfLines={0}
        layout={{ paddingLeft: Platform.OS === "android" ? 16 : rem(0.5) }}
      >
        {component.label}
      </Text>
      <RequestField
        label={component.label}
        placeholder={component.placeholder ?? ""}
        defaultValue={initial}
        editable={controls.canEdit}
        multiline={component.variant === "longText"}
        numeric={component.variant === "number"}
        onChange={(text) => controls.set(component, text)}
      />
    </View>
  );
}
