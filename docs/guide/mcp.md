# The MCP server

Every tinyzoo site has an MCP server at `/api/mcp`. A program that speaks [MCP](https://modelcontextprotocol.io) can use it to read and edit the site's content: list and change entries, publish them, change settings, upload files. It works as the person who connected it, with only the rights that person gave it.

[Connect a program](#connect-a-program) · [Signing in (OAuth)](#signing-in-oauth) · [Access tokens](#access-tokens) · [What a token may do](#what-a-token-may-do) ·
[The tools](#the-tools) · [Rich text as Markdown](#rich-text-as-markdown) · [What is recorded](#what-is-recorded) ·
[Turning it off](#turning-it-off) · [Security](#security)

## Connect a program

The admin shows how: open **your account** (the menu at the bottom left) and go to **Connect an AI assistant**. It has the site's MCP address with a copy button, says what your role lets an assistant do, and has the steps for the common clients. Everyone who can sign in to the admin sees it; the shared demo account does not.

**A program that can sign in** (Claude, ChatGPT, Claude Code, Cursor, VS Code and most MCP clients) needs only the address, `https://your-site/api/mcp`. It sends you to the admin to sign in and choose what it may do, then works.

| Client | How |
|---|---|
| Claude (claude.ai, the desktop app) | **Customize → Connectors**, **+ Add**, **Add custom connector**, paste the address. On Team and Enterprise an owner adds it under **Organization settings → Connectors**, then each person signs in. |
| Claude Code | `claude mcp add --transport http my-site https://example.com/api/mcp`, then `/mcp` to sign in. Or `.mcp.json`: `{ "mcpServers": { "my-site": { "type": "http", "url": "…/api/mcp" } } }` |
| ChatGPT | On chatgpt.com, **Plugins**, **+**, **Add custom MCP server**, paste the address and choose OAuth. Business, Enterprise and Edu; Pro only reads. |
| Cursor | The admin's **Add to Cursor** button (`cursor://anysphere.cursor-deeplink/mcp/install?name=…&config=<base64 of {"url": …}>`), or `mcp.json`: `{ "mcpServers": { "my-site": { "url": "…/api/mcp" } } }` |
| VS Code | The admin's **Add to VS Code** button (`vscode:mcp/install?<URL-encoded {"name", "type": "http", "url"}>`), or `.vscode/mcp.json`: `{ "servers": { "my-site": { "type": "http", "url": "…/api/mcp" } } }` |

Claude and ChatGPT connect from their own servers, so they reach only a site on the public internet over https; the admin says so when the address is on this computer or the local network. Claude documents no link that opens its dialog with the address filled in, and neither does ChatGPT, so the admin shows their steps.

**A program that cannot sign in, or a script,** takes a token made by hand:

1. In the admin, open **your account** and go to **Access tokens**.
2. Click **New token**, give it a name and the rights it needs, and copy the token. It is shown only once.
3. Give the program the MCP address (shown under **Connect an AI assistant**) and the token, sent as `Authorization: Bearer tzp_…`.

The server is Streamable HTTP and stateless. It serves the 2026-07-28 revision of MCP and the older 2025 ones.

## Signing in (OAuth)

The site is its own OAuth 2.1 authorization server for `/api/mcp`. Nothing to set up.

1. `/api/mcp` answers a program without a token with `401` and `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/api/mcp"`.
2. The program reads that document (RFC 9728) and `/.well-known/oauth-authorization-server` (RFC 8414). Both are served at the bare and the path-aware address, because clients ask for either.
3. It registers itself at `/api/mcp/oauth/register` (RFC 7591). Registration is open and grants nothing: it is a name and the addresses a code may be sent back to (https, http on this machine, or an app's own scheme).
4. It sends you to `/api/mcp/oauth/authorize`, which takes you to **`/admin/connect`** in the admin, signing in first if needed. The page shows the program's name (what it claims) and where the answer goes (a fact), and asks the same questions as a new token: what it may do, and which collections. A program that asked only to read is offered no writing.
5. The program swaps the code at `/api/mcp/oauth/token` with PKCE (S256 only). It gets an access token for an hour and a refresh token that lasts 60 days from its last use.

The connection is listed on your account page as "Signed in from …", and **Revoke** ends it. A program can end it itself at `/api/mcp/oauth/revoke` (RFC 7009). Codes, access tokens and refresh tokens are stored only as SHA-256. The refresh token is not rotated: a program refreshes from several calls at once when its access token expires, and rotation would strand all but one of them.

The MCP and OAuth endpoints answer other origins (`Access-Control-Allow-Origin: *`, never with credentials). None of them reads a cookie. The connect page's own API is the admin's, same origin only.

## Access tokens

A token belongs to one person and acts as them. Each person makes and revokes their own tokens on their account page, and nobody else sees them.

This section is about tokens made by hand; a program that signed in is listed beside them and revoked the same way.

- A token looks like `tzp_` and 43 more characters. tinyzoo stores only its SHA-256, so a lost token cannot be shown again: revoke it and make another.
- A token can work for 30 days, 90 days, a year, or until it is revoked.
- It stops working at once when it is revoked, when it expires, or when its person is disabled or deleted. A password change does not end it.
- A person can have 20 tokens at a time.
- The shared demo account (`cms.demo`) cannot make tokens.
- Tokens need the built-in sign-in. With `cms.auth.mode: 'external'` there is no MCP server.

## What a token may do

A token never does more than its person's role. Its rights narrow the role further:

| Right | Lets the token |
|---|---|
| (always) | read the content its person can open |
| **Create and edit** | create entries and change them, as drafts in collections with publishing |
| **Publish and unpublish** | publish, unpublish, change what is live, and change globals and collections without publishing (those are live the moment they are saved). Only for a role that may publish |
| **Delete** | delete entries (and files, with the next right) |
| **Upload and change files** | add files to the media library and change their details. Only for a role with the media library |

A token can also be limited to **some collections and globals**. It then cannot see the others.

Everything else stays with people in the admin: accounts, the team, the audit log, privacy requests, previews and shared editing. Field access (`.access()`) and row rules (`access`) apply to a token exactly as to its person. See [Roles and permissions](roles.md).

## The tools

| Tool | What it does | Needs |
|---|---|---|
| `describe_site` | the collections and globals the token reaches, their fields, how each publishes, what the token may do there, the languages | |
| `describe_collection` | the exact data a collection or global takes, as JSON Schema | |
| `list_entries` | entries of a collection: search, status, missing translations, sorting, pages | |
| `get_entry` | one entry with all its fields, in a language | |
| `get_global` | a global | |
| `search` | the admin's search over every collection, drafts included | |
| `list_media` | files in the media library | |
| `create_entry` | a new entry, a draft unless `publish: true` | create and edit |
| `update_entry` | change some fields of an entry, or of a translation (`locale`) | create and edit |
| `publish_entry`, `unpublish_entry` | put an entry, or one translation, on the website or take it off | publish |
| `delete_entry` | delete an entry, or one translation | delete |
| `update_global` | change some fields of a global; the others stay | publish |
| `upload_media` | add a file, sent as base64 | files |
| `update_media` | change a file's description or folder | files |
| `delete_media` | delete a file | files and delete |

Every tool goes through the same server code as the admin: the same validation, publishing rules, revisions, search index, webhooks and change hooks. A tool that is not allowed answers with an error that says why.

Results are compact JSON. Fields without a value are left out.

## Rich text as Markdown

Rich-text fields can be written as Markdown strings, and read as Markdown with `richText: "markdown"`. The editor's own nodes and marks come through: headings, paragraphs, bullet and numbered lists, quotes, code blocks, rules, line breaks, images, bold, italic, strikethrough, code and links. An image from the media library keeps its file as `![alt](src "media:<id>")`.

Underline has no Markdown: it is read as plain text. To keep it, read and write the editor's JSON (the default).

## What is recorded

A change made with a token is recorded under its person, like a change in the admin: in the history of the entry, as the entry's last editor, and in the audit log. The audit entry also carries `meta.via: 'mcp'` and the token's id. Making and revoking a token are in the audit log too (`token.create`, `token.revoke`).

## Turning it off

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  cms: { mcp: false },
})
```

Or set `NUXT_CMS_MCP_ENABLED=false`. `/api/mcp`, the OAuth endpoints and the discovery documents then answer `404`, and the account page shows no tokens.

The sign-in and the documents use the site's address from `cms.publicUrl` (`NUXT_CMS_PUBLIC_URL`), or the address of the request.

## Security

- Only a token opens `/api/mcp`, made by hand or by signing in. A signed-in session does not.
- After 20 registrations, 60 sign-in starts or 120 token requests from one address in 10 minutes, the OAuth endpoints answer `429`.
- Tokens are taken only at `/api/mcp`, never by the admin's own API.
- After 20 wrong tokens from one address in 10 minutes, the server answers `429`. One token may make 300 requests a minute.
- A file sent to `upload_media` is checked like an upload in the admin: its type, its first bytes, its size and the storage quota.
