/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { State, StateObject, StateTransform, StateTransformer } from '../../../mol-state';
import { Task } from '../../../mol-task';
import { clearScene, deleteAllData, type ClearScenePorts } from '../clear-scene';

function makePorts(log: string[], over: Partial<ClearScenePorts> = {}): ClearScenePorts {
    return {
        stopRandomPerSong: async () => { log.push('random-off'); },
        cancelSync: () => { log.push('cancel-sync'); },
        clearName: () => { log.push('name'); },
        deleteAllData: async () => { log.push('delete'); },
        restoreMode: () => { log.push('restore-mode'); },
        sync: async () => { log.push('sync'); },
        resetCamera: async () => { log.push('camera'); },
        ...over,
    };
}

describe('clearScene', () => {
    it('turns Random off first, removes the name, deletes the data in one call, then restores the mode, syncs and frames', async () => {
        const log: string[] = [];
        await clearScene(makePorts(log));
        expect(log).toEqual(['random-off', 'cancel-sync', 'name', 'delete', 'restore-mode', 'sync', 'camera']);
    });

    it('waits for Random to stop before it deletes', async () => {
        const log: string[] = [];
        await clearScene(makePorts(log, { stopRandomPerSong: () => new Promise<void>(resolve => setTimeout(() => { log.push('random-off'); resolve(); }, 5)) }));
        expect(log.slice(0, 2)).toEqual(['random-off', 'cancel-sync']);
    });
});

interface TypeInfo { name: string; typeClass: 'Root' | 'Data' }
const Create = StateObject.factory<TypeInfo>();
class Root extends Create({ name: 'Root', typeClass: 'Root' }) { }
class Leaf extends Create<{ value: number }>({ name: 'Leaf', typeClass: 'Data' }) { }

const Make = StateTransformer.create<Root, Leaf, { value: number }>('clear-scene-spec', {
    name: 'make', from: [Root], to: [Leaf], display: { name: 'Make' }, params: () => ({} as any),
    apply({ params }) { return new Leaf({ value: params.value }); },
});
const Under = StateTransformer.create<Leaf, Leaf, {}>('clear-scene-spec', {
    name: 'under', from: [Leaf], to: [Leaf], display: { name: 'Under' },
    apply({ a }) { return new Leaf({ value: a.data.value + 1 }); },
});

describe('deleteAllData', () => {
    it('leaves no cell but the root, whatever hangs under it', async () => {
        const state = State.create(new Root({}), { runTask: <T>(task: Task<T>) => task.run() });
        const builder = state.build();
        builder.toRoot<Root>().apply(Make as any, { value: 1 }).apply(Under as any, {});
        builder.toRoot<Root>().apply(Make as any, { value: 2 });
        await state.runTask(state.updateTree(builder));
        expect(state.cells.size).toBe(4);
        await deleteAllData(state);
        expect(state.cells.size).toBe(1);
        expect(state.tree.children.get(StateTransform.RootRef).size).toBe(0);
    });
});
