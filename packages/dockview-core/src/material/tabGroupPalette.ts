import type { DockviewApi } from '../api/component.api';
import type { DockviewTabGroupColorEntry } from '../dockview/tabGroupAccent';
import type { ITabGroup } from '../dockview/tabGroup';

/**
 * Material Design 3 colours for named tab groups. Each value reads a material token
 * first and falls back to a tonal colour, so a host app that defines the
 * `--md-*` roles recolours every group from its theme.
 */
export const MATERIAL_TAB_GROUP_COLORS: readonly DockviewTabGroupColorEntry[] =
    [
        {
            id: 'primary',
            value: 'var(--md-sys-color-primary, #6750a4)',
            label: 'Primary',
        },
        {
            id: 'secondary',
            value: 'var(--md-sys-color-secondary, #625b71)',
            label: 'Secondary',
        },
        {
            id: 'tertiary',
            value: 'var(--md-sys-color-tertiary, #7d5260)',
            label: 'Tertiary',
        },
        {
            id: 'error',
            value: 'var(--md-sys-color-error, #b3261e)',
            label: 'Red',
        },
        {
            id: 'green',
            value: 'var(--md-ext-color-green, #386a20)',
            label: 'Green',
        },
        {
            id: 'blue',
            value: 'var(--md-ext-color-blue, #0061a4)',
            label: 'Blue',
        },
        {
            id: 'amber',
            value: 'var(--md-ext-color-amber, #7c5800)',
            label: 'Amber',
        },
        {
            id: 'teal',
            value: 'var(--md-ext-color-teal, #006a6a)',
            label: 'Teal',
        },
        {
            id: 'outline',
            value: 'var(--md-sys-color-outline, #79747e)',
            label: 'Grey',
        },
    ];

export interface NamedTabGroupOptions {
    api: DockviewApi;
    /** Panels that join the group. They must all share one dockview group. */
    panelIds: string[];
    name: string;
    color?: string;
}

/**
 * Create a named, coloured tab group from a set of panels in one dockview
 * group. Returns `undefined` when the panels are not all in the same group.
 */
export function createNamedTabGroup(
    options: NamedTabGroupOptions
): ITabGroup | undefined {
    const panels = options.panelIds
        .map((id) => options.api.getPanel(id))
        .filter((p): p is NonNullable<typeof p> => !!p);
    if (panels.length === 0) return undefined;
    const group = panels[0].group;
    if (panels.some((p) => p.group !== group)) return undefined;

    const tabGroup = options.api.createTabGroup({
        groupId: group.id,
        label: options.name,
        color: options.color ?? MATERIAL_TAB_GROUP_COLORS[0].id,
    });
    for (const panel of panels) {
        options.api.addPanelToTabGroup({
            groupId: group.id,
            tabGroupId: tabGroup.id,
            panelId: panel.id,
        });
    }
    return tabGroup;
}
