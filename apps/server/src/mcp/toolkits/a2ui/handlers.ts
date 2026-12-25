import * as Effect from "effect/Effect";

import * as McpToolAccess from "../../McpToolAccess.ts";
import { A2uiToolkit } from "./tools.ts";

// Clients draw the surface from the call's own input, so there is nothing to store or send back.
const handlers = {
  ui_render: McpToolAccess.actsAsCaller(() =>
    Effect.succeed({ message: "Shown to the user. A button press arrives as their next message." }),
  ),
} satisfies McpToolAccess.Handlers<typeof A2uiToolkit.tools>;

export const layer = McpToolAccess.toLayer(A2uiToolkit, handlers);
