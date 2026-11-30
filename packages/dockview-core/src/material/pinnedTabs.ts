import type { DockviewApi } from '../api/component.api';
import { Emitter, type Event } from '../events';
import { CompositeDisposable } from '../lifecycle';

export interface PinnedTabChangeEvent {
    readonly panelId: string;
    readonly pinned: boolean;
}

/**
 * Pinned tabs for the MIT core.
 *
 * dockview's own pinned-tab behaviour lives in the separately licensed
 * enterprise package, which this layer does not use. This controller is an
 * independent implementation on the public core API: a pinned tab moves to
 * the front of its group, after the tabs already pinned there, and an
 * unpinned tab cannot be dropped in front of a pinned one in the same group.
 * Unpinning moves the tab to just after the remaining pinned tabs.
 */
export class PinnedTabsController extends CompositeDisposable {
    private readonly _pinned = new Set<string>();
    private readonly _onDidChange = new Emitter<PinnedTabChangeEvent>();
    readonly onDidChange: Event<PinnedTabChangeEvent> = this._onDidChange.event;

    constructor(private readonly api: DockviewApi) {
        super();
        this.addDisposables(
            this._onDidChange,
            api.onWillDrop((event) => {
                const data = event.getData();
                const group = event.group;
                if (
                    !data?.panelId ||
                    !group ||
                    event.index === undefined ||
                    this._pinned.has(data.panelId)
                ) {
                    return;
                }
                const pinnedHere = group.panels.filter(
                    (p) => this._pinned.has(p.id) && p.id !== data.panelId
                ).length;
                if (event.index < pinnedHere) {
                    event.preventDefault();
                }
            }),
            api.onDidRemovePanel((panel) => {
                queueMicrotask(() => {
                    if (!this.api.getPanel(panel.id)) {
                        this._pinned.delete(panel.id);
                    }
                });
            })
        );
    }

    isPinned(panelId: string): boolean {
        return this._pinned.has(panelId);
    }

    setPinned(panelId: string, pinned: boolean): void {
        const panel = this.api.getPanel(panelId);
        if (!panel || this._pinned.has(panelId) === pinned) {
            return;
        }
        const group = panel.group;
        const othersPinned = group.panels.filter(
            (p) => p.id !== panelId && this._pinned.has(p.id)
        ).length;
        if (pinned) {
            this._pinned.add(panelId);
        } else {
            this._pinned.delete(panelId);
        }
        const current = group.panels.indexOf(panel);
        if (current !== othersPinned) {
            panel.api.moveTo({ group, index: othersPinned });
        }
        this._onDidChange.fire({ panelId, pinned });
    }

    toggle(panelId: string): void {
        this.setPinned(panelId, !this.isPinned(panelId));
    }

    toJSON(): string[] {
        return [...this._pinned].sort();
    }

    fromJSON(ids: readonly string[] | undefined): void {
        for (const id of [...this._pinned]) {
            if (!(ids ?? []).includes(id)) this.setPinned(id, false);
        }
        for (const id of ids ?? []) {
            this.setPinned(id, true);
        }
    }
}
