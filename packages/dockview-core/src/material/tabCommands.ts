import type { DockviewApi } from '../api/component.api';
import type { IDockviewPanel } from '../dockview/dockviewPanel';
import type { GroupNavigationDirection } from '../dockview/dockviewComponent';
import type {
    ContextMenuItem,
    ContextMenuItemConfig,
    GetTabContextMenuItemsParams,
} from '../dockview/options';
import { addDisposableListener } from '../events';
import { CompositeDisposable } from '../lifecycle';
import type { LockedTabsController } from './lockedTabs';
import type { PinnedTabsController } from './pinnedTabs';

/**
 * A keyboard chord. Every material shortcut uses Alt+Shift so it stays clear
 * of browser-reserved Ctrl/Cmd combinations. dockview's own keyboard
 * navigation ships in the separately licensed enterprise package, so the
 * routes between tabs and groups below are this layer's own.
 */
export interface TabShortcut {
    key: string;
    alt?: boolean;
    shift?: boolean;
    ctrl?: boolean;
    /** Text shown in the menu, for example `Alt+Shift+W`. */
    display: string;
}

export interface TabCommandContext {
    api: DockviewApi;
    panel: IDockviewPanel;
    locks?: LockedTabsController;
    pins?: PinnedTabsController;
}

export interface TabCommand {
    id: string;
    label: (ctx: TabCommandContext) => string;
    shortcut?: TabShortcut;
    enabled: (ctx: TabCommandContext) => boolean;
    run: (ctx: TabCommandContext) => void;
    /** Draw a separator line above this item in the menu. */
    separatorBefore?: boolean;
    /** Leave this command out of the tab context menu (keyboard only). */
    keyboardOnly?: boolean;
}

const chord = (key: string, display: string): TabShortcut => ({
    key,
    alt: true,
    shift: true,
    display,
});

function isLocked(ctx: TabCommandContext): boolean {
    return !!ctx.locks?.isLocked(ctx.panel.id);
}

function moveToAdjacent(
    ctx: TabCommandContext,
    direction: GroupNavigationDirection
): void {
    const target = ctx.api.adjacentGroupInDirection(ctx.panel.group, direction);
    if (target) {
        ctx.panel.api.moveTo({ group: target as never });
    }
}

function canMoveToAdjacent(
    ctx: TabCommandContext,
    direction: GroupNavigationDirection
): boolean {
    return (
        !isLocked(ctx) &&
        !!ctx.api.adjacentGroupInDirection(ctx.panel.group, direction)
    );
}

/** Every piece of text a material tab command shows. */
export interface TabCommandLabels {
    close: string;
    closeOthers: string;
    pin: string;
    unpin: string;
    lock: string;
    unlock: string;
    moveTo: Record<GroupNavigationDirection, string>;
    moveToNewGroup: string;
    maximise: string;
    restoreSize: string;
    nextTab: string;
    previousTab: string;
    nextGroup: string;
    previousGroup: string;
}

export const DEFAULT_TAB_COMMAND_LABELS: TabCommandLabels = {
    close: 'Close',
    closeOthers: 'Close others',
    pin: 'Pin',
    unpin: 'Unpin',
    lock: 'Lock',
    unlock: 'Unlock',
    moveTo: {
        left: 'Move to group left',
        right: 'Move to group right',
        up: 'Move to group up',
        down: 'Move to group down',
    },
    moveToNewGroup: 'Move to new group',
    maximise: 'Maximise group',
    restoreSize: 'Restore size',
    nextTab: 'Next tab',
    previousTab: 'Previous tab',
    nextGroup: 'Next group',
    previousGroup: 'Previous group',
};

function resolveCommandLabels(
    labels: Partial<TabCommandLabels> = {}
): TabCommandLabels {
    return {
        ...DEFAULT_TAB_COMMAND_LABELS,
        ...labels,
        moveTo: { ...DEFAULT_TAB_COMMAND_LABELS.moveTo, ...labels.moveTo },
    };
}

const directions: [GroupNavigationDirection, string, string][] = [
    ['left', 'ArrowLeft', 'Left'],
    ['right', 'ArrowRight', 'Right'],
    ['up', 'ArrowUp', 'Up'],
    ['down', 'ArrowDown', 'Down'],
];

/**
 * The material tab commands. Each one shows in the tab context menu with its
 * shortcut, and the same shortcut works from the keyboard on the active tab,
 * so every drag (move between groups, split into a new group) has a menu and
 * a keyboard equivalent.
 */
export function createMaterialTabCommands(
    labels?: Partial<TabCommandLabels>
): TabCommand[] {
    const text = resolveCommandLabels(labels);
    return [
        {
            id: 'close',
            label: () => text.close,
            shortcut: chord('w', 'Alt+Shift+W'),
            enabled: (ctx) => !isLocked(ctx),
            run: (ctx) => {
                if (!isLocked(ctx)) ctx.panel.api.close();
            },
        },
        {
            id: 'closeOthers',
            label: () => text.closeOthers,
            shortcut: chord('o', 'Alt+Shift+O'),
            enabled: (ctx) =>
                ctx.panel.group.panels.some(
                    (p) => p.id !== ctx.panel.id && !ctx.locks?.isLocked(p.id)
                ),
            run: (ctx) => {
                for (const p of [...ctx.panel.group.panels]) {
                    if (p.id !== ctx.panel.id && !ctx.locks?.isLocked(p.id)) {
                        p.api.close();
                    }
                }
            },
        },
        {
            id: 'pin',
            separatorBefore: true,
            label: (ctx) =>
                ctx.pins?.isPinned(ctx.panel.id) ? text.unpin : text.pin,
            shortcut: chord('p', 'Alt+Shift+P'),
            enabled: (ctx) => !!ctx.pins,
            run: (ctx) => ctx.pins?.toggle(ctx.panel.id),
        },
        {
            id: 'lock',
            label: (ctx) => (isLocked(ctx) ? text.unlock : text.lock),
            shortcut: chord('l', 'Alt+Shift+L'),
            enabled: (ctx) => !!ctx.locks,
            run: (ctx) => ctx.locks?.toggle(ctx.panel.id),
        },
        ...directions.map(
            ([direction, key, word], index): TabCommand => ({
                id: `moveTo${word}`,
                separatorBefore: index === 0,
                label: () => text.moveTo[direction],
                shortcut: chord(key, `Alt+Shift+${word}`),
                enabled: (ctx) => canMoveToAdjacent(ctx, direction),
                run: (ctx) => moveToAdjacent(ctx, direction),
            })
        ),
        {
            id: 'splitRight',
            label: () => text.moveToNewGroup,
            shortcut: chord('n', 'Alt+Shift+N'),
            enabled: (ctx) =>
                !isLocked(ctx) && ctx.panel.group.panels.length > 1,
            run: (ctx) =>
                ctx.panel.api.moveTo({
                    group: ctx.panel.group,
                    position: 'right',
                }),
        },
        {
            id: 'maximize',
            separatorBefore: true,
            label: (ctx) =>
                ctx.panel.group.api.isMaximized()
                    ? text.restoreSize
                    : text.maximise,
            shortcut: chord('m', 'Alt+Shift+M'),
            enabled: (ctx) => ctx.panel.group.api.location.type === 'grid',
            run: (ctx) => {
                if (ctx.panel.group.api.isMaximized()) {
                    ctx.api.exitMaximizedGroup();
                } else {
                    ctx.panel.group.api.maximize();
                }
            },
        },
    ];
}

function stepTab(ctx: TabCommandContext, step: 1 | -1): void {
    const panels = ctx.panel.group.panels;
    if (panels.length < 2) return;
    const at = panels.indexOf(ctx.panel);
    panels[(at + step + panels.length) % panels.length].api.setActive();
}

function stepGroup(ctx: TabCommandContext, step: 1 | -1): void {
    const groups = ctx.api.groups.filter((g) => g.panels.length > 0);
    if (groups.length < 2) return;
    const at = groups.indexOf(ctx.panel.group);
    const next = groups[(at + step + groups.length) % groups.length];
    (next.activePanel ?? next.panels[0])?.api.setActive();
}

/**
 * Keyboard routes between tabs and groups. They act on the active panel, so
 * they stay out of the tab context menu.
 */
export function createMaterialNavigationCommands(
    labels?: Partial<TabCommandLabels>
): TabCommand[] {
    const text = resolveCommandLabels(labels);
    return [
        {
            id: 'nextTab',
            keyboardOnly: true,
            label: () => text.nextTab,
            shortcut: chord('PageDown', 'Alt+Shift+Page Down'),
            enabled: (ctx) => ctx.panel.group.panels.length > 1,
            run: (ctx) => stepTab(ctx, 1),
        },
        {
            id: 'previousTab',
            keyboardOnly: true,
            label: () => text.previousTab,
            shortcut: chord('PageUp', 'Alt+Shift+Page Up'),
            enabled: (ctx) => ctx.panel.group.panels.length > 1,
            run: (ctx) => stepTab(ctx, -1),
        },
        {
            id: 'nextGroup',
            keyboardOnly: true,
            label: () => text.nextGroup,
            shortcut: chord('g', 'Alt+Shift+G'),
            enabled: (ctx) =>
                ctx.api.groups.filter((g) => g.panels.length > 0).length > 1,
            run: (ctx) => stepGroup(ctx, 1),
        },
        {
            id: 'previousGroup',
            keyboardOnly: true,
            label: () => text.previousGroup,
            shortcut: chord('b', 'Alt+Shift+B'),
            enabled: (ctx) =>
                ctx.api.groups.filter((g) => g.panels.length > 0).length > 1,
            run: (ctx) => stepGroup(ctx, -1),
        },
    ];
}

export function matchesShortcut(
    shortcut: TabShortcut,
    event: KeyboardEvent
): boolean {
    return (
        event.key.toLowerCase() === shortcut.key.toLowerCase() &&
        event.altKey === !!shortcut.alt &&
        event.shiftKey === !!shortcut.shift &&
        (event.ctrlKey || event.metaKey) === !!shortcut.ctrl
    );
}

/**
 * Build a `getTabContextMenuItems` callback from the commands. Each item
 * shows its label with its shortcut at the end of the row.
 */
export function createMaterialTabContextMenu(
    commands: readonly TabCommand[],
    locks?: LockedTabsController,
    pins?: PinnedTabsController
): (params: GetTabContextMenuItemsParams) => ContextMenuItem[] {
    return (params) => {
        const ctx: TabCommandContext = {
            api: params.api,
            panel: params.panel,
            locks,
            pins,
        };
        const items: ContextMenuItem[] = [];
        for (const command of commands) {
            if (command.keyboardOnly) continue;
            if (command.separatorBefore && items.length > 0) {
                items.push('separator');
            }
            const label = command.label(ctx);
            const item: ContextMenuItemConfig = {
                label,
                shortcut: command.shortcut?.display,
                disabled: !command.enabled(ctx),
                action: () => command.run(ctx),
            };
            items.push(item);
        }
        return items;
    };
}

/**
 * Listen for the command shortcuts on `element` and run them against the
 * active panel. Returns a disposable.
 */
export class TabShortcutController extends CompositeDisposable {
    constructor(
        element: HTMLElement,
        api: DockviewApi,
        commands: readonly TabCommand[],
        locks?: LockedTabsController,
        pins?: PinnedTabsController
    ) {
        super();
        this.addDisposables(
            addDisposableListener(element, 'keydown', (event) => {
                const panel = api.activePanel;
                if (!panel) return;
                const target = event.target as HTMLElement | null;
                if (
                    target &&
                    (target.tagName === 'INPUT' ||
                        target.tagName === 'TEXTAREA' ||
                        target.isContentEditable)
                ) {
                    return;
                }
                for (const command of commands) {
                    if (
                        command.shortcut &&
                        matchesShortcut(command.shortcut, event)
                    ) {
                        const ctx = { api, panel, locks, pins };
                        if (command.enabled(ctx)) {
                            event.preventDefault();
                            command.run(ctx);
                        }
                        return;
                    }
                }
            })
        );
    }
}
