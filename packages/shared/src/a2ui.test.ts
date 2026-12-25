import { describe, expect, it } from "vite-plus/test";

import {
  a2uiActionMessage,
  a2uiAnsweredSurfaceId,
  a2uiStartingModel,
  a2uiSurfaceFromToolItem,
  toggleA2uiChoice,
  writeA2uiValue,
  type A2uiComponentOf,
} from "./a2ui.ts";

const form = {
  surfaceId: "deploy",
  components: [
    { id: "root", component: "Card", child: "fields" },
    { id: "fields", component: "Column", children: ["target", "notes", "notify", "send"] },
    {
      id: "target",
      component: "ChoicePicker",
      options: [
        { label: "Staging", value: "staging" },
        { label: "Production", value: "production" },
      ],
      value: { "@path": "/deploy/target" },
    },
    { id: "notes", component: "TextField", label: "Notes", value: { "@path": "/deploy/notes" } },
    { id: "notify", component: "CheckBox", label: "Notify", value: { "@path": "/notify" } },
    {
      id: "send",
      component: "Button",
      child: "label",
      action: {
        event: {
          name: "submit",
          context: {
            target: { "@path": "/deploy/target" },
            deploy: { "@path": "/deploy" },
            notify: { "@path": "/notify" },
            retries: 2,
          },
        },
      },
    },
    { id: "label", component: "Text", text: "Deploy" },
  ],
  dataModel: { deploy: { target: ["staging"] } },
};

const read = (input: unknown, output: unknown = {}) =>
  a2uiSurfaceFromToolItem({
    status: "completed",
    toolName: "mcp__t3-code__ui_render",
    input,
    output,
  });

describe("a2ui surfaces", () => {
  it("sends what the user entered with the button's action", () => {
    const surface = read(form)!;
    const component = <Kind extends string>(id: string, kind: Kind) =>
      surface.components.find((entry) => entry.id === id && entry.component === kind) as never;
    const picker: A2uiComponentOf<"ChoicePicker"> = component("target", "ChoicePicker");
    const notes: A2uiComponentOf<"TextField"> = component("notes", "TextField");
    const model = writeA2uiValue(
      toggleA2uiChoice(a2uiStartingModel(surface), picker, "production"),
      notes.value,
      "First line\nSecond line",
    );
    const message = a2uiActionMessage(surface, component("send", "Button"), model);
    expect(message).toBe(
      [
        "Deploy",
        "- target: production\n" +
          String.raw`- deploy: {"target":["production"],"notes":"First line\nSecond line"}` +
          "\n- notify: false\n- retries: 2",
        "`deploy/submit`",
      ].join("\n\n"),
    );
    expect(a2uiAnsweredSurfaceId(message)).toBe("deploy");
    expect(form.dataModel).toEqual({ deploy: { target: ["staging"] } });
  });

  it("starts from what the inputs can show, so a press sends nothing the user did not see", () => {
    const surface = read({
      ...form,
      dataModel: { deploy: { target: ["Production", "production", "staging"], notes: 3 } },
    })!;
    expect(a2uiStartingModel(surface)).toEqual({
      deploy: { target: ["production"], notes: "3" },
      notify: false,
    });
  });

  it.each([
    ["a component placed twice", { child: "root" }],
    ["a missing child", { child: "nowhere" }],
  ])("shows nothing for %s", (_, root) => {
    const [card, ...rest] = form.components;
    expect(read({ ...form, components: [{ ...card, ...root }, ...rest] })).toBeUndefined();
  });

  it("shows nothing for a rejected call or one whose inputs no button sends", () => {
    expect(read(form, { isError: true })).toBeUndefined();
    const components = form.components.map((component) =>
      component.id === "send" ? { ...component, action: { event: { name: "submit" } } } : component,
    );
    expect(read({ ...form, components })).toBeUndefined();
  });
});
