# The cards MCP server

Lets an agent on this computer create and edit cards projects and render them to video. The app may
be open or closed; while an agent edits, an open app is view only.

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

## Previews

`preview_cards` draws up to 8 cards, `"opening"` and `"closing"` with the app itself, which may be
closed, and returns each picture with what does not fit: on a card, the fields whose text is cut
(title, body, tagline, list items, header and footer). The words of the opening and closing get
smaller to stay in the frame and clear of the cards; they are listed when even the smallest size
ends in "…", and so is a header that does not fit. Chips and names on charts can be shortened without being
listed, and the captions under cards are not drawn.

A card may also come with `warnings`, which the app shows too, under "Before you export": words with
low contrast against what is behind them (`ratio`, and what it `needs`) or too small to read on a
phone (`pt`, an estimate). They block nothing. Collectible cards are not checked.

## Cards of their own

- `{"type": "poster"}`: a giant headline on a flat color, a picture standing on a band of a second
  color and one line in the band. `data`: `title` (`\n` breaks a line), `lettering` (`condensed`,
  `chunky`, `handwritten`), `tag`, `bottomLine`, `topColor` and `bottomColor` (A to E). Put the
  picture on it with `add_image`; a transparent png reads best. It has its own place and never covers
  the headline.
- `{"type": "full-image", "data": {"clean": true}}`: the picture as it is, with no shade, words or
  card number over it.
- `{"type": "grid", "data": {"cells": [id, id]}}`: 2 to 9 other cards side by side, following their
  edits. `gap` is a color A to E, or `""` for dark.
- `update_project` with `colorsFrom: "assets/<picture>"` takes the five theme colors from a picture
  of the project, and answers with them and with the ones there were.

## Pictures

- `add_image` puts a picture on a card. `field: "image2"` adds a second one to a card with an image
  block, and `data.imageLayout` says how the two share it: `auto`, `stacked`, `side`, or `side-top`
  and `side-left`, which also put the headline of a wide card over the pictures or at their left.
  With `auto`, wide pictures stack on a portrait card and sit side by side under the headline on a
  wide one; tall pictures sit side by side.

## Videos and export

- `import_pptx` makes cards from a .pptx file: per slide an editable card or a picture of the slide
  (charts, tables and drawings by themselves), with `mode` for all, `slides` for single ones and
  `replace` to put them in place of the cards there are.
- `import_pdf` does the same with the pages of a PDF (the first 100); scanned pages stay pictures.
- `add_video` puts an mp4, m4v, mov or webm (up to 500 MB) on a full-image card, converting one the
  app cannot play. `from` and `to` play only that part; `screen` is auto, fill or fit. Each later
  change of the project keeps a full copy of it in `agent-backups`, video included.
- `export_video` renders a new MP4 into the working folder with the app itself, which may be closed,
  in the project's format: 9:16, 16:9 or 4:5.
  It never replaces a file. A render takes minutes: while the answer says "rendering", the agent calls
  it again with the same project. One render at a time, and it stops if the agent's program closes.
- `export_images` makes the pictures of a 4:5 project (an Instagram carousel), 1080 x 1350, in a new
  folder of the working folder: opening, one per card with the card filling it, and closing; a before
  and after makes two.
- Both use what `npm install` brought: if ffmpeg is missing, `npm rebuild ffmpeg-static`; if Electron
  is, `npm install` again.

Not in this version: recording a web page, GIF, web page and PNG export (except the 4:5 pictures).
