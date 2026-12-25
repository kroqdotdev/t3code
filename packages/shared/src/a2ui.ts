import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import { resolveT3McpToolId } from "./t3McpToolPresentation.ts";
import { compactDynamicToolOutput } from "./toolOutput.ts";

// A subset of A2UI v1.0's `createSurface` body and Basic catalog (https://a2ui.org). Clients draw
// it with their own controls and never run code from it.

export const UI_RENDER_TOOL_NAME = "ui_render";
// The wire drops tool input over 16,384 bytes, and clients draw the surface from that input. The
// rest of that is room for keys the agent added and this schema ignores.
const MAX_SURFACE_BYTES = 12_000;

const Id = Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/));
const Binding = Schema.Struct({
  "@path": Schema.String.check(Schema.isPattern(/^(?:\/[A-Za-z_][\w-]*)+$/)),
});

const A2uiText = Schema.Struct({
  id: Id,
  component: Schema.Literal("Text"),
  text: Schema.Union([Schema.String, Binding]),
  variant: Schema.optionalKey(Schema.Literals(["body", "caption"])),
});
const A2uiRow = Schema.Struct({
  id: Id,
  component: Schema.Literal("Row"),
  children: Schema.Array(Id),
});
const A2uiColumn = Schema.Struct({
  id: Id,
  component: Schema.Literal("Column"),
  children: Schema.Array(Id),
});
const A2uiCard = Schema.Struct({ id: Id, component: Schema.Literal("Card"), child: Id });
const A2uiDivider = Schema.Struct({ id: Id, component: Schema.Literal("Divider") });
const A2uiButton = Schema.Struct({
  id: Id,
  component: Schema.Literal("Button"),
  child: Id,
  variant: Schema.optionalKey(Schema.Literals(["default", "primary", "borderless"])),
  action: Schema.Struct({
    event: Schema.Struct({
      name: Id,
      context: Schema.optionalKey(
        Schema.Record(
          Schema.String,
          Schema.Union([Binding, Schema.String, Schema.Finite, Schema.Boolean]),
        ),
      ),
    }),
  }),
});
const A2uiCheckBox = Schema.Struct({
  id: Id,
  component: Schema.Literal("CheckBox"),
  label: Schema.String,
  value: Binding,
});
const A2uiTextField = Schema.Struct({
  id: Id,
  component: Schema.Literal("TextField"),
  label: Schema.String,
  value: Binding,
  placeholder: Schema.optionalKey(Schema.String),
  variant: Schema.optionalKey(Schema.Literals(["shortText", "longText", "number"])),
});
const A2uiChoicePicker = Schema.Struct({
  id: Id,
  component: Schema.Literal("ChoicePicker"),
  label: Schema.optionalKey(Schema.String),
  options: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.String })).check(
    Schema.isMinLength(1),
  ),
  value: Binding,
  variant: Schema.optionalKey(Schema.Literals(["mutuallyExclusive", "multipleSelection"])),
});

export const A2uiComponent = Schema.Union([
  A2uiText,
  A2uiRow,
  A2uiColumn,
  A2uiCard,
  A2uiDivider,
  A2uiButton,
  A2uiCheckBox,
  A2uiTextField,
  A2uiChoicePicker,
]).annotate({
  expected:
    "a Text, Row, Column, Card, Divider, Button, CheckBox, TextField or ChoicePicker component",
});
export type A2uiComponent = typeof A2uiComponent.Type;
export type A2uiComponentOf<Kind extends A2uiComponent["component"]> = Extract<
  A2uiComponent,
  { readonly component: Kind }
>;

/** What the agent wrote plus what the user has entered so far. */
export type A2uiModel = Readonly<Record<string, unknown>>;

const encoder = new TextEncoder();

function childIds(component: A2uiComponent): ReadonlyArray<string> {
  if ("children" in component) return component.children;
  return "child" in component ? [component.child] : [];
}

function surfaceProblems(surface: {
  readonly components: ReadonlyArray<A2uiComponent>;
}): ReadonlyArray<string> {
  if (encoder.encode(JSON.stringify(surface)).length > MAX_SURFACE_BYTES) {
    return [`The surface is over ${MAX_SURFACE_BYTES} bytes. Show less.`];
  }
  const byId = new Map(surface.components.map((component) => [component.id, component]));
  if (!byId.has("root")) return ['No component has the id "root".'];
  const problems: string[] = [];
  if (byId.size < surface.components.length) problems.push("Component ids must be unique.");
  // Placing each component at most once is what makes this a tree, so drawing it always ends.
  const placed = new Set<string>();
  const place = (id: string) => {
    const component = byId.get(id);
    if (component === undefined) problems.push(`No component has the id "${id}".`);
    else if (placed.has(id)) problems.push(`"${id}" is placed more than once.`);
    else {
      placed.add(id);
      childIds(component).forEach(place);
    }
  };
  place("root");
  for (const component of byId.values()) {
    if (component.component === "Button" && byId.get(component.child)?.component !== "Text") {
      problems.push(`The child of button "${component.id}" must be a Text.`);
    }
    if (
      component.component === "ChoicePicker" &&
      new Set(component.options.map((option) => option.value)).size < component.options.length
    ) {
      problems.push(`The option values of "${component.id}" must be unique.`);
    }
  }
  const sent = surface.components.flatMap((component) =>
    component.component === "Button"
      ? Object.values(component.action.event.context ?? {}).flatMap((value) =>
          Predicate.isObject(value) ? [value["@path"]] : [],
        )
      : [],
  );
  for (const component of byId.values()) {
    if (!placed.has(component.id)) problems.push(`"${component.id}" is not placed under "root".`);
    if (!("value" in component)) continue;
    const path = component.value["@path"];
    if (!sent.some((sentPath) => `${path}/`.startsWith(`${sentPath}/`))) {
      problems.push(
        `No button sends "${path}". Add {"@path":"${path}"} to a button's action.event.context.`,
      );
    }
  }
  return problems;
}

export const A2uiSurface = Schema.Struct({
  surfaceId: Id,
  components: Schema.Array(A2uiComponent),
  dataModel: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
}).check(Schema.makeFilter((surface) => surfaceProblems(surface)));
export type A2uiSurface = typeof A2uiSurface.Type;

const decodeSurface = Schema.decodeUnknownOption(A2uiSurface);
// Clients rebuild the timeline on every streamed token; one decode per call also keeps its identity.
const surfaceByInput = new WeakMap<object, A2uiSurface | undefined>();

/** The surface a finished `ui_render` call shows. */
export function a2uiSurfaceFromToolItem(item: {
  readonly status: string;
  readonly toolName: string | null | undefined;
  readonly input?: unknown;
  readonly output?: unknown;
}): A2uiSurface | undefined {
  if (item.status !== "completed") return undefined;
  if (resolveT3McpToolId(item.toolName) !== UI_RENDER_TOOL_NAME) return undefined;
  if (!Predicate.isObject(item.input)) return undefined;
  if (!surfaceByInput.has(item.input)) {
    surfaceByInput.set(item.input, Option.getOrUndefined(decodeSurface(item.input)));
  }
  return compactDynamicToolOutput(item.output)?.isError
    ? undefined
    : surfaceByInput.get(item.input);
}

function readPath(model: A2uiModel, path: string): unknown {
  let node: unknown = model;
  for (const key of path.slice(1).split("/")) {
    if (!Predicate.isObject(node) || !Object.hasOwn(node, key)) return undefined;
    node = (node as A2uiModel)[key];
  }
  return node;
}

type Bindable = string | number | boolean | typeof Binding.Type;

function resolve(model: A2uiModel, value: Bindable): unknown {
  return Predicate.isObject(value) ? readPath(model, value["@path"]) : value;
}

export function a2uiText(model: A2uiModel, value: Bindable): string {
  const resolved = resolve(model, value);
  if (typeof resolved === "string") return resolved;
  return typeof resolved === "number" || typeof resolved === "boolean" ? String(resolved) : "";
}

export function a2uiChoices(model: A2uiModel, value: Bindable): ReadonlyArray<string> {
  const resolved = resolve(model, value);
  return [resolved].flat().filter((choice) => typeof choice === "string");
}

export function a2uiComponent(surface: A2uiSurface, id: string): A2uiComponent | undefined {
  return surface.components.find((component) => component.id === id);
}

export function a2uiButtonLabel(
  surface: A2uiSurface,
  button: A2uiComponentOf<"Button">,
  model: A2uiModel,
): string {
  const label = a2uiComponent(surface, button.child);
  return label?.component === "Text" ? a2uiText(model, label.text) : button.action.event.name;
}

export function writeA2uiValue(
  model: A2uiModel,
  { "@path": path }: typeof Binding.Type,
  value: unknown,
): A2uiModel {
  const write = (node: unknown, [key, ...rest]: ReadonlyArray<string>): unknown =>
    key === undefined
      ? value
      : {
          ...(Predicate.isObject(node) ? node : {}),
          [key]: write(readPath(node as A2uiModel, `/${key}`), rest),
        };
  return write(model, path.slice(1).split("/")) as A2uiModel;
}

function startingValue(
  model: A2uiModel,
  input: A2uiComponentOf<"CheckBox" | "TextField" | "ChoicePicker">,
): boolean | string | ReadonlyArray<string> {
  const text = a2uiText(model, input.value);
  if (input.component === "CheckBox") return text === "true";
  if (input.component === "TextField") return text;
  const chosen = a2uiChoices(model, input.value).filter((choice) =>
    input.options.some((option) => option.value === choice),
  );
  return input.variant === "multipleSelection" ? chosen : chosen.slice(0, 1);
}

/** The agent's starting values as the inputs show them, so a press sends only what the user saw. */
export function a2uiStartingModel(surface: A2uiSurface): A2uiModel {
  return surface.components.reduce<A2uiModel>(
    (model, component) =>
      "value" in component
        ? writeA2uiValue(model, component.value, startingValue(model, component))
        : model,
    surface.dataModel ?? {},
  );
}

export function toggleA2uiChoice(
  model: A2uiModel,
  picker: A2uiComponentOf<"ChoicePicker">,
  choice: string,
): A2uiModel {
  if (picker.variant !== "multipleSelection") return writeA2uiValue(model, picker.value, [choice]);
  const chosen = a2uiChoices(model, picker.value);
  return writeA2uiValue(
    model,
    picker.value,
    picker.options.flatMap(({ value }) =>
      (value === choice) === chosen.includes(value) ? [] : [value],
    ),
  );
}

/** The user message a button press sends: its label, its context values, and which action it was. */
export function a2uiActionMessage(
  surface: A2uiSurface,
  button: A2uiComponentOf<"Button">,
  model: A2uiModel,
): string {
  const { name, context = {} } = button.action.event;
  const values = Object.entries(context).map(([key, value]) => {
    const resolved = resolve(model, value);
    const text =
      typeof resolved === "string"
        ? resolved
        : Array.isArray(resolved) && resolved.every(Predicate.isString)
          ? resolved.join(", ")
          : JSON.stringify(resolved ?? null);
    return `- ${key}: ${text.replaceAll("\n", "\n  ")}`;
  });
  return [
    a2uiButtonLabel(surface, button, model),
    ...(values.length > 0 ? [values.join("\n")] : []),
    `\`${surface.surfaceId}/${name}\``,
  ].join("\n\n");
}

/** The surface a message from `a2uiActionMessage` answers. */
export function a2uiAnsweredSurfaceId(message: string): string | undefined {
  return /\n`([\w-]+)\/[\w-]+`$/.exec(message)?.[1];
}
