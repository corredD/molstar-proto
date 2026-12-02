/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { StateTransform, type State } from '../../mol-state';

/** what the clear takes from the app: the app wires them (`VirusOnTheRockApp.clearScene`) */
export type ClearScenePorts = {
    /** Random per song off, and its title reader stopped */
    stopRandomPerSong(): Promise<void>,
    /** a sync in flight must not restyle what is being removed */
    cancelSync(): void,
    /** the model's name in protein letters goes too (it is not in the state tree: deleteAllData does not reach it) */
    clearName(): void,
    /** deletes everything under the root in one commit */
    deleteAllData(): Promise<void>,
    /** gives back the representation mode a mesoscale example switched */
    restoreMode(): void,
    /** the app's selection and entries follow the empty scene */
    sync(): Promise<void>,
    /** frames the empty scene */
    resetCamera(): Promise<void>,
};

/** every cell under the root of a state, in one commit: structures, their downloads, the cellPACK parts */
export async function deleteAllData(state: State) {
    const roots = state.tree.children.get(StateTransform.RootRef).toArray();
    if (roots.length === 0) return;
    const update = state.build();
    for (const ref of roots) update.delete(ref);
    await update.commit();
}

/**
 * Everything loaded is removed; the audio, the routes and the preset are not touched, so the song goes on.
 * The order: Random first (a song change must not load a model in the middle of the clear), the data in one commit,
 * the mode after (a mode change before would rebuild the representations being deleted), then the sync and the camera.
 */
export async function clearScene(ports: ClearScenePorts) {
    await ports.stopRandomPerSong();
    ports.cancelSync();
    ports.clearName();
    await ports.deleteAllData();
    ports.restoreMode();
    await ports.sync();
    await ports.resetCamera();
}
