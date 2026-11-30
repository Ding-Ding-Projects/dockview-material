import { addDisposableListener } from '../events';
import { CompositeDisposable } from '../lifecycle';
import { createCloseButton, createPinButton } from '../svg';
import type { ITabRenderer, TabPartInitParameters } from '../dockview/types';
import type { LockedTabsController } from './lockedTabs';
import type { PinnedTabsController } from './pinnedTabs';

export interface MaterialTabLabels {
    /** Visible text beside the close icon. Default `Close`. */
    close: string;
    /** Accessible name for a tab's close button. */
    closeTab: (title: string) => string;
    /** Accessible text for the lock badge. */
    locked: string;
    /** Accessible text for the pin badge. */
    pinned: string;
}

export const DEFAULT_MATERIAL_TAB_LABELS: MaterialTabLabels = {
    close: 'Close',
    closeTab: (title) => `Close ${title}`,
    locked: 'Locked',
    pinned: 'Pinned',
};

export interface MaterialTabOptions {
    labels?: Partial<MaterialTabLabels>;
    /**
     * Show the text label beside the close icon. Default `true`. When false the
     * close button still carries its accessible name.
     */
    showCloseText?: boolean;
    locks?: LockedTabsController;
    pins?: PinnedTabsController;
}

const createLockIcon = (): SVGSVGElement => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '12');
    svg.setAttribute('height', '12');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.classList.add('dv-svg');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute(
        'd',
        'M6 22q-.8 0-1.4-.6T4 20V10q0-.8.6-1.4T6 8h1V6q0-2.1 1.5-3.6T12 1q2.1 0 3.6 1.5T17 6v2h1q.8 0 1.4.6T20 10v10q0 .8-.6 1.4T18 22zm6-5q.8 0 1.4-.6T14 15q0-.8-.6-1.4T12 13q-.8 0-1.4.6T10 15q0 .8.6 1.4T12 17M9 8h6V6q0-1.3-.9-2.1T12 3q-1.3 0-2.1.9T9 6z'
    );
    svg.appendChild(path);
    return svg;
};

/**
 * The material tab: title, pin and lock badges, and a close button that shows
 * its text label beside the icon. A locked tab hides the close button
 * entirely, so the only way to close it is to unlock it first.
 */
export class MaterialTab extends CompositeDisposable implements ITabRenderer {
    private readonly _element: HTMLElement;
    private readonly _title: HTMLElement;
    private readonly _pin: HTMLElement;
    private readonly _lock: HTMLElement;
    private readonly _close: HTMLButtonElement;
    private readonly _closeText: HTMLElement;
    private readonly labels: MaterialTabLabels;
    private _titleText = '';
    private _panelId = '';
    private _pinned = false;

    get element(): HTMLElement {
        return this._element;
    }

    constructor(private readonly options: MaterialTabOptions = {}) {
        super();
        this.labels = { ...DEFAULT_MATERIAL_TAB_LABELS, ...options.labels };

        this._element = document.createElement('div');
        this._element.className = 'dv-material-tab';

        this._pin = document.createElement('span');
        this._pin.className = 'dv-material-tab-badge dv-material-tab-pin';
        this._pin.appendChild(createPinButton());
        this._pin.setAttribute('role', 'img');
        this._pin.setAttribute('aria-label', this.labels.pinned);

        this._lock = document.createElement('span');
        this._lock.className = 'dv-material-tab-badge dv-material-tab-lock';
        this._lock.appendChild(createLockIcon());
        this._lock.setAttribute('role', 'img');
        this._lock.setAttribute('aria-label', this.labels.locked);

        this._title = document.createElement('span');
        this._title.className = 'dv-material-tab-title';

        this._close = document.createElement('button');
        this._close.type = 'button';
        this._close.className = 'dv-material-tab-close';
        // The tab strip owns roving focus; keyboard users close with the
        // context menu or its shortcut.
        this._close.tabIndex = -1;
        const icon = createCloseButton();
        icon.setAttribute('aria-hidden', 'true');
        this._closeText = document.createElement('span');
        this._closeText.className = 'dv-material-tab-close-text';
        this._closeText.textContent = this.labels.close;
        this._close.append(icon, this._closeText);
        if (options.showCloseText === false) {
            this._closeText.hidden = true;
        }

        this._element.append(this._pin, this._lock, this._title, this._close);
        this.render();
    }

    init(params: TabPartInitParameters): void {
        this._panelId = params.api.id;
        this._titleText = params.title ?? '';
        this._pinned = !!this.options.pins?.isPinned(this._panelId);

        this.addDisposables(
            params.api.onDidTitleChange((event) => {
                this._titleText = event.title;
                this.render();
            }),
            addDisposableListener(this._close, 'pointerdown', (ev) => {
                // Do not start a tab drag from the close button.
                ev.preventDefault();
                ev.stopPropagation();
            }),
            addDisposableListener(this._close, 'click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                if (this.options.locks) {
                    this.options.locks.closePanel(this._panelId);
                } else {
                    params.api.close();
                }
            })
        );
        if (this.options.pins) {
            this.addDisposables(
                this.options.pins.onDidChange((event) => {
                    if (event.panelId === this._panelId) {
                        this._pinned = event.pinned;
                        this.render();
                    }
                })
            );
        }
        if (this.options.locks) {
            this.addDisposables(
                this.options.locks.onDidChange((event) => {
                    if (event.panelId === this._panelId) {
                        this.render();
                    }
                })
            );
        }
        this.render();
    }

    private get locked(): boolean {
        return !!this.options.locks?.isLocked(this._panelId);
    }

    private render(): void {
        if (this._title.textContent !== this._titleText) {
            this._title.textContent = this._titleText;
        }
        this._element.title = this._titleText;
        const locked = this.locked;
        this._pin.hidden = !this._pinned;
        this._lock.hidden = !locked;
        this._close.hidden = locked;
        this._element.classList.toggle('dv-material-tab-locked', locked);
        this._element.classList.toggle('dv-material-tab-pinned', this._pinned);
        this._close.setAttribute(
            'aria-label',
            this.labels.closeTab(this._titleText)
        );
    }
}
