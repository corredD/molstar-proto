/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import * as fs from 'fs';
import * as path from 'path';
import { MotionLoopCycle, MotionLoopKindOptions } from '../../../mol-geo/geometry/motion-loop';
import { AudioReactivePresetDefinitions, MotionFlagOfTarget } from '../../../mol-plugin-state/helpers/audio-reactive-presets';
import { AudioRouteSources, AudioRouteTargets } from '../../../mol-plugin-state/manager/audio-routing';
import { FeaturedPresetNames } from '../catalog';

/** the page the tables live on: every id the code has is a row, every row an id the code has */
const Page = fs.readFileSync(path.join(__dirname, 'motion-registry.md'), 'utf8');
const Repo = path.join(__dirname, '../../../..');

type Row = Record<string, string>;
const unmark = (cell: string) => cell.replace(/^`|`$/g, '');

/** the table after `<!-- registry:name -->`: one object per row, by header; the first column is the id */
function table(name: string): Row[] {
    const lines = Page.split('\n');
    const at = lines.indexOf(`<!-- registry:${name} -->`);
    if (at < 0) return [];
    const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
    const rows: Row[] = [];
    let header: string[] | undefined;
    for (let i = at + 1; i < lines.length && lines[i].startsWith('|'); i++) {
        if (!header) { header = cells(lines[i]); continue; }
        if (/^\|[\s:|-]+\|$/.test(lines[i])) continue;
        const row: Row = {};
        cells(lines[i]).forEach((c, j) => { row[header![j]] = c; });
        rows.push(row);
    }
    return rows;
}

/** the ids of the code and of the page agree, each missing or extra one named */
function expectSameIds(name: string, idColumn: string, code: readonly string[]) {
    const page = table(name).map(r => unmark(r[idColumn]));
    expect({ table: name, missingRow: code.filter(id => !page.includes(id)) }).toEqual({ table: name, missingRow: [] });
    expect({ table: name, unknownRow: page.filter(id => !code.includes(id)) }).toEqual({ table: name, unknownRow: [] });
    expect({ table: name, duplicateRow: page.filter((id, i) => page.indexOf(id) !== i) }).toEqual({ table: name, duplicateRow: [] });
}

describe('motion registry page', () => {
    it('has a row for every audio source, with its label', () => {
        expectSameIds('sources', 'Source', AudioRouteSources.map(s => s[0]));
        for (const [id, label] of AudioRouteSources) {
            expect({ id, label: table('sources').find(r => unmark(r.Source) === id)?.Label }).toEqual({ id, label });
        }
    });

    it('has a row for every motion (route target), with its label and the switch that gates it', () => {
        expectSameIds('targets', 'Target', AudioRouteTargets.map(t => t[0]));
        for (const [id, label] of AudioRouteTargets) {
            const row = table('targets').find(r => unmark(r.Target) === id);
            const flag = MotionFlagOfTarget[id];
            expect({ id, label: row?.Label, switch: row && unmark(row.Switch) }).toEqual({ id, label, switch: flag ?? '-' });
        }
    });

    it('has a row for every motion loop, with its label and its place in Cycle', () => {
        expectSameIds('loops', 'Loop', MotionLoopKindOptions.map(k => k[0]));
        for (const [id, label] of MotionLoopKindOptions) {
            const row = table('loops').find(r => unmark(r.Loop) === id);
            expect({ id, label: row?.Label, cycle: row?.Cycle }).toEqual({ id, label, cycle: (MotionLoopCycle as readonly string[]).includes(id) ? 'yes' : 'no' });
        }
    });

    it('has a row for every preset, with its label and whether it is a chip or in the menu', () => {
        expectSameIds('presets', 'Preset', AudioReactivePresetDefinitions.map(p => p.name));
        for (const p of AudioReactivePresetDefinitions) {
            const row = table('presets').find(r => unmark(r.Preset) === p.name);
            expect({ name: p.name, label: row?.Label, menu: row?.Menu }).toEqual({ name: p.name, label: p.label, menu: FeaturedPresetNames.includes(p.name) ? 'chip' : 'menu' });
        }
    });

    it('names, in the recipes, only files that exist', () => {
        const files = Array.from(Page.matchAll(/`((?:src|scripts)\/[\w./-]+\.\w+)`/g), m => m[1]);
        expect(files.length).toBeGreaterThan(0);
        expect(files.filter(f => !fs.existsSync(path.join(Repo, f)))).toEqual([]);
    });
});
