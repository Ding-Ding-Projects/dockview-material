import type { DockviewApi } from '../api/component.api';
import type { SerializedDockview } from '../dockview/dockviewComponent';
import { CompositeDisposable } from '../lifecycle';
import type { LockedTabsController } from './lockedTabs';
import type { PinnedTabsController } from './pinnedTabs';

/** The subset of `Storage` the store needs, so tests and apps can swap it. */
export interface LayoutStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export interface SavedLayoutPayload {
    version: 1;
    savedAt: string;
    layout: SerializedDockview;
    locked: string[];
    /** Pinned tab ids. Missing in layouts saved before pinning existed. */
    pinned?: string[];
}

export type LayoutRestoreResult = 'saved' | 'default' | 'default-after-error';

export interface MaterialLayoutStoreOptions {
    api: DockviewApi;
    /** Who the layout belongs to. Each person keeps their own layout. */
    personId: string;
    /** Build the default layout on an empty dockview. */
    createDefaultLayout: (api: DockviewApi) => void;
    storage?: LayoutStorage;
    /** Prefix for the storage key. Default `dockview-material-layout`. */
    keyPrefix?: string;
    locks?: LockedTabsController;
    pins?: PinnedTabsController;
    /** Debounce for saving after a change, in milliseconds. Default 300. */
    saveDelayMs?: number;
    /**
     * Choose what to save. The compact controller passes the wide layout it
     * set aside, so a phone-width session never overwrites the desktop one.
     */
    resolveLayout?: (current: SerializedDockview) => SerializedDockview;
}

function defaultStorage(): LayoutStorage | undefined {
    try {
        return typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
        // Private windows and blocked site data throw on access.
        return undefined;
    }
}

/**
 * Saves the layout per person, restores it on start, and falls back to the
 * default layout when nothing is saved or the saved layout cannot be loaded.
 * `reset()` throws the saved layout away and rebuilds the default one.
 */
export class MaterialLayoutStore extends CompositeDisposable {
    private readonly storage: LayoutStorage | undefined;
    private readonly key: string;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private restoring = false;

    constructor(private readonly options: MaterialLayoutStoreOptions) {
        super();
        this.storage = options.storage ?? defaultStorage();
        this.key = `${options.keyPrefix ?? 'dockview-material-layout'}:${options.personId}`;

        const schedule = () => this.scheduleSave();
        this.addDisposables(options.api.onDidLayoutChange(schedule));
        if (options.locks) {
            this.addDisposables(options.locks.onDidChange(schedule));
        }
        if (options.pins) {
            this.addDisposables(options.pins.onDidChange(schedule));
        }
        this.addDisposables({
            dispose: () => {
                if (this.timer) clearTimeout(this.timer);
            },
        });
    }

    get storageKey(): string {
        return this.key;
    }

    read(): SavedLayoutPayload | undefined {
        try {
            const raw = this.storage?.getItem(this.key);
            if (!raw) return undefined;
            const parsed = JSON.parse(raw) as SavedLayoutPayload;
            if (parsed?.version !== 1 || typeof parsed.layout !== 'object') {
                return undefined;
            }
            return parsed;
        } catch {
            return undefined;
        }
    }

    restore(): LayoutRestoreResult {
        this.restoring = true;
        try {
            const saved = this.read();
            if (saved) {
                try {
                    this.options.api.fromJSON(saved.layout);
                    this.options.locks?.fromJSON(saved.locked);
                    this.options.pins?.fromJSON(saved.pinned);
                    return 'saved';
                } catch {
                    this.options.api.clear();
                    this.buildDefault();
                    return 'default-after-error';
                }
            }
            this.buildDefault();
            return 'default';
        } finally {
            this.restoring = false;
        }
    }

    save(): void {
        if (!this.storage) return;
        const payload: SavedLayoutPayload = {
            version: 1,
            savedAt: new Date().toISOString(),
            layout: this.resolveLayout(),
            locked: this.options.locks?.toJSON() ?? [],
            pinned: this.options.pins?.toJSON() ?? [],
        };
        try {
            this.storage.setItem(this.key, JSON.stringify(payload));
        } catch {
            // A full or blocked storage keeps the live layout; nothing to do.
        }
    }

    /** Forget the saved layout and rebuild the default one. */
    reset(): void {
        if (this.timer) clearTimeout(this.timer);
        try {
            this.storage?.removeItem(this.key);
        } catch {
            // ignore
        }
        this.restoring = true;
        try {
            this.options.locks?.fromJSON([]);
            this.options.pins?.fromJSON([]);
            this.options.api.clear();
            this.buildDefault();
        } finally {
            this.restoring = false;
        }
        this.save();
    }

    private resolveLayout(): SerializedDockview {
        const current = this.options.api.toJSON();
        return this.options.resolveLayout?.(current) ?? current;
    }

    private buildDefault(): void {
        this.options.createDefaultLayout(this.options.api);
    }

    private scheduleSave(): void {
        if (this.restoring) return;
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(
            () => this.save(),
            this.options.saveDelayMs ?? 300
        );
    }
}
