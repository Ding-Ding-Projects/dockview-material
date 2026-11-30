# Material layer for dockview

This fork adds a Material Design 3 layer on top of the MIT dockview core, in
`packages/dockview-core/src/material/`. It is exported from `dockview-core`, so
every app that pins this fork gets it with no extra dependency.

The layer uses only the MIT core. It never imports `dockview-enterprise`, which
is proprietary and needs a paid licence; pinned tabs and keyboard routes are
this layer's own code for that reason.

## Start it

```ts
import { createMaterialDockview } from 'dockview-core';
import 'dockview-core/dist/styles/dockview.css';

const dock = createMaterialDockview(element, {
    dockview: { createComponent: (options) => new MyPanel(options) },
    createDefaultLayout: (api) => {
        api.addPanel({ id: 'log', title: 'Log', component: 'log' });
    },
    personId: currentPerson.id, // saved layout per person; omit to skip saving
});
toolbar.appendChild(dock.search.element); // tab search with the regex builder
resetButton.onclick = () => dock.resetLayout();
```

## What it gives you

| Feature | Where | Notes |
| --- | --- | --- |
| Close button with a text label | `MaterialTab` | Visible `Close` text beside the icon; accessible name `Close <title>`; 48 px tap target on touch screens. |
| Tab search with the regex builder | `TabSearchBox`, `searchTabs` | Plain search and an independent regex builder side by side: pattern, `i m s u` flags, one-click tokens, validation, bounded run (512-character pattern, 500 results). Arrow keys, Enter, Escape. |
| Named and coloured tab groups | `createNamedTabGroup`, `MATERIAL_TAB_GROUP_COLORS` | Material Design 3 colour roles; chip menu offers rename, colour, collapse, close. |
| Pinned tabs | `PinnedTabsController`, `StickyPinnedTabs` | Pinned tabs move to the front of their group and stay in view while the rest of the strip scrolls underneath; an unpinned tab cannot be dropped in front of them. Selecting a tab hidden under the pinned block scrolls it back into view; scrolling by hand is left alone. |
| Locked tabs | `LockedTabsController` | No close button, close items disabled, drops of a locked tab cancelled. |
| Context menu with shortcuts | `createMaterialTabCommands`, `createMaterialTabContextMenu` | Each row shows its `Alt+Shift+…` shortcut; the same keys work on the active tab. |
| Keyboard routes | `createMaterialNavigationCommands`, `TabShortcutController` | `Alt+Shift+Page Down/Up` next and previous tab, `Alt+Shift+G/B` next and previous group, `Alt+Shift+Arrow` move the tab to the group in that direction, `Alt+Shift+N` new group. Every drag has a menu and a keyboard equivalent. |
| Theme | `themeMaterial`, `themeMaterialDark`, `material.scss` | Reads `--md-sys-color-*` from the app's token sheet, falls back to the baseline palettes, follows the system dark mode or `data-theme`, and drops motion under `prefers-reduced-motion`. |
| Saved layouts | `MaterialLayoutStore` | Per person, with pinned and locked state; broken or missing saves fall back to the default layout; `resetLayout()`. |
| Labels in three modes | `locale`, `MATERIAL_LABELS` | `en` (default), `yue` for Cantonese, `en-yue` for both side by side, across tabs, menu, keyboard routes and search. Shortcut text such as `Alt+Shift+W` stays as printed on the keys. `tabLabels`, `searchLabels` and `commandLabels` override single entries. |
| Phone collapse | `CompactModeController` | Below 600 px every panel folds into one group and the wide layout is set aside; widening puts it back. The saved layout is always the wide one. |

## Try it

Build the packages, then open `index.html` over HTTP. Add `?locale=yue` or `?locale=en-yue` for the other label modes, and `?tabs=10` for filler tabs so the strip scrolls.

## Known gaps

- The regex builder covers patterns, flags, tokens, validation and bounded
  runs. It is not a complete pattern workbench.
- The label mode is chosen when the dock is created; switching language
  live needs a new dock.
- The earlier note that dockview's overflow button covers the last visible
  tab did not reproduce on 2026-11-24: with 13 tabs scrolled to the end, the
  last tab's right edge and the button's left edge measured the same pixel at
  800 px (466) and at 375 px (321).
