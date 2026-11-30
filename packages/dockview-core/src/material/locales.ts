import type { MaterialTabLabels } from './materialTab';
import { DEFAULT_MATERIAL_TAB_LABELS } from './materialTab';
import type { TabCommandLabels } from './tabCommands';
import { DEFAULT_TAB_COMMAND_LABELS } from './tabCommands';
import type { TabSearchBoxLabels } from './tabSearchBox';
import { DEFAULT_TAB_SEARCH_LABELS } from './tabSearchBox';

/**
 * Ready-made label sets for the material layer: English, Cantonese
 * (Traditional Chinese characters, Hong Kong wording) and bilingual, which
 * shows the English first and the Cantonese after it.
 *
 * Shortcut text such as `Alt+Shift+W` is never translated: it names the keys
 * printed on the keyboard.
 */
export type MaterialLocale = 'en' | 'yue' | 'en-yue';

export interface MaterialLabels {
    tab: MaterialTabLabels;
    search: TabSearchBoxLabels;
    commands: TabCommandLabels;
}

const YUE_TAB: MaterialTabLabels = {
    close: '關閉',
    closeTab: (title) => `關閉 ${title}`,
    locked: '已鎖定',
    pinned: '已釘選',
};

const YUE_SEARCH: TabSearchBoxLabels = {
    search: '搜尋分頁',
    searchPlaceholder: '搜尋分頁',
    regexToggle: '正則表達式建立器',
    pattern: '正則表達式',
    patternPlaceholder: '表達式，例如 ^Log',
    useQuery: '用返搜尋文字',
    flagNames: {
        i: '唔理大細楷',
        m: '多行',
        s: '點號包換行',
        u: 'Unicode',
    },
    results: (count) => `${count} 個分頁`,
    noResults: '冇分頁符合',
};

const YUE_COMMANDS: TabCommandLabels = {
    close: '關閉',
    closeOthers: '關閉其他',
    pin: '釘選',
    unpin: '取消釘選',
    lock: '鎖定',
    unlock: '解鎖',
    moveTo: {
        left: '搬去左邊嘅組',
        right: '搬去右邊嘅組',
        up: '搬去上面嘅組',
        down: '搬去下面嘅組',
    },
    moveToNewGroup: '搬去新組',
    maximise: '放大呢組',
    restoreSize: '還原大細',
    nextTab: '下一個分頁',
    previousTab: '上一個分頁',
    nextGroup: '下一組',
    previousGroup: '上一組',
};

/** Join two strings as `English 中文`, or one of them when both match. */
const both = (en: string, yue: string): string =>
    en === yue ? en : `${en} ${yue}`;

function joinLabels<T>(en: T, yue: T): T {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(en as object)) {
        const a = (en as Record<string, unknown>)[key];
        const b = (yue as Record<string, unknown>)[key];
        if (typeof a === 'string' && typeof b === 'string') {
            out[key] = both(a, b);
        } else if (typeof a === 'function' && typeof b === 'function') {
            out[key] = (...args: unknown[]) =>
                both(
                    (a as (...x: unknown[]) => string)(...args),
                    (b as (...x: unknown[]) => string)(...args)
                );
        } else if (a && typeof a === 'object') {
            out[key] = joinLabels(a, b);
        } else {
            out[key] = a;
        }
    }
    return out as T;
}

const EN: MaterialLabels = {
    tab: DEFAULT_MATERIAL_TAB_LABELS,
    search: DEFAULT_TAB_SEARCH_LABELS,
    commands: DEFAULT_TAB_COMMAND_LABELS,
};

const YUE: MaterialLabels = {
    tab: YUE_TAB,
    search: YUE_SEARCH,
    commands: YUE_COMMANDS,
};

export const MATERIAL_LABELS: Readonly<Record<MaterialLocale, MaterialLabels>> =
    {
        en: EN,
        yue: YUE,
        'en-yue': joinLabels(EN, YUE),
    };

export function getMaterialLabels(locale: MaterialLocale = 'en'): MaterialLabels {
    return MATERIAL_LABELS[locale] ?? EN;
}
