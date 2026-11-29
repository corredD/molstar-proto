/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

/** what the clear takes from the app: the app wires them (`VirusOnTheRockApp.clearScene`) */
export type ClearScenePorts = {
    /** Random per song off, and its title reader stopped */
    stopRandomPerSong(): Promise<void>,
    /** a sync in flight must not restyle what is being removed */
    cancelSync(): void,
    /** every structure of the hierarchy */
    structureRefs(): string[],
    /** removes them, prunes their downloads, syncs and frames the camera */
    removeStructures(refs: string[]): Promise<void>,
    /** removes the downloads left with no structure under them */
    pruneData(): Promise<void>,
    /** deletes what is still under the root (the cellPACK parts a remove leaves, a download): the scene holds no data */
    deleteLeftovers(): Promise<void>,
    /** gives back the representation mode a mesoscale example switched */
    restoreMode(): void,
};

/**
 * Everything loaded is removed; the audio, the routes and the preset are not touched, so the song goes on.
 * The order: Random first (a song change must not load a model in the middle of the clear), the structures in one
 * call, the mode last (a mode change before would rebuild the representations being deleted).
 */
export async function clearScene(ports: ClearScenePorts) {
    await ports.stopRandomPerSong();
    ports.cancelSync();
    const refs = ports.structureRefs();
    if (refs.length > 0) await ports.removeStructures(refs);
    else await ports.pruneData();
    await ports.deleteLeftovers();
    ports.restoreMode();
}
