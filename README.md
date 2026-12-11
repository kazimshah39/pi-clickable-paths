# Pi Clickable Paths

[![CI](https://github.com/kazimshah39/pi-clickable-paths/actions/workflows/ci.yml/badge.svg)](https://github.com/kazimshah39/pi-clickable-paths/actions/workflows/ci.yml) [![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Open local files and folders straight from [Pi](https://pi.dev) replies. Plain paths, paths in backticks, and Markdown links work. For example, `src/app.ts:42:7` links to line 42, column 7. Missing paths stay as text.

## Install

Requires **Pi 1.9.1 or later** and **Node.js 22.19 or later**. On macOS with Herdr, install [Herdr Open Path](https://github.com/kazimshah39/herdr-open-path) to route the links to Finder and your editor:

```sh
herdr plugin install kazimshah39/herdr-open-path
```

Install the extension from [npm](https://www.npmjs.com/package/pi-clickable-paths):

```sh
pi install npm:pi-clickable-paths
```

Or install the tagged release directly from GitHub:

```sh
pi install git:github.com/kazimshah39/pi-clickable-paths@v0.1.0
```

Use just one source. If you previously installed the extension from a local checkout, use `pi list` to find that entry and `pi remove <source>` to remove it before installing the release.

Run `/reload` in an open Pi session or start a new one. Click a linked path in a finished reply; use **Ctrl-click** if a normal click doesn't work. With Herdr Open Path, folders open in Finder and files open in Zed by default or [VS Code if configured](https://github.com/kazimshah39/herdr-open-path#configuration). Outside Herdr, file-link behavior depends on your terminal. No prompt changes are needed.

## What it changes

It only changes the display of finished assistant replies, including replies reopened from saved sessions. The extension doesn't change chat history or send paths anywhere. It skips code blocks, images, user text, thinking, tool output, and partial replies. Plain paths containing spaces should be in quotes or backticks. Relative paths in an old reply use its saved session folder; paths printed by a command run in a different folder may need a full path. The extension is off in SSH sessions, recognized containers, and Windows.

## Development

```sh
npm ci
npm test
python3 test/smoke-pi.py
```

The smoke test installs the package into a temporary Pi profile and reopens a fictional conversation. It checks the actual terminal links and verifies the saved reply stayed unchanged, without calling a model. Set `PI_TEST_SOURCE` to test a public npm or GitHub install instead of the checkout.

See the [changelog](CHANGELOG.md) and report problems in [GitHub Issues](https://github.com/kazimshah39/pi-clickable-paths/issues).

References: [Pi’s Markdown transformer API](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md#piregistermarkdowntransformertransformer-options), [Herdr Open Path](https://github.com/kazimshah39/herdr-open-path), and [pi-local-file-links](https://github.com/Ge-limin/pi-local-file-links) for comparison. The source was written for this package; no local references are needed to use it.
