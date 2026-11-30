# About this fork

This repository is a public fork of [mathuo/dockview](https://github.com/mathuo/dockview), whose core is published under the MIT licence. Licences and all upstream notices are kept unchanged. `packages/dockview-enterprise` is proprietary upstream software under its own licence: this fork neither changes, uses nor ships it.

## Staying in sync

The `upstream` remote points at `https://github.com/mathuo/dockview.git`. Upstream changes are fetched from `upstream` and merged into this fork; its own work lives on `material`.

## Tab features

The tab and workspace features are built into this fork as the material layer in `packages/dockview-core/src/material/`, exported from `dockview-core` and started with `createMaterialDockview`, so apps consume them instead of re-making them:

- Close buttons on tabs, with text labels.
- Tab search, with an independent regex builder beside it.
- Named and coloured tab groups.
- Pinned and locked tabs; pinned tabs stay in view while the strip scrolls.
- Labels in English, Cantonese or both side by side.
- Tab context menus with keyboard shortcuts.
- A Material Design 3 theme from `--md-sys-color-*` tokens, light and dark, with reduced motion.
- Saved layouts per person, with a reset.
- Keyboard routes between tabs and groups.
- Folding to a single group on phone widths.

The layer uses only the MIT core and never `dockview-enterprise`, which is paid, proprietary software. How to start it and the known gaps are in `examples/material-demo/README.md`.
