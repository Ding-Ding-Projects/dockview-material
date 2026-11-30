import { DockviewApi } from '../../api/component.api';
import { IContentRenderer } from '../../dockview/types';
import { ContextMenuItemConfig } from '../../dockview/options';
import {
    LayoutStorage,
    MaterialDockview,
    createMaterialDockview,
    createNamedTabGroup,
    createMaterialTabContextMenu,
    createTabSearchState,
    searchTabs,
    validatePattern,
    MAX_PATTERN_LENGTH,
    themeMaterial,
    MATERIAL_LABELS,
    StickyPinnedTabs,
    STICKY_TAB_CLASS,
} from '../../material';

class TestPanel implements IContentRenderer {
    element = document.createElement('div');
    init(): void {}
    layout(): void {}
    dispose(): void {}
}

class MemoryStorage implements LayoutStorage {
    readonly data = new Map<string, string>();
    getItem(key: string): string | null {
        return this.data.get(key) ?? null;
    }
    setItem(key: string, value: string): void {
        this.data.set(key, value);
    }
    removeItem(key: string): void {
        this.data.delete(key);
    }
}

function defaultLayout(api: DockviewApi): void {
    api.addPanel({ id: 'a', title: 'Alpha log', component: 'default' });
    api.addPanel({ id: 'b', title: 'Beta notes', component: 'default' });
    api.addPanel({
        id: 'c',
        title: 'Gamma chart',
        component: 'default',
        position: { referencePanel: 'a', direction: 'right' },
    });
}

function create(
    extra: {
        storage?: LayoutStorage;
        personId?: string;
        locale?: 'en' | 'yue' | 'en-yue';
    } = {}
): {
    dock: MaterialDockview;
    container: HTMLElement;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const dock = createMaterialDockview(container, {
        dockview: { createComponent: () => new TestPanel() },
        createDefaultLayout: defaultLayout,
        compactBreakpoint: 600,
        ...extra,
    });
    dock.api.layout(1200, 800);
    return { dock, container };
}

function tabElement(container: HTMLElement, title: string): HTMLElement {
    const tabs = Array.from(
        container.querySelectorAll<HTMLElement>('.dv-material-tab')
    );
    const found = tabs.find(
        (t) => t.querySelector('.dv-material-tab-title')?.textContent === title
    );
    if (!found) throw new Error(`no tab ${title}`);
    return found;
}

describe('material tab search engine', () => {
    const items = [
        { id: 'a', title: 'Alpha log' },
        { id: 'b', title: 'Beta notes', context: 'Research' },
        { id: 'c', title: 'Log 2026' },
    ];

    test('plain search is case-insensitive and marks the match', () => {
        const result = searchTabs(
            items,
            createTabSearchState({ query: 'LOG' })
        );
        expect(result.map((m) => m.id)).toEqual(['a', 'c']);
        expect(result[0].range).toEqual([6, 9]);
    });

    test('plain search also matches the context text', () => {
        const result = searchTabs(
            items,
            createTabSearchState({ query: 'research' })
        );
        expect(result.map((m) => m.id)).toEqual(['b']);
        expect(result[0].range).toBeUndefined();
    });

    test('regex mode uses the pattern and flags, not the query', () => {
        const state = createTabSearchState({
            mode: 'regex',
            query: 'zzz',
            pattern: '^log \\d+$',
            flags: ['i'],
        });
        expect(searchTabs(items, state).map((m) => m.id)).toEqual(['c']);
        const caseSensitive = { ...state, flags: [] };
        expect(searchTabs(items, caseSensitive)).toEqual([]);
    });

    test('an invalid pattern matches nothing and says why', () => {
        const state = createTabSearchState({ mode: 'regex', pattern: '(' });
        expect(searchTabs(items, state)).toEqual([]);
        const v = validatePattern('(', []);
        expect(v.ok).toBe(false);
    });

    test('an over-long pattern is refused before it runs', () => {
        const v = validatePattern('a'.repeat(MAX_PATTERN_LENGTH + 1), []);
        expect(v).toMatchObject({ ok: false, reason: 'too-long' });
    });

    test('stateful flags are dropped', () => {
        expect(
            createTabSearchState({ flags: ['g', 'y', 'i'] as never }).flags
        ).toEqual(['i']);
    });
});

describe('createMaterialDockview', () => {
    let dock: MaterialDockview;
    let container: HTMLElement;

    afterEach(() => {
        dock?.dispose();
        container?.remove();
    });

    test('uses the material theme and material tabs', () => {
        ({ dock, container } = create());
        expect(themeMaterial.className).toContain('dockview-theme-material');
        expect(
            container.querySelector('.dockview-theme-material')
        ).not.toBeNull();
        expect(container.querySelectorAll('.dv-material-tab').length).toBe(3);
    });

    test('close buttons show text and close the panel', () => {
        ({ dock, container } = create());
        const tab = tabElement(container, 'Beta notes');
        const close = tab.querySelector<HTMLButtonElement>(
            '.dv-material-tab-close'
        )!;
        expect(close.textContent).toBe('Close');
        expect(close.getAttribute('aria-label')).toBe('Close Beta notes');
        close.click();
        expect(dock.api.getPanel('b')).toBeUndefined();
    });

    test('a locked tab hides close, refuses closing and is unlockable', () => {
        ({ dock, container } = create());
        dock.locks.setLocked('a', true);
        const tab = tabElement(container, 'Alpha log');
        expect(
            tab.querySelector<HTMLElement>('.dv-material-tab-close')!.hidden
        ).toBe(true);
        expect(
            tab.querySelector<HTMLElement>('.dv-material-tab-lock')!.hidden
        ).toBe(false);
        expect(dock.locks.closePanel('a')).toBe(false);
        expect(dock.api.getPanel('a')).toBeDefined();

        const close = dock.commands.find((c) => c.id === 'close')!;
        const ctx = {
            api: dock.api,
            panel: dock.api.getPanel('a')!,
            locks: dock.locks,
        };
        expect(close.enabled(ctx)).toBe(false);

        dock.locks.setLocked('a', false);
        expect(close.enabled(ctx)).toBe(true);
        close.run(ctx);
        expect(dock.api.getPanel('a')).toBeUndefined();
    });

    test('pin command pins the tab and shows the pin badge', () => {
        ({ dock, container } = create());
        const pin = dock.commands.find((c) => c.id === 'pin')!;
        const panel = dock.api.getPanel('b')!;
        pin.run({ api: dock.api, panel, locks: dock.locks, pins: dock.pins });
        expect(dock.pins.isPinned('b')).toBe(true);
        // A pinned tab moves to the front of its group.
        expect(panel.group.panels[0].id).toBe('b');
        expect(
            tabElement(container, 'Beta notes').querySelector<HTMLElement>(
                '.dv-material-tab-pin'
            )!.hidden
        ).toBe(false);
    });

    test('unpinning puts the tab after the remaining pinned tabs', () => {
        ({ dock, container } = create());
        dock.pins.setPinned('b', true);
        dock.pins.setPinned('a', true);
        const group = dock.api.getPanel('a')!.group;
        expect(group.panels.map((p) => p.id)).toEqual(['b', 'a']);
        dock.pins.setPinned('b', false);
        expect(group.panels.map((p) => p.id)).toEqual(['a', 'b']);
    });

    test('move commands are the keyboard and menu route for a drag', () => {
        ({ dock, container } = create());
        // jsdom has no layout; place the two groups side by side.
        const leftGroup = dock.api.getPanel('a')!.group;
        const rightGroup = dock.api.getPanel('c')!.group;
        const rect = (x: number) =>
            ({
                left: x,
                top: 0,
                width: 600,
                height: 800,
                right: x + 600,
                bottom: 800,
                x,
                y: 0,
                toJSON: () => ({}),
            }) as DOMRect;
        leftGroup.element.getBoundingClientRect = () => rect(0);
        rightGroup.element.getBoundingClientRect = () => rect(600);
        const panel = dock.api.getPanel('b')!;
        const ctx = { api: dock.api, panel, locks: dock.locks };
        const right = dock.commands.find((c) => c.id === 'moveToRight')!;
        expect(right.enabled(ctx)).toBe(true);
        right.run(ctx);
        expect(dock.api.getPanel('b')!.group).toBe(
            dock.api.getPanel('c')!.group
        );

        const split = dock.commands.find((c) => c.id === 'splitRight')!;
        split.run({
            api: dock.api,
            panel: dock.api.getPanel('b')!,
            locks: dock.locks,
        });
        expect(dock.api.groups.length).toBe(3);
    });

    test('keyboard shortcut runs a command on the active panel', () => {
        ({ dock, container } = create());
        dock.api.getPanel('b')!.api.setActive();
        container.dispatchEvent(
            new KeyboardEvent('keydown', {
                key: 'P',
                altKey: true,
                shiftKey: true,
                bubbles: true,
            })
        );
        expect(dock.pins.isPinned('b')).toBe(true);
    });

    test('the context menu shows every command with its shortcut', () => {
        ({ dock, container } = create());
        const menu = createMaterialTabContextMenu(
            dock.commands,
            dock.locks,
            dock.pins
        );
        const items = menu({
            api: dock.api,
            panel: dock.api.getPanel('a')!,
            group: dock.api.getPanel('a')!.group,
            event: new MouseEvent('contextmenu'),
        });
        const configs = items.filter(
            (i): i is ContextMenuItemConfig => typeof i === 'object'
        );
        expect(configs.length).toBe(
            dock.commands.filter((c) => !c.keyboardOnly).length
        );
        const close = configs.find((c) => c.label === 'Close')!;
        expect(close.shortcut).toBe('Alt+Shift+W');
        expect(items).toContain('separator');
        for (const c of dock.commands) {
            if (c.shortcut) expect(c.shortcut.display).toMatch(/^Alt\+Shift\+/);
        }
    });

    test('right-clicking a tab opens a working menu with shortcuts', () => {
        ({ dock, container } = create());
        const tab = tabElement(container, 'Beta notes');
        tab.dispatchEvent(
            new MouseEvent('contextmenu', {
                bubbles: true,
                cancelable: true,
                clientX: 10,
                clientY: 10,
            })
        );
        const menu = document.querySelector('.dv-context-menu');
        expect(menu).not.toBeNull();
        const rows = Array.from(
            menu!.querySelectorAll<HTMLElement>('.dv-context-menu-item')
        );
        const closeRow = rows.find(
            (r) =>
                r.querySelector('.dv-context-menu-item-label')?.textContent ===
                'Close'
        )!;
        expect(
            closeRow.querySelector('.dv-context-menu-item-shortcut')
                ?.textContent
        ).toBe('Alt+Shift+W');
        closeRow.click();
        expect(dock.api.getPanel('b')).toBeUndefined();
        expect(document.querySelector('.dv-context-menu')).toBeNull();
    });

    test('keyboard routes step through tabs and groups', () => {
        ({ dock, container } = create());
        dock.api.getPanel('a')!.api.setActive();
        const key = (k: string) =>
            container.dispatchEvent(
                new KeyboardEvent('keydown', {
                    key: k,
                    altKey: true,
                    shiftKey: true,
                    bubbles: true,
                })
            );
        key('PageDown');
        expect(dock.api.activePanel?.id).toBe('b');
        key('PageDown');
        expect(dock.api.activePanel?.id).toBe('a');
        key('PageUp');
        expect(dock.api.activePanel?.id).toBe('b');
        key('G');
        expect(dock.api.activePanel?.id).toBe('c');
        key('B');
        expect(dock.api.activePanel?.group).toBe(dock.api.getPanel('a')!.group);
    });

    test('named coloured tab groups', () => {
        ({ dock, container } = create());
        const group = createNamedTabGroup({
            api: dock.api,
            panelIds: ['a', 'b'],
            name: 'Research',
            color: 'tertiary',
        });
        expect(group?.label).toBe('Research');
        expect(group?.color).toBe('tertiary');
        expect(
            createNamedTabGroup({
                api: dock.api,
                panelIds: ['a', 'c'],
                name: 'Split',
            })
        ).toBeUndefined();
    });

    test('tab search box finds and opens a tab, regex state stays independent', () => {
        ({ dock, container } = create());
        dock.search.setState({ query: 'chart' });
        expect(dock.search.matches.map((m) => m.id)).toEqual(['c']);
        dock.search.setState({ mode: 'regex', pattern: '^(Alpha|Beta)' });
        expect(dock.search.matches.map((m) => m.id)).toEqual(['a', 'b']);
        expect(dock.search.state.query).toBe('chart');
        dock.search.setState({ mode: 'plain' });
        expect(dock.search.state.pattern).toBe('^(Alpha|Beta)');
        dock.search.open('a');
        expect(dock.api.activePanel?.id).toBe('a');
    });

    test('saved layout per person, restored, then reset to default', () => {
        const storage = new MemoryStorage();
        ({ dock, container } = create({ storage, personId: 'alex' }));
        dock.api.getPanel('b')!.api.close();
        dock.locks.setLocked('a', true);
        dock.pins.setPinned('c', true);
        dock.layouts!.save();
        dock.dispose();
        container.remove();

        ({ dock, container } = create({ storage, personId: 'alex' }));
        expect(dock.api.getPanel('b')).toBeUndefined();
        expect(dock.locks.isLocked('a')).toBe(true);
        expect(dock.pins.isPinned('c')).toBe(true);

        dock.resetLayout();
        expect(dock.api.panels.map((p) => p.id).sort()).toEqual([
            'a',
            'b',
            'c',
        ]);
        expect(dock.locks.isLocked('a')).toBe(false);
        expect(dock.pins.isPinned('c')).toBe(false);
    });

    test('layouts are kept per person', () => {
        const storage = new MemoryStorage();
        ({ dock, container } = create({ storage, personId: 'one' }));
        dock.api.getPanel('b')!.api.close();
        dock.layouts!.save();
        dock.dispose();
        container.remove();
        ({ dock, container } = create({ storage, personId: 'two' }));
        expect(dock.api.panels.length).toBe(3);
    });

    test('a locked tab cannot be dropped elsewhere', () => {
        ({ dock, container } = create());
        dock.locks.setLocked('a', true);
        const move = dock.commands.find((c) => c.id === 'splitRight')!;
        expect(
            move.enabled({
                api: dock.api,
                panel: dock.api.getPanel('a')!,
                locks: dock.locks,
                pins: dock.pins,
            })
        ).toBe(false);
    });

    test('a broken saved layout falls back to the default', () => {
        const storage = new MemoryStorage();
        storage.setItem(
            'dockview-material-layout:alex',
            JSON.stringify({
                version: 1,
                layout: { grid: 'nonsense' },
                locked: [],
            })
        );
        ({ dock, container } = create({ storage, personId: 'alex' }));
        expect(dock.api.panels.length).toBe(3);
    });

    test('Phone collapse puts every panel in one group and restores', () => {
        ({ dock, container } = create());
        expect(dock.api.groups.length).toBe(2);
        dock.compact!.update(400);
        expect(dock.compact!.isCompact).toBe(true);
        expect(new Set(dock.api.panels.map((p) => p.group.id)).size).toBe(1);
        expect(dock.api.panels.length).toBe(3);
        dock.compact!.update(1200);
        expect(dock.compact!.isCompact).toBe(false);
        expect(dock.api.groups.length).toBe(2);
    });

    test('a narrow start folds at once, with or without a saved layout', () => {
        const storage = new MemoryStorage();
        const narrow = () => {
            const host = document.createElement('div');
            Object.defineProperty(host, 'clientWidth', { value: 360 });
            Object.defineProperty(host, 'clientHeight', { value: 700 });
            document.body.appendChild(host);
            const d = createMaterialDockview(host, {
                dockview: { createComponent: () => new TestPanel() },
                createDefaultLayout: defaultLayout,
                personId: 'narrow',
                storage,
            });
            return { d, host };
        };
        let run = narrow();
        expect(run.d.compact!.isCompact).toBe(true);
        expect(run.d.api.groups.length).toBe(1);
        run.d.layouts!.save();
        run.d.dispose();
        run.host.remove();
        // The saved layout is the wide one, and a narrow start folds it again.
        const saved = JSON.parse(
            storage.getItem('dockview-material-layout:narrow')!
        );
        expect(Object.keys(saved.layout.panels).length).toBe(3);
        run = narrow();
        expect(run.d.compact!.isCompact).toBe(true);
        expect(run.d.api.panels.length).toBe(3);
        run.d.dispose();
        run.host.remove();
    });

    test('compact mode keeps the wide layout for saving', () => {
        const storage = new MemoryStorage();
        ({ dock, container } = create({ storage, personId: 'p' }));
        dock.compact!.update(400);
        dock.layouts!.save();
        const saved = JSON.parse(
            storage.getItem('dockview-material-layout:p')!
        );
        dock.dispose();
        container.remove();
        ({ dock, container } = create({ storage, personId: 'p' }));
        expect(dock.api.groups.length).toBe(2);
        expect(saved.version).toBe(1);
    });

    test('Cantonese labels reach tabs, menu, keyboard routes and search', () => {
        ({ dock, container } = create({ locale: 'yue' }));
        const tab = tabElement(container, 'Alpha log');
        expect(
            tab.querySelector('.dv-material-tab-close-text')!.textContent
        ).toBe('關閉');
        expect(
            tab
                .querySelector('.dv-material-tab-close')!
                .getAttribute('aria-label')
        ).toBe('關閉 Alpha log');
        const ctx = {
            api: dock.api,
            panel: dock.api.getPanel('a')!,
            locks: dock.locks,
            pins: dock.pins,
        };
        const label = (id: string) =>
            dock.commands.find((c) => c.id === id)!.label(ctx);
        expect(label('close')).toBe('關閉');
        expect(label('moveToRight')).toBe('搬去右邊嘅組');
        expect(label('nextGroup')).toBe('下一組');
        // Shortcut text names keys on the keyboard and is never translated.
        expect(
            dock.commands.find((c) => c.id === 'close')!.shortcut!.display
        ).toBe('Alt+Shift+W');
        expect(
            dock.search.element.querySelector('input')!.getAttribute(
                'aria-label'
            )
        ).toBe('搜尋分頁');
    });

    test('bilingual labels show English then Cantonese', () => {
        ({ dock, container } = create({ locale: 'en-yue' }));
        const ctx = {
            api: dock.api,
            panel: dock.api.getPanel('a')!,
            locks: dock.locks,
            pins: dock.pins,
        };
        expect(
            dock.commands.find((c) => c.id === 'lock')!.label(ctx)
        ).toBe('Lock 鎖定');
        const both = MATERIAL_LABELS['en-yue'];
        expect(both.tab.closeTab('Log')).toBe('Close Log 關閉 Log');
        expect(both.search.results(3)).toBe('3 tabs 3 個分頁');
        // Identical text is not doubled.
        expect(both.search.flagNames.u).toBe('Unicode');
    });

    test('every label set has every key the English set has', () => {
        const keys = (o: object, prefix = ''): string[] =>
            Object.entries(o).flatMap(([k, v]) =>
                v && typeof v === 'object'
                    ? keys(v, `${prefix}${k}.`)
                    : [`${prefix}${k}`]
            );
        const english = keys(MATERIAL_LABELS.en).sort();
        expect(keys(MATERIAL_LABELS.yue).sort()).toEqual(english);
        expect(keys(MATERIAL_LABELS['en-yue']).sort()).toEqual(english);
    });

    test('pinned tabs stick to the front of a scrolling strip', () => {
        ({ dock, container } = create());
        dock.pins.setPinned('a', true);
        dock.pins.setPinned('b', true);
        const strip = tabElement(container, 'Alpha log').closest(
            '.dv-tabs-container'
        ) as HTMLElement;
        const tabs = Array.from(strip.children) as HTMLElement[];
        tabs.forEach((t) =>
            Object.defineProperty(t, 'offsetWidth', { value: 100 })
        );
        const sticky = new StickyPinnedTabs(container, dock.api, dock.pins);
        expect(sticky.update()).toContain(200);
        expect(tabs[0].classList.contains(STICKY_TAB_CLASS)).toBe(true);
        expect(tabs[0].style.left).toBe('0px');
        expect(tabs[1].style.left).toBe('100px');

        dock.pins.setPinned('b', false);
        sticky.update();
        const b = tabElement(container, 'Beta notes').closest(
            '.dv-tab'
        ) as HTMLElement;
        expect(b.classList.contains(STICKY_TAB_CLASS)).toBe(false);
        expect(b.style.left).toBe('');
        sticky.dispose();
    });

    test('an active tab under the pinned block is revealed only on request', () => {
        ({ dock, container } = create());
        dock.api.addPanel({
            id: 'd',
            title: 'Delta',
            component: 'default',
            position: { referencePanel: 'a', direction: 'within' },
        });
        dock.pins.setPinned('a', true);
        const strip = tabElement(container, 'Alpha log').closest(
            '.dv-tabs-container'
        ) as HTMLElement;
        for (const t of Array.from(strip.children) as HTMLElement[]) {
            Object.defineProperty(t, 'offsetWidth', { value: 100 });
        }
        const delta = tabElement(container, 'Delta').closest(
            '.dv-tab'
        ) as HTMLElement;
        Object.defineProperty(delta, 'offsetLeft', { value: 300 });
        dock.api.getPanel('d')!.api.setActive();
        const sticky = new StickyPinnedTabs(container, dock.api, dock.pins);

        // Someone scrolled the strip by hand: leave it alone.
        strip.scrollLeft = 300;
        sticky.update();
        expect(strip.scrollLeft).toBe(300);

        // The active tab changed: scroll it out from under the pinned tab,
        // and tell dockview's scrollbar about the new offset.
        const onScroll = jest.fn();
        strip.addEventListener('scroll', onScroll);
        sticky.update(true);
        expect(strip.scrollLeft).toBe(200);
        expect(onScroll).toHaveBeenCalled();
        sticky.dispose();
    });
});
