/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author OpenAI
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { Structure } from '../../mol-model/structure';
import { Vec3 } from '../../mol-math/linear-algebra';
import { ValueCell } from '../../mol-util';
import type { AnimationData } from '../../mol-geo/geometry/animation';
import { PluginContext } from '../../mol-plugin/context';
import { getMesoscaleGroup, getMesoscalePart, isMesoscaleSurfacePart } from './mesoscale-part';
import { AssemblySymmetryData, AssemblySymmetryDataProvider, AssemblySymmetryProvider, AssemblySymmetryValue } from '../../extensions/assembly-symmetry/prop';

export const AudioReactiveAssemblyAxisOrderOptions = [
    ['highest', 'Highest Order'],
    ['2', '2-fold'],
    ['3', '3-fold'],
    ['4', '4-fold'],
    ['5', '5-fold'],
    ['6', '6-fold'],
] as const;
export type AudioReactiveAssemblyAxisOrder = typeof AudioReactiveAssemblyAxisOrderOptions[number][0];
export const AudioReactiveAssemblyAxisMaxCount = 32;

function getAssemblySymmetry(structure: Structure): AssemblySymmetryValue | undefined {
    const symmetry = AssemblySymmetryProvider.get(structure).value;
    if (symmetry && AssemblySymmetryData.isRotationAxes(symmetry.rotation_axes)) return symmetry;

    const symmetryData = AssemblySymmetryDataProvider.get(structure).value;
    if (!symmetryData) return void 0;

    const symmetryIndex = AssemblySymmetryData.firstNonC1(symmetryData);
    const first = symmetryIndex >= 0 ? symmetryData[symmetryIndex] : void 0;
    return first && AssemblySymmetryData.isRotationAxes(first.rotation_axes) ? first : void 0;
}

function getAxisOrderScore(order: number | undefined) {
    return order ?? 0;
}

function getSymmetryAxes(symmetry: AssemblySymmetryValue | undefined, order: AudioReactiveAssemblyAxisOrder) {
    if (!symmetry || !AssemblySymmetryData.isRotationAxes(symmetry.rotation_axes)) return void 0;

    if (order === 'highest') {
        let highestOrder = getAxisOrderScore(symmetry.rotation_axes[0].order);
        for (let i = 1, il = symmetry.rotation_axes.length; i < il; ++i) {
            const axis = symmetry.rotation_axes[i];
            const axisOrder = getAxisOrderScore(axis.order);
            if (axisOrder > highestOrder) highestOrder = axisOrder;
        }
        return symmetry.rotation_axes.filter(axis => getAxisOrderScore(axis.order) === highestOrder);
    }

    const requestedOrder = parseInt(order, 10);
    return symmetry.rotation_axes.filter(axis => axis.order === requestedOrder);
}

function clearAssemblyAxes(outAxes: number[], outCenter: Vec3) {
    outAxes.fill(0);
    Vec3.set(outCenter, 0, 0, 0);
}

function writeAssemblyAxes(axes: NonNullable<ReturnType<typeof getSymmetryAxes>>, outAxes: number[], outCenter: Vec3) {
    clearAssemblyAxes(outAxes, outCenter);

    let count = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;

    for (let i = 0, il = axes.length; i < il && count < AudioReactiveAssemblyAxisMaxCount; ++i) {
        const axis = axes[i];
        const direction = Vec3.sub(Vec3(), axis.end as Vec3, axis.start as Vec3);
        if (Vec3.magnitude(direction) < 1e-6) continue;
        Vec3.normalize(direction, direction);

        const offset = count * 3;
        outAxes[offset] = direction[0];
        outAxes[offset + 1] = direction[1];
        outAxes[offset + 2] = direction[2];

        cx += (axis.start[0] + axis.end[0]) * 0.5;
        cy += (axis.start[1] + axis.end[1]) * 0.5;
        cz += (axis.start[2] + axis.end[2]) * 0.5;
        count += 1;
    }

    if (count > 0) {
        Vec3.set(outCenter, cx / count, cy / count, cz / count);
    }

    return count;
}

export function getStructureAssemblyAxes(structure: Structure, order: AudioReactiveAssemblyAxisOrder, outAxes: number[], outCenter: Vec3) {
    const axes = getSymmetryAxes(getAssemblySymmetry(structure), order);
    if (!axes || axes.length === 0) {
        clearAssemblyAxes(outAxes, outCenter);
        return 0;
    }
    return writeAssemblyAxes(axes, outAxes, outCenter);
}

type StructureAxes = { symmetryId: number, order: AudioReactiveAssemblyAxisOrder, key: string, count: number, axes: number[], center: Vec3 };

const symmetryIds = new WeakMap<object, number>();
let nextSymmetryId = 1;
const structureAxes = new WeakMap<Structure, StructureAxes>();
/** which axes each object's values hold (keyed by its axes cell, new when the object is rebuilt) */
const appliedAxes = new WeakMap<object, string>();

/** the axes of `structure` for `order`, cached until its symmetry or the order changes; no allocation on a hit */
function getCachedStructureAxes(structure: Structure, order: AudioReactiveAssemblyAxisOrder): StructureAxes {
    const symmetry = getAssemblySymmetry(structure);
    let symmetryId = 0;
    if (symmetry) {
        symmetryId = symmetryIds.get(symmetry) ?? 0;
        if (!symmetryId) symmetryIds.set(symmetry, symmetryId = nextSymmetryId++);
    }
    const cached = structureAxes.get(structure);
    if (cached && cached.symmetryId === symmetryId && cached.order === order) return cached;
    const axes = new Array<number>(AudioReactiveAssemblyAxisMaxCount * 3).fill(0);
    const center = Vec3();
    const count = getStructureAssemblyAxes(structure, order, axes, center);
    const entry = { symmetryId, order, key: `${symmetryId}:${order}`, count, axes, center };
    structureAxes.set(structure, entry);
    return entry;
}

/** what one structure's objects get: its axes, or for a structure without any, its group's middle */
type AppliedAxes = { base: StructureAxes, key: string, count: number, axes: number[], center: Vec3, waveRadial: number };

/**
 * The group middles (structures from one trajectory or mesoscale example) and each structure's applied axes, rebuilt
 * when the hierarchy, the state tree or a structure's data changes; the animation loop calls the sync every frame and
 * the scene rarely changes, so the steady frame allocates nothing (it made a Map, two Vec3s and three strings per
 * structure before).
 */
type GroupMiddles = { current: unknown, tree: unknown, data: (Structure | undefined)[], middles: (Vec3 | undefined)[] };
/** per plugin: one page can hold several, each ticking its own loop */
const groupsFor = new WeakMap<PluginContext, GroupMiddles>();
const appliedFor = new WeakMap<Structure, AppliedAxes>();

function groupMiddles(plugin: PluginContext) {
    const current = plugin.managers.structure.hierarchy.current;
    const structures = current.structures;
    const tree = plugin.state.data.tree;
    const memo = groupsFor.get(plugin);
    let valid = !!memo && memo.current === current && memo.tree === tree && memo.data.length === structures.length;
    if (valid) {
        for (let i = 0, il = structures.length; i < il; i++) {
            if (memo!.data[i] !== structures[i].cell.obj?.data) { valid = false; break; }
        }
    }
    if (valid) return memo!.middles;
    // without symmetry axes (a mesoscale model, a file not from the PDB), the centre is world space: the middle of every
    // structure from the same trajectory, so the parts of one virion (one model each) burst out from its middle
    // a mesoscale part has no model cell: its key is its example (the Petworld trajectory, the cellPACK assembly)
    const groupKey = (s: typeof structures[number]): unknown => s.model ? (s.model.trajectory ?? s) : getMesoscaleGroup(plugin.state.data, s.cell).ref;
    const boxes = new Map<unknown, { min: Vec3, max: Vec3 }>();
    const keys: unknown[] = [];
    for (const s of structures) {
        const structure = s.cell.obj?.data;
        if (!structure) { keys.push(undefined); continue; }
        const key = groupKey(s);
        keys.push(key);
        const box = structure.boundary.box;
        const acc = boxes.get(key);
        if (!acc) boxes.set(key, { min: Vec3.clone(box.min), max: Vec3.clone(box.max) });
        else {
            Vec3.min(acc.min, acc.min, box.min);
            Vec3.max(acc.max, acc.max, box.max);
        }
    }
    const middles = keys.map(key => {
        const box = key === undefined ? undefined : boxes.get(key);
        return box ? Vec3.scale(Vec3(), Vec3.add(Vec3(), box.min, box.max), 0.5) : undefined;
    });
    groupsFor.set(plugin, { current, tree, data: structures.map(s => s.cell.obj?.data), middles });
    return middles;
}

function getAppliedAxes(structure: Structure, base: StructureAxes, middle: Vec3 | undefined): AppliedAxes {
    const waveRadial = isMesoscaleSurfacePart(getMesoscalePart(structure)) ? 1 : 0;
    const center = base.count === 0 && middle ? middle : base.center;
    const cached = appliedFor.get(structure);
    if (cached && cached.base === base && cached.center === center && cached.waveRadial === waveRadial) return cached;
    const centerKey = center === base.center ? '' : `:${center.map(v => v.toFixed(1)).join(',')}`;
    const applied = { base, key: `${base.key}${centerKey}:${base.count}:${waveRadial}`, count: base.count, axes: base.axes, center, waveRadial };
    appliedFor.set(structure, applied);
    return applied;
}

/**
 * Gives every loaded structure's render objects its own symmetry axes and centre (model space; the shader moves them by
 * each instance's transform), so a second virus explodes along its axes, not the first one's. Cheap when nothing
 * changed: one symmetry read and two cache lookups per structure, one per object, no allocation.
 */
export function syncStructureAssemblyAxes(plugin: PluginContext, order: AudioReactiveAssemblyAxisOrder) {
    const structures = plugin.managers.structure.hierarchy.current.structures;
    const middles = groupMiddles(plugin);
    for (let i = 0, il = structures.length; i < il; i++) {
        const s = structures[i];
        const structure = s.cell.obj?.data;
        if (!structure) continue;
        const entry = getAppliedAxes(structure, getCachedStructureAxes(structure, order), middles[i]);
        const key = entry.key;
        for (const component of s.components) {
            for (const r of component.representations) {
                const repr = r.cell.obj?.data.repr;
                if (!repr) continue;
                for (const ro of repr.renderObjects) {
                    const values = ro.values as Partial<AnimationData>;
                    if (!values.uAudioAssemblyAxes || !values.uAudioAssemblyAxisCount || !values.uAudioAssemblyAxisCenter) continue;
                    if (appliedAxes.get(values.uAudioAssemblyAxes) === key) continue;
                    if (values.uAudioWaveRadial) ValueCell.updateIfChanged(values.uAudioWaveRadial, entry.waveRadial);
                    ValueCell.update(values.uAudioAssemblyAxisCount, entry.count);
                    ValueCell.update(values.uAudioAssemblyAxisCenter, Vec3.clone(entry.center));
                    ValueCell.update(values.uAudioAssemblyAxes, entry.axes.slice());
                    appliedAxes.set(values.uAudioAssemblyAxes, key);
                }
            }
        }
    }
}
