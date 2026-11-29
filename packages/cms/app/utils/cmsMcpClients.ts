// "Connect an AI assistant" on the account page: what each common MCP client needs to reach the
// site's MCP server (`/api/mcp`, OAuth sign-in). Only the formats the clients document are built
// here, checked against their docs in November 2026:
//  - Claude Code: `claude mcp add --transport http <name> <url>` and `.mcp.json` ({ type: 'http', url }; `type` is required)
//    https://code.claude.com/docs/en/mcp
//  - Cursor: `cursor://anysphere.cursor-deeplink/mcp/install?name=…&config=<base64 of the server's JSON>`, `mcp.json`
//    https://cursor.com/docs/context/mcp/install-links
//  - VS Code: `vscode:mcp/install?<URL-encoded JSON with name>`, `.vscode/mcp.json` ({ servers: { … } })
//    https://code.visualstudio.com/docs/copilot/customization/mcp-servers
// Claude (claude.ai, Desktop) and ChatGPT document no link that opens their dialog with an address
// filled in: the admin shows their steps and a copy button.

/** A name for the server in a client's settings: the site's host without `www.`, as a slug ("example-com"). */
export function cmsMcpServerName(mcpUrl: string): string {
  let host = ''
  try {
    host = new URL(mcpUrl).hostname
  }
  catch { /* not an address: the fallback below */ }
  const slug = host.replace(/^www\./, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
  return slug || 'tinyzoo'
}

/** Base64 of UTF-8 text, in the browser and in Node alike. */
function base64(text: string): string {
  let bin = ''
  for (const byte of new TextEncoder().encode(text)) bin += String.fromCharCode(byte)
  return btoa(bin)
}

const json = (value: unknown) => JSON.stringify(value, null, 2)

export interface CmsMcpClientSetup {
  /** Claude Code: the command that adds the server. */
  claudeCodeCommand: string
  /** Claude Code: the project's `.mcp.json`. */
  claudeCodeJson: string
  /** Cursor: opens Cursor's install dialog with the server filled in. */
  cursorLink: string
  /** Cursor: `~/.cursor/mcp.json` or the project's `.cursor/mcp.json`. */
  cursorJson: string
  /** VS Code: opens VS Code's MCP server editor with the server filled in, to review and install. */
  vscodeLink: string
  /** VS Code: the project's `.vscode/mcp.json`. */
  vscodeJson: string
}

export function cmsMcpClientSetup(mcpUrl: string, name = cmsMcpServerName(mcpUrl)): CmsMcpClientSetup {
  return {
    claudeCodeCommand: `claude mcp add --transport http ${name} ${mcpUrl}`,
    claudeCodeJson: json({ mcpServers: { [name]: { type: 'http', url: mcpUrl } } }),
    // Base64 has `+`, `/` and `=`: encoded again, so a `+` is not read back as a space.
    cursorLink: `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(name)}&config=${encodeURIComponent(base64(JSON.stringify({ url: mcpUrl })))}`,
    cursorJson: json({ mcpServers: { [name]: { url: mcpUrl } } }),
    vscodeLink: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name, type: 'http', url: mcpUrl }))}`,
    vscodeJson: json({ servers: { [name]: { type: 'http', url: mcpUrl } } }),
  }
}

/**
 * Whether Claude's and ChatGPT's own servers can reach the address: they connect from the cloud, so
 * only to a site on the public internet over https on the standard port (Claude asks for 443). False
 * for this computer and the local network (localhost, *.localhost, *.local, private IPs) and for http.
 */
export function cmsMcpReachableFromCloud(mcpUrl: string): boolean {
  let url: URL
  try {
    url = new URL(mcpUrl)
  }
  catch {
    return false
  }
  if (url.protocol !== 'https:' || (url.port && url.port !== '443')) return false
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false
  if (host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || host.startsWith('fe80:')) return false
  return true
}
