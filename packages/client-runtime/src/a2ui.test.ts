import { expect, it } from "vite-plus/test";

import type { A2uiSurface } from "@t3tools/shared/a2ui";
import { a2uiControls, doneA2uiItems } from "./a2ui.ts";

it("takes one answer until a value changes, and is closed once reopened or shown again", () => {
  const surface = {
    surfaceId: "deploy",
    components: [
      { id: "root", component: "Column", children: ["notes", "send"] },
      { id: "notes", component: "TextField", label: "Notes", value: { "@path": "/notes" } },
      {
        id: "send",
        component: "Button",
        child: "label",
        action: { event: { name: "ok", context: { notes: { "@path": "/notes" } } } },
      },
      { id: "label", component: "Text", text: "Deploy" },
    ],
  } as const satisfies A2uiSurface;
  const [, notes, button] = surface.components;
  const sent: string[] = [];
  const rows: Array<{ readonly item: object }> = [];
  const show = (id: string) =>
    rows.push({
      item: {
        type: "dynamic_tool",
        id,
        status: "completed",
        toolName: "mcp__t3-code__ui_render",
        input: { ...surface },
        output: {},
      },
    });
  const openCard = (id: string) => {
    let draft: Parameters<typeof a2uiControls>[0]["draft"] = { model: null, sent: null };
    return () =>
      a2uiControls({
        surface,
        draft,
        setDraft: (update) => (draft = update(draft)),
        done: doneA2uiItems(rows as never)[id],
        send: async (text) => {
          sent.push(text);
          rows.push({ item: { type: "user_message", id: `message-${sent.length}`, text } });
          return true;
        },
      });
  };

  show("first");
  const first = openCard("first");
  first().press(button);
  first().press(button);
  expect(sent).toHaveLength(1);
  expect(openCard("first")()).toMatchObject({ canEdit: false, canPress: false });
  first().set(notes, "Faster");
  expect(first().canPress).toBe(true);

  show("second");
  first().press(button);
  expect(sent).toHaveLength(1);
  expect(first()).toMatchObject({ canEdit: false, canPress: false });
  expect(openCard("second")().canPress).toBe(true);
});
