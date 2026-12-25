# Visual replies and MCP apps

Agents can render self-contained HTML visuals (charts, diagrams, tables, image collages, mockups), forms and buttons, and interactive MCP Apps inline in a thread on web, desktop, and mobile.

## Visual replies (HTML renders)

Ask an agent for a visual (e.g. "show this as a chart" or "make a collage of these screenshots"). The rendered page appears above the agent's reply, adapts to your light/dark theme, and runs sandboxed away from your T3 Code session.

- **Find in thread** searches the text saved when a visual is published. It jumps to the matching visual and outlines it. You cannot search visuals published before this version or on a server without the headless browser.
- **Local images**: Embedded when published so they stay intact even if the original files move or are deleted. Only threads with Full access can reference a local image by path; other threads embed it as a `data:` URI.
- **Preview browser**: Before publishing, agents verify their visual with T3 Code's bundled headless Chromium (~120 MB one-time download, shared with [remote browser tabs](./remote-access.md#browser-host-setup)).
- **Network restrictions**: Previews can load public CDN assets but block private/local-network IPs. If Clash/Mihomo fake-IP DNS causes CDN loads to fail, inline the resource, add the host to `fake-ip-filter`, or switch proxy DNS to `redir-host`.

## Forms and buttons

Ask an agent for a form, a choice, or a few buttons (e.g. "let me pick which tests to run"), or it may show one on its own. The card uses T3 Code's own controls, and no code from the agent runs.

- **Answering**: Pressing a button sends your answers as your next message. If the agent is still working, the message waits in the queue.
- **Changing an answer**: Once you press a button, all of the card's buttons dim. Change any answer to make them pressable again, then press one to send a new message. A card with only buttons has nothing to change, so it takes one answer. To correct it, type a message instead. If the agent shows the same card again, the earlier one closes for good, so you answer the newest one.
- **Other devices and reloads**: An answered card closes on other devices and after a reload or restart: you can't change its answers or press its buttons, and it shows the agent's starting values. The message you sent shows what you answered; to correct it, type a message. Before you answer, what you type or choose stays in the app where you did it, but you can still fill the card in and answer it elsewhere.
- **View-only access**: You see the card, but you can't change its answers or press its buttons.

## MCP apps

MCP servers supporting the [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) standard render interactive UIs directly below their tool calls (supported on Codex and Claude Code 2.1.301+ on up-to-date T3 servers).

- **Safety**: T3 Code asks before an MCP app runs non-read-only server tools, posts messages to the thread, opens links (mobile), or saves files. Navigating away from its own page stops the app.
- **Session requirement**: Apps remain viewable after a turn ends, but interacting with them requires the thread's agent session to be running.
- **Full screen**: Expand an app full screen and press `Esc` (or the corner button) to return to the thread.
