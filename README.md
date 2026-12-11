# Pi Clickable Paths

Turn existing local paths in [Pi](https://pi.dev) replies into terminal links. Plain paths, paths in backticks, and Markdown links work. Relative paths use the session's working directory, and references such as `src/app.ts:42:7` keep their line and column. Missing paths stay as text.

## Use with Herdr

1. Install [Herdr Open Path](https://github.com/kazimshah39/herdr-open-path) if it isn't installed.
2. From this checkout, run:

   ```sh
   npm ci
   pi install "$PWD"
   ```

3. In an open Pi session, run `/reload`, or start a new session. Click a linked path; use **Ctrl-click** if a normal click doesn't work. Herdr Open Path sends folders to Finder and files to your configured editor.

Requires Node.js 22+ and a Pi release with `registerMarkdownTransformer` (tested with Pi 1.9.1). No Pi prompt or Herdr settings changes are needed. Remove a local package with `pi remove /path/to/pi-clickable-paths`.

## What it changes

It only changes the display of finished assistant replies, including replies reopened from saved sessions. The extension doesn't change chat history or send paths anywhere. It skips code blocks, images, user text, thinking, tool output, and partial replies. Plain paths containing spaces should be in quotes or backticks. Relative paths in an old reply use its saved session folder; paths printed by a command run in a different folder may need a full path. The extension is off in SSH sessions, recognized containers, and Windows.

## Checks

```sh
npm test
python3 test/smoke-pi.py
```

The smoke test installs the package into a temporary Pi profile and reopens a fictional conversation. It checks the actual terminal links and verifies the saved reply stayed unchanged. It does not call a language model.

References: [Pi’s Markdown transformer API](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md#piregistermarkdowntransformertransformer-options), [Herdr Open Path](https://github.com/kazimshah39/herdr-open-path), and [pi-local-file-links](https://github.com/Ge-limin/pi-local-file-links) for comparison. The source was written for this package; no local references are needed to use it.
