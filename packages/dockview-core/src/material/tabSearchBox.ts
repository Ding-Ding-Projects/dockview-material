import type { DockviewApi } from '../api/component.api';
import { addDisposableListener, Emitter, type Event } from '../events';
import { CompositeDisposable } from '../lifecycle';
import {
    REGEX_BUILDER_TOKENS,
    TAB_SEARCH_FLAGS,
    type TabSearchFlag,
    type TabSearchItem,
    type TabSearchMatch,
    type TabSearchState,
    createTabSearchState,
    escapeForRegex,
    normaliseFlags,
    searchTabs,
    validatePattern,
} from './tabSearch';

export interface TabSearchBoxLabels {
    search: string;
    searchPlaceholder: string;
    regexToggle: string;
    pattern: string;
    patternPlaceholder: string;
    useQuery: string;
    flagNames: Record<TabSearchFlag, string>;
    results: (count: number) => string;
    noResults: string;
}

export const DEFAULT_TAB_SEARCH_LABELS: TabSearchBoxLabels = {
    search: 'Search tabs',
    searchPlaceholder: 'Search tabs',
    regexToggle: 'Regex builder',
    pattern: 'Regular expression',
    patternPlaceholder: 'Pattern, for example ^Log',
    useQuery: 'Use search text',
    flagNames: {
        i: 'Ignore case',
        m: 'Multi-line',
        s: 'Dot matches new line',
        u: 'Unicode',
    },
    results: (count) => `${count} ${count === 1 ? 'tab' : 'tabs'}`,
    noResults: 'No tabs match',
};

export interface TabSearchBoxOptions {
    api: DockviewApi;
    labels?: Partial<TabSearchBoxLabels>;
    initialState?: Partial<TabSearchState>;
    /** Extra text a panel also matches on, such as its tab group name. */
    getContext?: (panelId: string) => string | undefined;
}

let nextId = 0;

/**
 * A search box for every tab in the dock, with an independent regex builder
 * right beside it. The plain query and the regex pattern are separate fields
 * in one state object; the mode button decides which one runs. Arrow keys
 * move through the results, Enter opens the chosen tab, Escape clears.
 */
export class TabSearchBox extends CompositeDisposable {
    readonly element: HTMLElement;
    private readonly labels: TabSearchBoxLabels;
    private _state: TabSearchState;
    private _matches: TabSearchMatch[] = [];
    private _selected = 0;

    private readonly queryInput: HTMLInputElement;
    private readonly regexToggle: HTMLButtonElement;
    private readonly builder: HTMLElement;
    private readonly patternInput: HTMLInputElement;
    private readonly flagButtons = new Map<TabSearchFlag, HTMLButtonElement>();
    private readonly status: HTMLElement;
    private readonly list: HTMLUListElement;

    private readonly _onDidChangeState = new Emitter<TabSearchState>();
    readonly onDidChangeState: Event<TabSearchState> =
        this._onDidChangeState.event;
    private readonly _onDidOpen = new Emitter<string>();
    readonly onDidOpen: Event<string> = this._onDidOpen.event;

    constructor(private readonly options: TabSearchBoxOptions) {
        super();
        this.labels = { ...DEFAULT_TAB_SEARCH_LABELS, ...options.labels };
        this._state = createTabSearchState(options.initialState);
        const uid = `dv-material-search-${++nextId}`;

        this.element = document.createElement('div');
        this.element.className = 'dv-material-tab-search';
        this.element.setAttribute('role', 'search');

        const row = document.createElement('div');
        row.className = 'dv-material-search-row';
        this.queryInput = document.createElement('input');
        this.queryInput.type = 'search';
        this.queryInput.placeholder = this.labels.searchPlaceholder;
        this.queryInput.setAttribute('aria-label', this.labels.search);
        this.queryInput.setAttribute('role', 'combobox');
        this.queryInput.setAttribute('aria-controls', `${uid}-list`);
        this.queryInput.setAttribute('aria-expanded', 'true');
        this.regexToggle = document.createElement('button');
        this.regexToggle.type = 'button';
        this.regexToggle.textContent = '.*';
        this.regexToggle.title = this.labels.regexToggle;
        this.regexToggle.setAttribute('aria-label', this.labels.regexToggle);
        this.regexToggle.setAttribute('aria-controls', `${uid}-builder`);
        row.append(this.queryInput, this.regexToggle);

        this.builder = document.createElement('div');
        this.builder.className = 'dv-material-regex-builder';
        this.builder.id = `${uid}-builder`;
        const patternRow = document.createElement('div');
        patternRow.className = 'dv-material-search-row';
        this.patternInput = document.createElement('input');
        this.patternInput.type = 'text';
        this.patternInput.spellcheck = false;
        this.patternInput.placeholder = this.labels.patternPlaceholder;
        this.patternInput.setAttribute('aria-label', this.labels.pattern);
        this.patternInput.setAttribute('aria-describedby', `${uid}-status`);
        const useQuery = document.createElement('button');
        useQuery.type = 'button';
        useQuery.textContent = this.labels.useQuery;
        patternRow.append(this.patternInput, useQuery);

        const flagRow = document.createElement('div');
        flagRow.className = 'dv-material-search-row';
        for (const flag of TAB_SEARCH_FLAGS) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = flag;
            button.title = this.labels.flagNames[flag];
            button.setAttribute('aria-label', this.labels.flagNames[flag]);
            this.flagButtons.set(flag, button);
            flagRow.appendChild(button);
            this.addDisposables(
                addDisposableListener(button, 'click', () => {
                    const has = this._state.flags.includes(flag);
                    this.setState({
                        flags: has
                            ? this._state.flags.filter((f) => f !== flag)
                            : [...this._state.flags, flag],
                    });
                })
            );
        }

        const tokenRow = document.createElement('div');
        tokenRow.className = 'dv-material-search-row';
        for (const { token, label } of REGEX_BUILDER_TOKENS) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = token;
            button.title = label;
            button.setAttribute('aria-label', `${label} (${token})`);
            tokenRow.appendChild(button);
            this.addDisposables(
                addDisposableListener(button, 'click', () => {
                    this.insertToken(token);
                })
            );
        }
        this.builder.append(patternRow, flagRow, tokenRow);

        this.status = document.createElement('div');
        this.status.className = 'dv-material-search-status';
        this.status.id = `${uid}-status`;
        this.status.setAttribute('aria-live', 'polite');

        this.list = document.createElement('ul');
        this.list.id = `${uid}-list`;
        this.list.setAttribute('role', 'listbox');
        this.list.setAttribute('aria-label', this.labels.search);

        this.element.append(row, this.builder, this.status, this.list);

        this.addDisposables(
            this._onDidChangeState,
            this._onDidOpen,
            addDisposableListener(this.queryInput, 'input', () =>
                this.setState({ query: this.queryInput.value })
            ),
            addDisposableListener(this.patternInput, 'input', () =>
                this.setState({ pattern: this.patternInput.value })
            ),
            addDisposableListener(this.regexToggle, 'click', () =>
                this.setState({
                    mode: this._state.mode === 'regex' ? 'plain' : 'regex',
                })
            ),
            addDisposableListener(useQuery, 'click', () =>
                this.setState({
                    pattern: escapeForRegex(this._state.query),
                    mode: 'regex',
                })
            ),
            addDisposableListener(this.element, 'keydown', (e) =>
                this.onKeyDown(e)
            ),
            addDisposableListener(this.list, 'click', (e) => {
                const li = (e.target as HTMLElement).closest('li');
                const id = li?.getAttribute('data-panel-id');
                if (id) this.open(id);
            }),
            options.api.onDidAddPanel(() => this.refresh()),
            options.api.onDidRemovePanel(() => this.refresh()),
            options.api.onDidLayoutFromJSON(() => this.refresh())
        );

        this.syncControls();
        this.refresh();
    }

    get state(): TabSearchState {
        return { ...this._state, flags: [...this._state.flags] };
    }

    get matches(): readonly TabSearchMatch[] {
        return this._matches;
    }

    setState(partial: Partial<TabSearchState>): void {
        this._state = {
            ...this._state,
            ...partial,
            flags: normaliseFlags(partial.flags ?? this._state.flags),
        };
        this.syncControls();
        this.refresh();
        this._onDidChangeState.fire(this.state);
    }

    focus(): void {
        (this._state.mode === 'regex'
            ? this.patternInput
            : this.queryInput
        ).focus();
    }

    open(panelId: string): void {
        const panel = this.options.api.getPanel(panelId);
        if (!panel) return;
        panel.api.setActive();
        this._onDidOpen.fire(panelId);
    }

    refresh(): void {
        const items: TabSearchItem[] = this.options.api.panels.map((p) => ({
            id: p.id,
            title: p.title ?? p.id,
            context: this.options.getContext?.(p.id),
        }));
        this._matches = searchTabs(items, this._state);
        this._selected = Math.min(
            this._selected,
            Math.max(0, this._matches.length - 1)
        );
        this.renderList();
    }

    private insertToken(token: string): void {
        const input = this.patternInput;
        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? input.value.length;
        const value =
            input.value.slice(0, start) + token + input.value.slice(end);
        this.setState({ pattern: value, mode: 'regex' });
        input.focus();
        input.setSelectionRange(start + token.length, start + token.length);
    }

    private syncControls(): void {
        const regex = this._state.mode === 'regex';
        if (this.queryInput.value !== this._state.query) {
            this.queryInput.value = this._state.query;
        }
        if (this.patternInput.value !== this._state.pattern) {
            this.patternInput.value = this._state.pattern;
        }
        this.regexToggle.setAttribute('aria-pressed', String(regex));
        this.regexToggle.setAttribute('aria-expanded', String(regex));
        this.builder.hidden = !regex;
        for (const [flag, button] of this.flagButtons) {
            button.setAttribute(
                'aria-pressed',
                String(this._state.flags.includes(flag))
            );
        }
    }

    private renderList(): void {
        const regex = this._state.mode === 'regex';
        const validation = regex
            ? validatePattern(this._state.pattern, this._state.flags)
            : ({ ok: true } as const);
        this.status.classList.toggle(
            'dv-material-search-error',
            !validation.ok
        );
        this.patternInput.setAttribute('aria-invalid', String(!validation.ok));
        this.status.textContent = !validation.ok
            ? validation.message
            : this._matches.length === 0
              ? this.labels.noResults
              : this.labels.results(this._matches.length);

        this.list.replaceChildren();
        this._matches.forEach((match, index) => {
            const li = document.createElement('li');
            li.setAttribute('role', 'option');
            li.id = `${this.list.id}-${index}`;
            li.setAttribute('data-panel-id', match.id);
            li.setAttribute('aria-selected', String(index === this._selected));
            if (match.range) {
                const [a, b] = match.range;
                const mark = document.createElement('mark');
                mark.textContent = match.title.slice(a, b);
                li.append(match.title.slice(0, a), mark, match.title.slice(b));
            } else {
                li.textContent = match.title;
            }
            this.list.appendChild(li);
        });
        const active = this._matches.length
            ? `${this.list.id}-${this._selected}`
            : '';
        if (active) {
            this.queryInput.setAttribute('aria-activedescendant', active);
        } else {
            this.queryInput.removeAttribute('aria-activedescendant');
        }
    }

    private onKeyDown(event: KeyboardEvent): void {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (this._matches.length === 0) return;
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            this._selected =
                (this._selected + step + this._matches.length) %
                this._matches.length;
            this.renderList();
        } else if (event.key === 'Enter') {
            const match = this._matches[this._selected];
            if (match) {
                event.preventDefault();
                this.open(match.id);
            }
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.setState({ query: '', pattern: '' });
        }
    }
}
