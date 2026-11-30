---
"tinyzoo": minor
---

The account page has a new section, **Connect an AI assistant**. It tells people that an assistant can sign in to the site's MCP server (`/api/mcp`) with OAuth, so they no longer need to make a token and paste it somewhere.

- **In the admin.** The section shows the site's MCP address with a copy button. It then explains how signing in works: you sign in as yourself, choose what the assistant may do, and it never gets more than your role. The role is named and described, for example "Edits all content. Publishes." A connection is listed under Access tokens, and **Revoke** there ends it. One row per client says how to add the server:
  - **Claude** (claude.ai and the desktop app): its steps.
  - **ChatGPT**: its steps.
  - **Claude Code**: the `claude mcp add --transport http` command and `.mcp.json`.
  - **Cursor**: an **Add to Cursor** button (Cursor's documented `cursor://` install link) and `mcp.json`.
  - **VS Code**: an **Add to VS Code** button (`vscode:mcp/install`) and `.vscode/mcp.json`.
  - **Other assistants**: what any other MCP client needs.

  Claude and ChatGPT connect from their own servers. The section warns when the site's address is on this computer or the local network, or is not https. Everyone who can sign in sees the section. The demo account and a site without the MCP server do not.
- **Access tokens** is now described as the option for scripts and programs that cannot sign in. The MCP address moved up into the new section.
- **For a developer.** `GET /api/cms/_auth/tokens` also returns `mcpUrl` and `role`. `mcpUrl` is the address the OAuth documents name: `cms.publicUrl`, otherwise the request's own address. `role` is the person's role as the Team page describes it.
- **New text** in English, Czech and German.
