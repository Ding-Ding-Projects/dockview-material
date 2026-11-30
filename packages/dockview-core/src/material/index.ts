import type { DockviewApi } from '../api/component.api';
import { createDockview } from '../api/entryPoints';
import type { DockviewComponentOptions } from '../dockview/options';
import type { DockviewTheme } from '../dockview/theme';
import { CompositeDisposable, type IDisposable } from '../lifecycle';
import { CompactModeController, revealActiveTabs } from './compactMode';
import { MaterialLayoutStore, type LayoutStorage } from './layoutStore';
import { LockedTabsController } from './lockedTabs';
import { PinnedTabsController } from './pinnedTabs';
import { MaterialTab, type MaterialTabLabels } from './materialTab';
import {
    type TabCommand,
    TabShortcutController,
    createMaterialNavigationCommands,
    createMaterialTabCommands,
    createMaterialTabContextMenu,
} from './tabCommands';
import { MATERIAL_TAB_GROUP_COLORS } from './tabGroupPalette';
import { TabSearchBox, type TabSearchBoxLabels } from './tabSearchBox';
import { getMaterialLabels, type MaterialLocale } from './locales';
import { StickyPinnedTabs } from './stickyPinnedTabs';
import type { TabCommandLabels } from './tabCommands';

export * from './compactMode';
export * from './layoutStore';
export * from './lockedTabs';
export * from './materialTab';
export * from './pinnedTabs';
export * from './tabCommands';
export * from './locales';
export * from './stickyPinnedTabs';
export * from './tabGroupPalette';
export * from './tabSearch';
export * from './tabSearchBox';

/** Material Design 3 theme. It pairs with the light theme class for core variables
 * and follows the operating system's dark mode on its own. */
export const themeMaterial: DockviewTheme = {
    name: 'material',
    className: 'dockview-theme-light dockview-theme-material',
    gap: 8,
    dndTabIndicator: 'fill',
    tabGroupIndicator: 'none',
    edgeGroupCollapsedSize: 48,
};

export const themeMaterialDark: DockviewTheme = {
    ...themeMaterial,
    name: 'material-dark',
    className:
        'dockview-theme-light dockview-theme-material dockview-theme-material-dark',
    colorScheme: 'dark',
};

/** Tab component name the preset registers for the material tab. */
export const MATERIAL_TAB_COMPONENT = 'material-tab';

export interface MaterialDockviewOptions {
    /** Everything dockview itself accepts. Material defaults fill the gaps. */
    dockview: DockviewComponentOptions;
    /** Who the saved layout belongs to. Omit to skip saving. */
    personId?: string;
    /** Builds the default layout, used first and after Reset layout. */
    createDefaultLayout: (api: DockviewApi) => void;
    storage?: LayoutStorage;
    /** phone breakpoint in CSS pixels. Default 600; `false` turns it off. */
    compactBreakpoint?: number | false;
    /**
     * Ready-made label set: `en` (default), `yue` for Cantonese, or `en-yue`
     * for both side by side. `tabLabels`, `searchLabels` and `commandLabels`
     * override single entries on top of it.
     */
    locale?: MaterialLocale;
    tabLabels?: Partial<MaterialTabLabels>;
    searchLabels?: Partial<TabSearchBoxLabels>;
    commandLabels?: Partial<TabCommandLabels>;
    /** Replace or extend the tab commands. */
    commands?: (defaults: TabCommand[]) => TabCommand[];
}

export interface MaterialDockview extends IDisposable {
    readonly api: DockviewApi;
    readonly locks: LockedTabsController;
    readonly pins: PinnedTabsController;
    readonly commands: readonly TabCommand[];
    readonly search: TabSearchBox;
    readonly layouts: MaterialLayoutStore | undefined;
    readonly compact: CompactModeController | undefined;
    /** Throw away the saved layout and rebuild the default one. */
    resetLayout(): void;
}

/**
 * Create a dockview with every material tab feature switched on: tabs with
 * text close buttons, tab search with the regex builder, named coloured tab
 * groups, pinned and locked tabs, context menus with shortcuts, the Material Design 3
 * theme, saved layouts with reset, keyboard routes, and Phone collapse.
 *
 * The search box is returned unmounted; place `search.element` where the
 * app wants it (a toolbar, a dialog, a side sheet).
 */
export function createMaterialDockview(
    element: HTMLElement,
    options: MaterialDockviewOptions
): MaterialDockview {
    const disposables = new CompositeDisposable();
    let locks: LockedTabsController | undefined;
    let pins: PinnedTabsController | undefined;
    const labels = getMaterialLabels(options.locale);
    const tabLabels = { ...labels.tab, ...options.tabLabels };
    const searchLabels = { ...labels.search, ...options.searchLabels };
    const commandLabels = {
        ...labels.commands,
        ...options.commandLabels,
        moveTo: { ...labels.commands.moveTo, ...options.commandLabels?.moveTo },
    };
    const commands = (options.commands ?? ((d) => d))([
        ...createMaterialTabCommands(commandLabels),
        ...createMaterialNavigationCommands(commandLabels),
    ]);
    const userCreateTab = options.dockview.createTabComponent;

    const api = createDockview(element, {
        theme: themeMaterial,
        tabGroupColors: [...MATERIAL_TAB_GROUP_COLORS],
        overflow: { mode: 'dropdown' },
        ...options.dockview,
        // dockview only asks the tab factory when a tab component name is
        // set, so name the material tab as the default.
        defaultTabComponent:
            options.dockview.defaultTabComponent ?? MATERIAL_TAB_COMPONENT,
        createTabComponent: (create) =>
            (create.name === MATERIAL_TAB_COMPONENT
                ? undefined
                : userCreateTab?.(create)) ??
            new MaterialTab({ labels: tabLabels, locks, pins }),
        getTabContextMenuItems:
            options.dockview.getTabContextMenuItems ??
            ((params) =>
                createMaterialTabContextMenu(commands, locks, pins)(params)),
        getTabGroupChipContextMenuItems:
            options.dockview.getTabGroupChipContextMenuItems ??
            (() => ['rename', 'colorPicker', 'collapse', 'separator', 'close']),
    });

    locks = new LockedTabsController(api);
    pins = new PinnedTabsController(api);
    disposables.addDisposables(locks, pins);
    disposables.addDisposables(
        new TabShortcutController(element, api, commands, locks, pins),
        new StickyPinnedTabs(element, api, pins)
    );

    const compact =
        options.compactBreakpoint === false
            ? undefined
            : new CompactModeController({
                  api,
                  element,
                  breakpoint: options.compactBreakpoint ?? 600,
              });
    if (compact) disposables.addDisposables(compact);

    const layouts = options.personId
        ? new MaterialLayoutStore({
              api,
              personId: options.personId,
              createDefaultLayout: options.createDefaultLayout,
              storage: options.storage,
              locks,
              pins,
              resolveLayout: (current) => compact?.wideLayout ?? current,
          })
        : undefined;
    // Give the dock its real size before any layout is built, so the default
    // split proportions are worked out against the real width, not zero.
    if (element.clientWidth > 0 && element.clientHeight > 0) {
        api.layout(element.clientWidth, element.clientHeight);
    }
    if (layouts) {
        disposables.addDisposables(layouts);
        layouts.restore();
    } else {
        options.createDefaultLayout(api);
    }

    revealActiveTabs(api);
    disposables.addDisposables(
        api.onDidLayoutFromJSON(() => revealActiveTabs(api))
    );

    // Fold for a narrow screen only after the starting layout exists, so the
    // wide layout that is set aside is the real one.
    compact?.refresh();

    const search = new TabSearchBox({ api, labels: searchLabels });
    disposables.addDisposables(search);

    const controller = locks;
    const pinController = pins;
    return {
        api,
        locks: controller,
        pins: pinController,
        commands,
        search,
        layouts,
        compact,
        resetLayout: () => {
            if (layouts) {
                layouts.reset();
            } else {
                controller.fromJSON([]);
                pinController.fromJSON([]);
                api.clear();
                options.createDefaultLayout(api);
            }
        },
        dispose: () => {
            disposables.dispose();
            api.dispose();
        },
    };
}
