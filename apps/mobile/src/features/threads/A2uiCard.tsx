import { useAtom } from "@effect/atom-react";
import {
  a2uiControls,
  a2uiDraftAtom,
  doneA2uiItems,
  type A2uiControls,
} from "@t3tools/client-runtime/a2ui";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import {
  CommandId,
  MessageId,
  type EnvironmentId,
  type ThreadId,
  type TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import {
  a2uiButtonLabel,
  a2uiChoices,
  a2uiComponent,
  a2uiText,
  type A2uiComponent,
  type A2uiComponentOf,
  type A2uiSurface,
} from "@t3tools/shared/a2ui";
import { useGT } from "gt-react-native";
import { useRef, type ReactNode } from "react";
import { Pressable, View, type TextInputInstance } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ListSection } from "../../components/ui/ListSection";
import { ListToggleRow } from "../../components/ui/ListToggleRow";
import { cn } from "../../lib/cn";
import { uuidv4 } from "../../lib/uuid";
import { useEnvironmentScope } from "../../state/session";
import { enqueueThreadOutboxMessage } from "../../state/thread-outbox";
import { useQuietVisibleTurnItemsValue } from "../../state/use-thread-detail";
import { reportFailure } from "../workflows/WorkflowStepCard";

const BUTTON_TONES = { primary: "primary", default: "outline", borderless: "text" } as const;

interface CardContext {
  readonly controls: A2uiControls;
  readonly renderMarkdown: (markdown: string) => ReactNode;
  /** Scrolls a field out from under the keyboard. */
  readonly revealField: (field: TextInputInstance) => void;
}

/** Controls an agent showed with `ui_render`, drawn with the app's own. */
export function A2uiCard(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly itemId: TurnItemId;
  readonly surface: A2uiSurface;
  readonly renderMarkdown: CardContext["renderMarkdown"];
  readonly revealField: CardContext["revealField"];
  /** Closes the keyboard and brings the sent message into view. */
  readonly onSent: () => void;
}) {
  const { environmentId, threadId, renderMarkdown, revealField } = props;
  const [draft, setDraft] = useAtom(a2uiDraftAtom(threadId, props.itemId));
  const done = useQuietVisibleTurnItemsValue(
    scopeThreadRef(environmentId, threadId),
    doneA2uiItems,
  );
  const canSend = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const gt = useGT();
  const controls = a2uiControls({
    surface: props.surface,
    draft,
    setDraft,
    done: done[props.itemId],
    send: canSend
      ? async (text) => {
          const result = await settlePromise(() =>
            enqueueThreadOutboxMessage({
              environmentId,
              threadId,
              messageId: MessageId.make(uuidv4()),
              commandId: CommandId.make(uuidv4()),
              text,
              attachments: [],
              dispatchMode: "queue",
              createdAt: new Date().toISOString(),
            }),
          );
          reportFailure(gt`Could not send the answer`, result);
          if (result._tag === "Success") props.onSent();
          return result._tag === "Success";
        }
      : undefined,
  });
  return (
    <View className="mb-3 px-1">
      <A2uiNode id="root" context={{ controls, renderMarkdown, revealField }} />
    </View>
  );
}

function A2uiNode({ id, context }: { readonly id: string; readonly context: CardContext }) {
  const { controls } = context;
  const component = a2uiComponent(controls.surface, id);
  if (component === undefined) return null;
  switch (component.component) {
    case "Text": {
      const text = a2uiText(controls.model, component.text);
      return component.variant === "caption" ? (
        <Text textRole="footnote" className="text-foreground-muted">
          {text}
        </Text>
      ) : (
        context.renderMarkdown(text)
      );
    }
    case "Row":
      return (
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-3">
          {component.children.map((child) => (
            <View key={child} className={rowChildClassName(a2uiComponent(controls.surface, child))}>
              <A2uiNode id={child} context={context} />
            </View>
          ))}
        </View>
      );
    case "Column":
      return (
        <View className="gap-3">
          {component.children.map((child) => (
            <A2uiNode key={child} id={child} context={context} />
          ))}
        </View>
      );
    case "Card":
      return (
        <View className="rounded-[20px] border border-border bg-card-alt p-4">
          <A2uiNode id={component.child} context={context} />
        </View>
      );
    case "Divider":
      return <View className="h-px bg-border" />;
    case "Button":
      return (
        <Button
          label={a2uiButtonLabel(controls.surface, component, controls.model)}
          tone={BUTTON_TONES[component.variant ?? "default"]}
          disabled={!controls.canPress}
          onPress={() => controls.press(component)}
        />
      );
    case "CheckBox": {
      const checked = a2uiText(controls.model, component.value) === "true";
      const toggle = () => controls.set(component, !checked);
      return (
        <ListSection>
          {/* The label toggles too, while screen readers keep finding only the switch. */}
          <Pressable accessible={false} disabled={!controls.canEdit} onPress={toggle}>
            <ListToggleRow
              label={component.label}
              value={checked}
              disabled={!controls.canEdit}
              onValueChange={toggle}
            />
          </Pressable>
        </ListSection>
      );
    }
    case "TextField":
      return (
        <A2uiTextField
          component={component}
          controls={controls}
          revealField={context.revealField}
        />
      );
    case "ChoicePicker":
      return <A2uiChoicePicker component={component} controls={controls} />;
  }
}

function rowChildClassName(child: A2uiComponent | undefined) {
  if (child?.component === "Button") return "shrink";
  return child?.component === "CheckBox" ? "basis-full" : "min-w-30 flex-1";
}

interface FieldProps<Kind extends A2uiComponent["component"]> {
  readonly component: A2uiComponentOf<Kind>;
  readonly controls: A2uiControls;
}

function A2uiTextField({
  component,
  controls,
  revealField,
}: FieldProps<"TextField"> & Pick<CardContext, "revealField">) {
  const inputRef = useRef<TextInputInstance>(null);
  const multiline = component.variant === "longText";
  return (
    <View className={cn("gap-1.5", !controls.canEdit && "opacity-45")}>
      <Text textRole="footnote" className="px-2 font-t3-medium text-foreground-muted android:px-4">
        {component.label}
      </Text>
      <TextInput
        ref={inputRef}
        accessibilityLabel={component.label}
        placeholder={component.placeholder}
        value={a2uiText(controls.model, component.value)}
        editable={controls.canEdit}
        accessibilityState={{ disabled: !controls.canEdit }}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : undefined}
        className={multiline ? "h-24" : undefined}
        keyboardType={component.variant === "number" ? "decimal-pad" : "default"}
        onChangeText={(text) => controls.set(component, text)}
        onFocus={() => inputRef.current && revealField(inputRef.current)}
      />
    </View>
  );
}

function A2uiChoicePicker({ component, controls }: FieldProps<"ChoicePicker">) {
  const chosen = a2uiChoices(controls.model, component.value);
  return (
    <ListSection {...(component.label === undefined ? {} : { title: component.label })}>
      {component.options.map((option, index) => (
        <ListChoiceRow
          key={option.value}
          label={option.label}
          selected={chosen.includes(option.value)}
          multiple={component.variant === "multipleSelection"}
          separated={index > 0}
          disabled={!controls.canEdit}
          onPress={() => controls.toggle(component, option.value)}
        />
      ))}
    </ListSection>
  );
}
