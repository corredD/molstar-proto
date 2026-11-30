/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The per-frame cost of the two hierarchy syncs the animation loop runs (symmetry axes, narrowed routes) on a fake
 * scene of 60 structures (a mesoscale virion's parts) with 3 render objects each and nothing changing. Not a jest spec;
 * bundle and run it with node before and after a change:
 *
 *   npx esbuild src/mol-plugin-state/helpers/_spec/hierarchy-sync-cost.bench.ts --bundle --platform=node --outfile=/tmp/bench.js && node /tmp/bench.js
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { ValueCell } from '../../../mol-util';
import { syncStructureAssemblyAxes } from '../assembly-symmetry-axis';

const structures: any[] = [];
const trajectory = {};
for (let i = 0; i < 60; i++) {
    const structure = { boundary: { box: { min: [i, 0, 0], max: [i + 10, 10, 10] } }, models: [], units: [], customPropertyDescriptors: { get: () => undefined }, inheritedPropertyData: {} };
    const renderObjects = [0, 1, 2].map(() => ({
        values: {
            uAudioAssemblyAxes: ValueCell.create(new Array(96).fill(0)),
            uAudioAssemblyAxisCount: ValueCell.create(0),
            uAudioAssemblyAxisCenter: ValueCell.create([0, 0, 0]),
            uAudioWaveRadial: ValueCell.create(0),
        }
    }));
    structures.push({
        model: { trajectory },
        cell: { obj: { data: structure } },
        components: [{ representations: [{ cell: { obj: { data: { repr: { renderObjects } } } } }] }],
    });
}
const plugin = { managers: { structure: { hierarchy: { current: { structures } } } }, state: { data: {} } } as any;

for (let i = 0; i < 2000; i++) syncStructureAssemblyAxes(plugin, 'highest');
const us: number[] = [];
for (let r = 0; r < 7; r++) {
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < 5000; i++) syncStructureAssemblyAxes(plugin, 'highest');
    us.push(Number(process.hrtime.bigint() - t0) / 1000 / 5000);
}
us.sort((a, b) => a - b);
const heap0 = process.memoryUsage().heapUsed;
for (let i = 0; i < 1000; i++) syncStructureAssemblyAxes(plugin, 'highest');
console.log(`syncStructureAssemblyAxes, 60 structures x 3 objects: median ${us[3].toFixed(2)} us/frame (min ${us[0].toFixed(2)}, max ${us[6].toFixed(2)}); heap growth over 1000 frames ${((process.memoryUsage().heapUsed - heap0) / 1024).toFixed(0)} KB`);
