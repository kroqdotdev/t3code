import {
  a2uiActionMessage,
  a2uiAnsweredSurfaceId,
  a2uiStartingModel,
  a2uiSurfaceFromToolItem,
  toggleA2uiChoice,
  writeA2uiValue,
  type A2uiComponentOf,
  type A2uiModel,
  type A2uiSurface,
} from "@t3tools/shared/a2ui";
import * as Atom from "effect/reactivity/Atom";

import type { ThreadStructureVisibleTurnItem } from "./state/models.ts";

interface A2uiDraft {
  /** Null until the user changes something. */
  readonly model: A2uiModel | null;
  /** True after a press, false once a value changes. Null when this client did neither. */
  readonly sent: boolean | null;
}

const draftAtomFamily = Atom.family((key: string) =>
  Atom.make<A2uiDraft>({ model: null, sent: null }).pipe(
    Atom.keepAlive,
    Atom.withLabel(`a2ui-draft:${key}`),
  ),
);

/** What the user entered on a card. Lists unmount rows that scroll away; forks share item ids. */
export const a2uiDraftAtom = (threadId: string | undefined, itemId: string) =>
  draftAtomFamily(`${threadId}:${itemId}`);

type A2uiDone = "answered" | "replaced";

/**
 * The turn items whose card is done, on every client. A later message answers it, or a later card
 * takes its surface id and with it every answer.
 */
export function doneA2uiItems(
  rows: ReadonlyArray<ThreadStructureVisibleTurnItem>,
): Readonly<Record<string, A2uiDone>> {
  const itemBySurface = new Map<string, string>();
  const done: Record<string, A2uiDone> = {};
  for (const { item } of rows) {
    const surface = item.type === "dynamic_tool" ? a2uiSurfaceFromToolItem(item) : undefined;
    const surfaceId =
      item.type === "user_message" ? a2uiAnsweredSurfaceId(item.text) : surface?.surfaceId;
    if (surfaceId === undefined) continue;
    const itemId = itemBySurface.get(surfaceId);
    if (itemId !== undefined) done[itemId] = surface === undefined ? "answered" : "replaced";
    if (surface !== undefined) itemBySurface.set(surfaceId, item.id);
  }
  return done;
}

export type A2uiControls = ReturnType<typeof a2uiControls>;

export function a2uiControls(input: {
  readonly surface: A2uiSurface;
  readonly draft: A2uiDraft;
  readonly setDraft: (update: (draft: A2uiDraft) => A2uiDraft) => void;
  readonly done: A2uiDone | undefined;
  /** Resolves false when the message was not sent. Undefined where the thread takes no messages. */
  readonly send: ((text: string) => Promise<boolean>) | undefined;
}) {
  const { surface, draft, setDraft, done, send } = input;
  const model = draft.model ?? a2uiStartingModel(surface);
  // Without its draft an answered card shows the starting values, so a correction would send those.
  const closed = done === "replaced" || (done === "answered" && draft.sent === null);
  const canEdit = send !== undefined && !closed;
  const canPress = canEdit && draft.sent !== true;
  const change = (next: A2uiModel) => setDraft(() => ({ model: next, sent: false }));
  return {
    surface,
    model,
    set: (field: A2uiComponentOf<"CheckBox" | "TextField">, value: boolean | string) =>
      change(writeA2uiValue(model, field.value, value)),
    toggle: (picker: A2uiComponentOf<"ChoicePicker">, choice: string) =>
      change(toggleA2uiChoice(model, picker, choice)),
    canEdit,
    canPress,
    press: (button: A2uiComponentOf<"Button">) => {
      if (!canPress) return;
      setDraft((current) => ({ ...current, sent: true }));
      void send(a2uiActionMessage(surface, button, model)).then((sent) => {
        if (!sent) setDraft((current) => ({ ...current, sent: draft.sent }));
      });
    },
  };
}
