/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The adapter of the entry card: the plugin's structures in, the card's model out. The card is about the structure the
 * loaded last (`pickShownStructure`); a mesoscale example is its group of parts.
 */

import { MesoscaleBaseTag } from '../../mol-plugin-state/helpers/mesoscale-part';
import type { PluginContext } from '../../mol-plugin/context';
import { MesoscaleExamples } from './catalog';
import { classifyRoot, describeEntry, findRootRef, pickShownStructure, readProvenance, type EntryCardModel, type Provenance } from './entry-info';
import type { LoadedEntry } from './state';

/** the file's provenance, read once per file */
const provenanceCache = new WeakMap<object, Provenance>();

export function readEntryCard(plugin: PluginContext, entries: readonly LoadedEntry[]): EntryCardModel | undefined {
    const hierarchy = plugin.managers.structure.hierarchy;
    const all = hierarchy.current.structures.filter(s => !s.cell.transform.tags?.includes(MesoscaleBaseTag));
    const current = pickShownStructure(all);
    const structure = current?.cell.obj?.data;
    if (!current || !structure) return void 0;

    const state = plugin.state.data;
    const ref = current.cell.transform.ref;
    // indexed once: a cellPACK example has a part per protein
    const entryByRef = new Map<string, LoadedEntry>();
    for (const e of entries) entryByRef.set(e.ref, e);
    const groupKey = (e: LoadedEntry) => e.group?.ref ?? e.ref;
    const entry = entryByRef.get(ref);

    const rootRef = findRootRef(state.tree, ref);
    const rootTransform = rootRef ? state.cells.get(rootRef)?.transform : void 0;
    const root = classifyRoot(rootTransform && { name: rootTransform.transformer.definition.name, params: rootTransform.params }, MesoscaleExamples);

    const model = structure.models[0];
    let provenance: Provenance = {};
    if (model) {
        const cached = provenanceCache.get(model.sourceData);
        provenance = cached ?? readProvenance(model.sourceData);
        if (!cached) provenanceCache.set(model.sourceData, provenance);
    }

    // the atoms of a group of parts: the sum of what each part holds, never a walk over the atoms
    const key = entry ? groupKey(entry) : ref;
    let atomCount = 0;
    for (const part of all) {
        const e = entryByRef.get(part.cell.transform.ref);
        if ((e ? groupKey(e) : part.cell.transform.ref) === key) atomCount += part.cell.obj?.data.elementCount ?? 0;
    }

    const keys = new Set<string>();
    for (const e of entries) keys.add(groupKey(e));
    return describeEntry({
        root, entryId: model?.entryId, label: entry?.group?.label ?? entry?.label ?? current.cell.obj?.label ?? ref,
        provenance, atomCount, count: keys.size,
    });
}
