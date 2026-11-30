import type { DockviewApi } from '../api/component.api';
import { CompositeDisposable } from '../lifecycle';
import type { PinnedTabsController } from './pinnedTabs';

export const STICKY_TAB_CLASS = 'dv-material-sticky-tab';

/**
 * Keeps pinned tabs in view while the rest of a group's tab strip scrolls.
 *
 * Pinned tabs always sit at the front of their strip (`PinnedTabsController`
 * keeps them there), so each one is made `position: sticky` with a left offset
 * equal to the width of the pinned tabs before it. The unpinned tabs then
 * slide underneath the pinned block.
 *
 * When a strip scrolls an unpinned active tab to its left edge, that tab would
 * end up under the pinned block, so the strip is nudged back by the block's
 * width.
 */
export class StickyPinnedTabs extends CompositeDisposable {
    private _scheduled = false;
    private _revealActive = false;
    private readonly _observer: MutationObserver | undefined;

    constructor(
        private readonly element: HTMLElement,
        api: DockviewApi,
        pins: PinnedTabsController
    ) {
        super();
        this.addDisposables(
            pins.onDidChange(() => this.schedule()),
            api.onDidLayoutChange(() => this.schedule()),
            api.onDidActivePanelChange(() => this.schedule(true))
        );
        if (typeof MutationObserver !== 'undefined') {
            this._observer = new MutationObserver(() => this.schedule());
            this._observer.observe(element, { childList: true, subtree: true });
            this.addDisposables({
                dispose: () => this._observer?.disconnect(),
            });
        }
        this.update();
    }

    private schedule(revealActive = false): void {
        this._revealActive ||= revealActive;
        if (this._scheduled) return;
        this._scheduled = true;
        const run = () => {
            this._scheduled = false;
            const reveal = this._revealActive;
            this._revealActive = false;
            this.update(reveal);
        };
        if (typeof requestAnimationFrame !== 'undefined') {
            requestAnimationFrame(run);
        } else {
            setTimeout(run, 0);
        }
    }

    /**
     * Recompute every strip now and return the pinned width per strip. With
     * `revealActive`, a strip whose active tab sits under the pinned block is
     * scrolled back to show it; that only happens when the active tab changes,
     * so scrolling the strip by hand is never undone.
     */
    update(revealActive = false): number[] {
        const widths: number[] = [];
        const strips = this.element.querySelectorAll<HTMLElement>(
            '.dv-tabs-container'
        );
        strips.forEach((strip) => {
            let offset = 0;
            let inPinnedBlock = true;
            for (const child of Array.from(strip.children)) {
                if (!(child instanceof HTMLElement)) continue;
                if (!child.classList.contains('dv-tab')) continue;
                const pinned =
                    inPinnedBlock &&
                    !!child.querySelector('.dv-material-tab-pinned');
                if (pinned) {
                    child.classList.add(STICKY_TAB_CLASS);
                    const left = `${offset}px`;
                    if (child.style.left !== left) child.style.left = left;
                    offset += child.offsetWidth;
                } else {
                    inPinnedBlock = false;
                    if (child.classList.contains(STICKY_TAB_CLASS)) {
                        child.classList.remove(STICKY_TAB_CLASS);
                        child.style.left = '';
                    }
                }
            }
            widths.push(offset);
            if (revealActive && offset > 0) {
                const active = strip.querySelector<HTMLElement>(
                    `.dv-tab.dv-active-tab:not(.${STICKY_TAB_CLASS})`
                );
                // scrollLeft can be fractional; allow one pixel so a strip that
                // is already in place is not nudged again every frame.
                if (
                    active &&
                    active.offsetLeft < strip.scrollLeft + offset - 1
                ) {
                    strip.scrollLeft = Math.max(0, active.offsetLeft - offset);
                    // dockview's scrollbar keeps its own copy of the offset and
                    // writes it back on its next frame. It refreshes that copy
                    // from the strip's scroll event, so send one now, before
                    // the frame, or the two keep undoing each other.
                    strip.dispatchEvent(new Event('scroll'));
                }
            }
        });
        return widths;
    }
}
