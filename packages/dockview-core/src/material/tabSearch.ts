/**
 * Tab search for the material layer.
 *
 * One search state per owner holds the query, the regex pattern, the regex
 * flags, the validation result and the active mode. The plain query and the
 * regex builder stay independent: switching modes never rewrites the other
 * field, so a person can flip back and forth without losing either.
 *
 * Regex execution is bounded: patterns longer than `MAX_PATTERN_LENGTH` are
 * rejected, titles are clipped to `MAX_SUBJECT_LENGTH` before matching, and at
 * most `MAX_RESULTS` matches are returned. Titles are short strings, so this
 * keeps a pathological pattern from freezing the page.
 */

export type TabSearchMode = 'plain' | 'regex';

/** Flags the builder exposes. `g` and `y` are omitted on purpose: they make
 * `RegExp.test` stateful, which would give different answers per call. */
export type TabSearchFlag = 'i' | 'm' | 's' | 'u';

export const TAB_SEARCH_FLAGS: readonly TabSearchFlag[] = ['i', 'm', 's', 'u'];

export const MAX_PATTERN_LENGTH = 512;
export const MAX_SUBJECT_LENGTH = 1024;
export const MAX_RESULTS = 500;

export interface TabSearchState {
    mode: TabSearchMode;
    query: string;
    pattern: string;
    flags: TabSearchFlag[];
}

export type TabSearchValidation =
    | { ok: true }
    | { ok: false; reason: 'too-long' | 'invalid'; message: string };

export interface TabSearchItem {
    id: string;
    title: string;
    /** Optional extra text that also matches, such as a tab group name. */
    context?: string;
}

export interface TabSearchMatch {
    id: string;
    title: string;
    /** Start and end of the first match inside `title`, when it is there. */
    range?: [number, number];
}

export function createTabSearchState(
    partial: Partial<TabSearchState> = {}
): TabSearchState {
    return {
        mode: partial.mode ?? 'plain',
        query: partial.query ?? '',
        pattern: partial.pattern ?? '',
        flags: normaliseFlags(partial.flags ?? ['i']),
    };
}

export function normaliseFlags(flags: readonly string[]): TabSearchFlag[] {
    const seen = new Set<TabSearchFlag>();
    for (const flag of flags) {
        if ((TAB_SEARCH_FLAGS as readonly string[]).includes(flag)) {
            seen.add(flag as TabSearchFlag);
        }
    }
    return TAB_SEARCH_FLAGS.filter((f) => seen.has(f));
}

export function validatePattern(
    pattern: string,
    flags: readonly TabSearchFlag[]
): TabSearchValidation {
    if (pattern.length > MAX_PATTERN_LENGTH) {
        return {
            ok: false,
            reason: 'too-long',
            message: `Pattern is longer than ${MAX_PATTERN_LENGTH} characters`,
        };
    }
    try {
        new RegExp(pattern, flags.join(''));
        return { ok: true };
    } catch (err) {
        return {
            ok: false,
            reason: 'invalid',
            message: err instanceof Error ? err.message : String(err),
        };
    }
}

/**
 * Filter `items` against `state`. An empty query or pattern matches every
 * item. An invalid regex matches nothing; read `validatePattern` to show why.
 */
export function searchTabs(
    items: readonly TabSearchItem[],
    state: TabSearchState
): TabSearchMatch[] {
    const results: TabSearchMatch[] = [];
    const push = (match: TabSearchMatch): boolean => {
        results.push(match);
        return results.length >= MAX_RESULTS;
    };

    if (state.mode === 'plain') {
        const needle = state.query.trim().toLocaleLowerCase();
        for (const item of items) {
            const title = item.title.slice(0, MAX_SUBJECT_LENGTH);
            if (!needle) {
                if (push({ id: item.id, title })) break;
                continue;
            }
            const at = title.toLocaleLowerCase().indexOf(needle);
            const inContext =
                at < 0 &&
                (item.context ?? '').toLocaleLowerCase().includes(needle);
            if (at >= 0 || inContext) {
                const range: [number, number] | undefined =
                    at >= 0 ? [at, at + needle.length] : undefined;
                if (push({ id: item.id, title, range })) break;
            }
        }
        return results;
    }

    if (!state.pattern) {
        for (const item of items) {
            if (push({ id: item.id, title: item.title })) break;
        }
        return results;
    }

    if (!validatePattern(state.pattern, state.flags).ok) {
        return results;
    }
    const regex = new RegExp(state.pattern, state.flags.join(''));
    for (const item of items) {
        const title = item.title.slice(0, MAX_SUBJECT_LENGTH);
        const found = regex.exec(title);
        const inContext =
            !found &&
            regex.test((item.context ?? '').slice(0, MAX_SUBJECT_LENGTH));
        if (found || inContext) {
            const range: [number, number] | undefined = found
                ? [found.index, found.index + found[0].length]
                : undefined;
            if (push({ id: item.id, title, range })) break;
        }
    }
    return results;
}

/** Common building blocks the regex builder offers as one-click inserts. */
export const REGEX_BUILDER_TOKENS: readonly {
    token: string;
    label: string;
}[] = [
    { token: '^', label: 'Start of title' },
    { token: '$', label: 'End of title' },
    { token: '.*', label: 'Anything' },
    { token: '\\d+', label: 'Digits' },
    { token: '\\w+', label: 'Word' },
    { token: '\\s', label: 'Space' },
    { token: '(a|b)', label: 'Either' },
    { token: '[abc]', label: 'Any of' },
    { token: '\\b', label: 'Word edge' },
];

export function escapeForRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
