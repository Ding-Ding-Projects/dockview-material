import type { DockviewApi } from '../api/component.api';
import type { DockviewGroupPanel } from '../dockview/dockviewGroupPanel';
import type { SerializedDockview } from '../dockview/dockviewComponent';
import { Emitter, type Event } from '../events';
import { CompositeDisposable } from '../lifecycle';

/**
 * Scroll every group's tab strip so its active tab shows. dockview scrolls a
 * tab into view only when it becomes active, so a tab that was already active
 * before a fold or a layout load can sit out of sight. Runs now and again on
 * the next frame, once the strips have their final widths.
 */
export function revealActiveTabs(api: DockviewApi): void {
    const run = () => {
        for (const group of api.groups) {
            const strip =
                group.element.querySelector<HTMLElement>('.dv-tabs-container');
            const tab = strip?.querySelector<HTMLElement>(
                '.dv-tab.dv-active-tab'
            );
            if (!strip || !tab) continue;
            const start = tab.offsetLeft;
            const end = start + tab.offsetWidth;
            if (
                start < strip.scrollLeft ||
                end > strip.scrollLeft + strip.clientWidth
            ) {
                strip.scrollLeft = start;
            }
        }
    };
    run();
    if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame(run);
    }
}

export interface CompactModeOptions {
    api: DockviewApi;
    /** Width in CSS pixels below which every panel folds into one group. Default 600. */
    breakpoint?: number;
    /** Element whose width is watched. When omitted call `update(width)` yourself. */
    element?: HTMLElement;
}

export interface CompactModeChangeEvent {
    readonly compact: boolean;
    /**
     * Leaving compact mode puts the wide layout back. When panels were opened
     * or closed while compact, the old wide layout no longer describes them,
     * so the single group stays and this is `false`.
     */
    readonly restored: boolean;
}

/**
 * Phone collapse: on a narrow screen every panel moves into one group, so
 * nothing is hidden behind a split that is too thin to use; every panel is
 * still a tab in that group and reachable through the tab strip, the overflow
 * list and tab search. The wide layout is set aside and comes back when the
 * screen widens again.
 */
export class CompactModeController extends CompositeDisposable {
    private readonly _onDidChange = new Emitter<CompactModeChangeEvent>();
    readonly onDidChange: Event<CompactModeChangeEvent> =
        this._onDidChange.event;

    private _compact = false;
    private _wide: SerializedDockview | undefined;
    private _wideIds: string[] = [];
    private readonly breakpoint: number;

    constructor(private readonly options: CompactModeOptions) {
        super();
        this.breakpoint = options.breakpoint ?? 600;
        this.addDisposables(this._onDidChange);

        const element = options.element;
        if (element && typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver((entries) => {
                const entry = entries[entries.length - 1];
                if (entry) this.update(entry.contentRect.width);
            });
            observer.observe(element);
            this.addDisposables({ dispose: () => observer.disconnect() });
        }
    }

    get isCompact(): boolean {
        return this._compact;
    }

    /** The wide layout while compact, otherwise `undefined`. */
    get wideLayout(): SerializedDockview | undefined {
        return this._compact ? this._wide : undefined;
    }

    /**
     * Check the watched element's width now. A ResizeObserver's first notice
     * can arrive while the page has no size yet, so call this once the
     * starting layout is in place.
     */
    refresh(): void {
        const width = this.options.element?.clientWidth ?? 0;
        if (width > 0) this.update(width);
    }

    update(width: number): void {
        if (width <= 0) return;
        if (width < this.breakpoint && !this._compact) {
            this.enter();
        } else if (width >= this.breakpoint && this._compact) {
            this.leave();
        }
    }

    private panelIds(): string[] {
        return this.options.api.panels.map((p) => p.id).sort();
    }

    private enter(): void {
        const api = this.options.api;
        this._wide = api.toJSON();
        this._wideIds = this.panelIds();
        this._compact = true;

        const active = api.activePanel;
        const target: DockviewGroupPanel | undefined =
            api.groups.find((g) => g.api.location.type === 'grid') ??
            api.groups[0];
        if (target) {
            for (const panel of [...api.panels]) {
                if (panel.group !== target) {
                    panel.api.moveTo({ group: target, skipSetActive: true });
                }
            }
        }
        active?.api.setActive();
        // The active tab was already active, so dockview does not scroll it
        // into view again; bring it into view once the strip has its width.
        revealActiveTabs(api);
        this._onDidChange.fire({ compact: true, restored: false });
    }

    private leave(): void {
        const api = this.options.api;
        const wide = this._wide;
        const sameSet =
            !!wide &&
            JSON.stringify(this.panelIds()) === JSON.stringify(this._wideIds);
        const active = api.activePanel?.id;
        this._compact = false;
        this._wide = undefined;
        this._wideIds = [];
        let restored = false;
        if (wide && sameSet) {
            try {
                api.fromJSON(wide);
                restored = true;
                if (active) api.getPanel(active)?.api.setActive();
            } catch {
                restored = false;
            }
        }
        revealActiveTabs(api);
        this._onDidChange.fire({ compact: false, restored });
    }
}
