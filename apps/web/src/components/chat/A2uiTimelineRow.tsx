import { useAtom } from "@effect/atom-react";
import {
  a2uiControls,
  a2uiDraftAtom,
  doneA2uiItems,
  type A2uiControls,
} from "@t3tools/client-runtime/a2ui";
import {
  a2uiButtonLabel,
  a2uiChoices,
  a2uiComponent,
  a2uiText,
  type A2uiComponent,
  type A2uiComponentOf,
} from "@t3tools/shared/a2ui";
import { useGT } from "gt-react";
import { use, useId } from "react";

import { useQuietThreadVisibleTurnItemsValue } from "../../state/entities";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Radio, RadioGroup } from "../ui/radio-group";
import { Separator } from "../ui/separator";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { TimelineRowCtx, type TimelineRow } from "./timelineRowContext";

const BUTTON_VARIANTS = { primary: "default", default: "outline", borderless: "ghost" } as const;
const OPTION_CLASS_NAME = "flex cursor-pointer items-center gap-2 text-base/5 sm:text-sm/5";

/** Controls an agent showed with `ui_render`, drawn with the app's own. */
export function A2uiTimelineRow({ row }: { row: Extract<TimelineRow, { kind: "a2ui" }> }) {
  const { canOperateThread, onSendAppMessage, threadRef } = use(TimelineRowCtx);
  const gt = useGT();
  const [draft, setDraft] = useAtom(a2uiDraftAtom(threadRef?.threadId, row.id));
  const done = useQuietThreadVisibleTurnItemsValue(threadRef, doneA2uiItems);
  const controls = a2uiControls({
    surface: row.surface,
    draft,
    setDraft,
    done: done[row.id],
    send:
      canOperateThread && onSendAppMessage
        ? (text) =>
            onSendAppMessage(text).then(
              () => true,
              (error: unknown) => {
                toastManager.add({
                  type: "error",
                  title: gt`Could not send the answer`,
                  ...(error instanceof Error ? { description: error.message } : {}),
                });
                return false;
              },
            )
        : undefined,
  });

  return (
    <div className="min-w-0 px-1 py-0.5">
      <A2uiNode id="root" controls={controls} />
    </div>
  );
}

function A2uiNode({ id, controls }: { readonly id: string; readonly controls: A2uiControls }) {
  const component = a2uiComponent(controls.surface, id);
  if (component === undefined) return null;
  switch (component.component) {
    case "Text":
      return component.variant === "caption" ? (
        <p dir="auto" className="text-muted-foreground text-xs">
          {a2uiText(controls.model, component.text)}
        </p>
      ) : (
        <A2uiMarkdown text={a2uiText(controls.model, component.text)} />
      );
    case "Row":
      return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
          {component.children.map((child) => (
            <div key={child} className={rowChildClassName(a2uiComponent(controls.surface, child))}>
              <A2uiNode id={child} controls={controls} />
            </div>
          ))}
        </div>
      );
    case "Column":
      return (
        <div className="flex flex-col items-stretch gap-3">
          {component.children.map((child) => (
            <A2uiNode key={child} id={child} controls={controls} />
          ))}
        </div>
      );
    case "Card":
      return (
        <div className="rounded-xl border border-border bg-card p-4">
          <A2uiNode id={component.child} controls={controls} />
        </div>
      );
    case "Divider":
      return <Separator />;
    case "Button":
      return (
        <div>
          <Button
            variant={BUTTON_VARIANTS[component.variant ?? "default"]}
            size="multiline"
            // Unlike `disabled`, this keeps keyboard focus on the button that was pressed.
            aria-disabled={!controls.canPress}
            onClick={() => controls.press(component)}
          >
            {a2uiButtonLabel(controls.surface, component, controls.model)}
          </Button>
        </div>
      );
    case "CheckBox":
      return (
        <div className="flex">
          <label className={OPTION_CLASS_NAME}>
            <Checkbox
              checked={a2uiText(controls.model, component.value) === "true"}
              disabled={!controls.canEdit}
              onCheckedChange={(checked) => controls.set(component, checked)}
            />
            {component.label}
          </label>
        </div>
      );
    case "TextField":
      return <A2uiTextField component={component} controls={controls} />;
    case "ChoicePicker":
      return <A2uiChoicePicker component={component} controls={controls} />;
  }
}

function rowChildClassName(child: A2uiComponent | undefined) {
  if (child?.component === "Button") return "max-w-full";
  // On a phone a checkbox takes its own line, so the buttons after it stay together.
  return child?.component === "CheckBox" ? "min-w-full flex-1 sm:min-w-40" : "min-w-40 flex-1";
}

interface NodeProps<Kind extends A2uiComponent["component"]> {
  readonly component: A2uiComponentOf<Kind>;
  readonly controls: A2uiControls;
}

function A2uiMarkdown({ text }: { readonly text: string }) {
  const ctx = use(TimelineRowCtx);
  return (
    <ChatMarkdown
      text={text}
      cwd={ctx.markdownCwd}
      threadRef={ctx.threadRef ?? undefined}
      skills={ctx.skills}
      onImageExpand={ctx.onImageExpand}
    />
  );
}

function A2uiTextField({ component, controls }: NodeProps<"TextField">) {
  const id = useId();
  const field = {
    id,
    value: a2uiText(controls.model, component.value),
    placeholder: component.placeholder,
    disabled: !controls.canEdit,
    onChange: (event: { readonly currentTarget: { readonly value: string } }) =>
      controls.set(component, event.currentTarget.value),
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{component.label}</Label>
      {component.variant === "longText" ? (
        <Textarea {...field} />
      ) : (
        // A number input would hide a starting value that is not a number, and still send it.
        <Input {...field} inputMode={component.variant === "number" ? "decimal" : "text"} />
      )}
    </div>
  );
}

function A2uiChoicePicker({ component, controls }: NodeProps<"ChoicePicker">) {
  const labelId = useId();
  const chosen = a2uiChoices(controls.model, component.value);
  const labelledBy = component.label === undefined ? {} : { "aria-labelledby": labelId };
  const many = component.variant === "multipleSelection";
  const options = component.options.map((option) => (
    <label key={option.value} className={OPTION_CLASS_NAME}>
      {many ? (
        <Checkbox
          checked={chosen.includes(option.value)}
          disabled={!controls.canEdit}
          onCheckedChange={() => controls.toggle(component, option.value)}
        />
      ) : (
        <Radio value={option.value} />
      )}
      {option.label}
    </label>
  ));
  return (
    <div className="space-y-2">
      {component.label === undefined ? null : (
        <Label id={labelId} render={<p />}>
          {component.label}
        </Label>
      )}
      {many ? (
        <div role="group" className="flex flex-col gap-3" {...labelledBy}>
          {options}
        </div>
      ) : (
        <RadioGroup
          value={chosen[0] ?? ""}
          disabled={!controls.canEdit}
          onValueChange={(choice) => controls.toggle(component, choice as string)}
          {...labelledBy}
        >
          {options}
        </RadioGroup>
      )}
    </div>
  );
}
