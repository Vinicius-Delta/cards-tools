# The cards MCP server

Lets an agent on this computer create and edit cards projects. The app may be open or closed; while
an agent edits, an open app is view only.

## Set up

    npm install
    npm run build

The build writes `dist-electron/mcp.cjs`, a plain Node program (Node 20 or newer).

**Claude Code**: open it in this folder. `.mcp.json` already lists the `cards` server; approve it once.

**Claude desktop app**: add to `claude_desktop_config.json` (Settings > Developer > Edit config), with
the full path of this folder, then restart the app:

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

## What it may touch

- Projects in `Cards` inside Documents (set `CARDS_DIR` in the config's `env` for another folder), and
  the project the app opened last.
- It deletes cards, never a project.
- Before each change the project file is copied to `agent-backups` in the app's data folder
  (`%APPDATA%\cards` on Windows). The last 10 copies of each project are kept.

Not in this version: a picture of a card, videos, recording a web page, export.
