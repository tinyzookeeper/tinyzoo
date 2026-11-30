import { describe, expect, it } from 'vitest'
import { cmsMcpClientSetup, cmsMcpReachableFromCloud, cmsMcpServerName } from '../../packages/cms/app/utils/cmsMcpClients'

// "Connect an AI assistant" on the account page: what each client is given must be exactly the
// format its docs describe, or the one click opens a client that cannot read it.
const URL_ = 'https://www.example.com/api/mcp'

describe('the server’s name in a client', () => {
  it.each([
    ['https://www.example.com/api/mcp', 'example-com'],
    ['https://actcheer.tinyzoo.site/api/mcp', 'actcheer-tinyzoo-site'],
    ['http://localhost:3000/api/mcp', 'localhost'],
    ['https://xn--pklad-zsa96e.cz/api/mcp', 'xn-pklad-zsa96e-cz'],
    ['not an address', 'tinyzoo'],
  ])('%s → %s', (url, name) => {
    expect(cmsMcpServerName(url)).toBe(name)
  })
})

describe('what each client is given', () => {
  const setup = cmsMcpClientSetup(URL_)

  it('Claude Code: the command over HTTP, and .mcp.json with the type it requires', () => {
    expect(setup.claudeCodeCommand).toBe('claude mcp add --transport http example-com https://www.example.com/api/mcp')
    expect(JSON.parse(setup.claudeCodeJson)).toEqual({ mcpServers: { 'example-com': { type: 'http', url: URL_ } } })
  })

  it('Cursor: its install link with the server’s JSON as base64, and mcp.json', () => {
    const link = new URL(setup.cursorLink)
    expect(`${link.protocol}//${link.host}${link.pathname}`).toBe('cursor://anysphere.cursor-deeplink/mcp/install')
    expect(link.searchParams.get('name')).toBe('example-com')
    // Read back as a query parameter is read: a `+` of the base64 must not turn into a space.
    expect(JSON.parse(atob(link.searchParams.get('config')!))).toEqual({ url: URL_ })
    expect(JSON.parse(setup.cursorJson)).toEqual({ mcpServers: { 'example-com': { url: URL_ } } })
  })

  it('base64 that has a + survives the query string', () => {
    // A path chosen so the base64 of the JSON contains `+` and `/`.
    const odd = 'https://example.com/api/mcp?>>>~~~'
    expect(btoa(JSON.stringify({ url: odd }))).toContain('+')
    const link = new URL(cmsMcpClientSetup(odd, 'x').cursorLink)
    expect(JSON.parse(atob(link.searchParams.get('config')!))).toEqual({ url: odd })
  })

  it('VS Code: vscode:mcp/install with the URL-encoded JSON, and .vscode/mcp.json', () => {
    expect(setup.vscodeLink.startsWith('vscode:mcp/install?')).toBe(true)
    expect(JSON.parse(decodeURIComponent(setup.vscodeLink.slice('vscode:mcp/install?'.length)))).toEqual({ name: 'example-com', type: 'http', url: URL_ })
    expect(JSON.parse(setup.vscodeJson)).toEqual({ servers: { 'example-com': { type: 'http', url: URL_ } } })
  })
})

describe('whether Claude’s and ChatGPT’s servers can reach the site', () => {
  it.each([
    ['https://www.example.com/api/mcp', true],
    ['https://example.com:443/api/mcp', true],
    ['http://example.com/api/mcp', false],
    ['https://example.com:8443/api/mcp', false],
    ['http://localhost:3000/api/mcp', false],
    ['https://foto.localhost/api/mcp', false],
    ['https://nas.local/api/mcp', false],
    ['https://127.0.0.1/api/mcp', false],
    ['https://192.168.1.20/api/mcp', false],
    ['https://10.0.0.5/api/mcp', false],
    ['https://172.20.0.2/api/mcp', false],
    ['https://172.32.0.2/api/mcp', true],
    ['https://[::1]/api/mcp', false],
    ['', false],
  ])('%s → %s', (url, reachable) => {
    expect(cmsMcpReachableFromCloud(url)).toBe(reachable)
  })
})
