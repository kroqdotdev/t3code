import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { A2uiSurface, UI_RENDER_TOOL_NAME } from "@t3tools/shared/a2ui";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

// It affects only the caller's thread, so read-only sandboxes and plan mode may use it.
const UiRenderTool = Tool.make(UI_RENDER_TOOL_NAME, {
  description:
    'Show native controls inline in this thread: a form, a choice, or buttons, as an A2UI v1.0 `createSurface` body. Give each new card its own `surfaceId`: reusing one closes the earlier card. `components` is a flat list, starting at the id "root", that refers to others by id: a Row or Column has `children`, a Card has one `child`, and a Button\'s `child` is a Text with its label. Put a form in a Card. An input has a `label`, and its `value` is a path such as `{"@path":"/env"}` into `dataModel`, which holds its starting value; a ChoicePicker\'s is a list of option values. Each button names the values it sends in `context`. A press arrives as the user\'s next message, so end your turn after rendering and do not restate the controls. Body text takes Markdown. For a chart, diagram or mockup use html_render.',
  parameters: A2uiSurface,
  success: Schema.Struct({ message: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
  ],
})
  .annotate(Tool.Title, "Show controls to the user")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const A2uiToolkit = Toolkit.make(UiRenderTool);
