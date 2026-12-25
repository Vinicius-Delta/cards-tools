# The cards MCP server

Lets an agent on this computer create and edit cards projects. The app may be open or closed; while
an agent edits, an open app is view only.

## Set up

    npm install
    npm run build

The build writes `dist-electron/mcp.cjs`, a plain Node program (Node 20 or newer). Any agent that
supports local (stdio) MCP servers can use it. In the app, **Agents** in the top bar has the text to
copy for it, with the full path filled in: a prompt for the agent, a config file entry or a command.

**Claude Code**: open it in this folder. `.mcp.json` already lists the `cards` server; approve it once.

**By hand**, in an agent's MCP config file (Claude desktop app: `claude_desktop_config.json`, from
Settings > Developer > Edit config), with the full path of this folder, then restart the agent:

```json
{
  "mcpServers": {
    "cards": {
      "command": "node",
      "args": ["C:\\full\\path\\to\\cards-tools\\dist-electron\\mcp.cjs"]
    }
  }
}
```

## Connected

While an agent's server is running, the app's **Agents** button turns green and shows the agent's
name; it turns orange while the agent edits the open project.

## What it may touch

- Projects in `Cards` inside Documents, or in the folder chosen under **Agents** in the app
  (`CARDS_DIR` in the config's `env` overrides both), and the project the app opened last. Changing
  the folder moves nothing.
- It deletes cards, never a project.
- Before each change the project file is copied to `agent-backups` in the app's data folder
  (`%APPDATA%\cards` on Windows). The last 10 copies of each project are kept.

Not in this version: a picture of a card, videos, recording a web page, export.
