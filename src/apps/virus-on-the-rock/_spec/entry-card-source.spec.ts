/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { readEntryCard } from '../entry-card-source';
import type { LoadedEntry } from '../state';

/** a plugin with only what the adapter reads: structures in tree order, a state tree with their data cell */
function fakePlugin(parts: number, groupRef?: string) {
    const structures: any[] = [];
    const transforms = new Map<string, { parent: string, params?: unknown }>();
    const cells = new Map<string, { transform: { transformer: { definition: { name: string } }, params: unknown } }>();
    transforms.set('data', { parent: '-=root=-' });
    cells.set('data', { transform: { transformer: { definition: { name: 'download' } }, params: { url: 'https://example.org/x.bcif' } } });
    transforms.set('traj', { parent: 'data' });
    const entries: LoadedEntry[] = [];
    for (let i = 0; i < parts; ++i) {
        const ref = `s${i}`;
        transforms.set(ref, { parent: 'traj' });
        structures.push({ cell: { transform: { ref, tags: undefined }, obj: { label: ref, data: { elementCount: 10, models: [{ entryId: 'XXXX', sourceData: { kind: 'x', name: 'x', data: {} } }] } } } });
        entries.push({ ref, label: ref, group: groupRef ? { ref: groupRef, label: 'Group' } : undefined });
    }
    const plugin = {
        managers: { structure: { hierarchy: { current: { structures }, selection: { structures: [] } } } },
        state: { data: { tree: { transforms }, cells } },
    } as any;
    return { plugin, entries };
}

describe('readEntryCard', () => {
    it('shows the entry loaded last and says which one among several', () => {
        const { plugin, entries } = fakePlugin(3);
        const model = readEntryCard(plugin, entries)!;
        expect(model.which).toBe('Last of 3 loaded');
        expect(model.atomCount).toBe(10);
    });

    it('sums the atoms of a group of parts and counts the group as one entry', () => {
        const { plugin, entries } = fakePlugin(5, 'g');
        const model = readEntryCard(plugin, entries)!;
        expect(model.atomCount).toBe(50);
        expect(model.which).toBeUndefined();
        expect(model.name).toBe('Group');
    });

    it('is nothing when nothing is loaded', () => {
        const { plugin } = fakePlugin(0);
        expect(readEntryCard(plugin, [])).toBeUndefined();
    });

    it('scales with the parts: 4x the parts costs about 4x, not 16x (a quadratic control is 16x)', () => {
        const time = (n: number) => {
            const { plugin, entries } = fakePlugin(n, 'g');
            readEntryCard(plugin, entries);
            const start = performance.now();
            for (let i = 0; i < 5; ++i) readEntryCard(plugin, entries);
            return performance.now() - start;
        };
        time(1000);
        const small = time(4000), large = time(16000);
        expect(large / Math.max(small, 0.5)).toBeLessThan(8);
        // the control: the loop of the first version, per part a scan of all entries
        const control = (n: number) => {
            const entries = Array.from({ length: n }, (_, i) => ({ ref: `s${i}` }));
            const start = performance.now();
            let sum = 0;
            for (const e of entries) sum += entries.find(x => x.ref === e.ref) ? 1 : 0;
            return { ms: performance.now() - start, sum };
        };
        expect(control(16000).ms / Math.max(control(4000).ms, 0.05)).toBeGreaterThan(8);
    });
});
