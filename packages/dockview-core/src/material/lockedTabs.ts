import type { DockviewApi } from '../api/component.api';
import { Emitter, type Event } from '../events';
import { CompositeDisposable } from '../lifecycle';

export interface LockedTabChangeEvent {
    readonly panelId: string;
    readonly locked: boolean;
}

/**
 * Locked tabs cannot be closed or dragged to another place.
 *
 * Core dockview can lock a whole group; this controller adds the per-tab
 * lock. A locked tab hides its close button (through the material tab
 * renderer), its close menu items are disabled, `closePanel` refuses it, and
 * any drop that carries it is cancelled through `onWillDrop`.
 *
 * Lock state lives here, keyed by panel id, so it survives the panel moving
 * between groups. `toJSON` / `fromJSON` let the layout store save it beside
 * the dockview layout.
 */
export class LockedTabsController extends CompositeDisposable {
    private readonly _locked = new Set<string>();
    private readonly _onDidChange = new Emitter<LockedTabChangeEvent>();
    readonly onDidChange: Event<LockedTabChangeEvent> = this._onDidChange.event;

    constructor(private readonly api: DockviewApi) {
        super();
        this.addDisposables(
            this._onDidChange,
            api.onWillDrop((event) => {
                const data = event.getData();
                if (data?.panelId && this._locked.has(data.panelId)) {
                    event.preventDefault();
                }
            }),
            api.onDidRemovePanel((panel) => {
                // A panel that is really gone (not just moved) drops its lock.
                queueMicrotask(() => {
                    if (!this.api.getPanel(panel.id)) {
                        this._locked.delete(panel.id);
                    }
                });
            })
        );
    }

    isLocked(panelId: string): boolean {
        return this._locked.has(panelId);
    }

    setLocked(panelId: string, locked: boolean): void {
        if (this._locked.has(panelId) === locked) {
            return;
        }
        if (locked) {
            this._locked.add(panelId);
        } else {
            this._locked.delete(panelId);
        }
        this._onDidChange.fire({ panelId, locked });
    }

    toggle(panelId: string): void {
        this.setLocked(panelId, !this.isLocked(panelId));
    }

    /** Close a panel unless it is locked. Returns whether it closed. */
    closePanel(panelId: string): boolean {
        if (this.isLocked(panelId)) {
            return false;
        }
        const panel = this.api.getPanel(panelId);
        if (!panel) {
            return false;
        }
        panel.api.close();
        return true;
    }

    toJSON(): string[] {
        return [...this._locked].sort();
    }

    fromJSON(ids: readonly string[] | undefined): void {
        const next = new Set(ids ?? []);
        for (const id of [...this._locked]) {
            if (!next.has(id)) {
                this.setLocked(id, false);
            }
        }
        for (const id of next) {
            this.setLocked(id, true);
        }
    }
}
