/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * The version shown at the bottom right (Ludo, 2026-12-03): the build's date and commit, so a shared page says which
 * build it is. The commit comes from scripts/build.mjs (`__VOTR_COMMIT__`), the date and the Mol* version from
 * mol-plugin/version.ts.
 */

import { PLUGIN_VERSION, PLUGIN_VERSION_DATE } from '../../mol-plugin/version';

declare const __VOTR_COMMIT__: string | undefined;

/** the short commit the page was built from, '' when the build had no git */
export const VotrCommit = typeof __VOTR_COMMIT__ !== 'undefined' ? __VOTR_COMMIT__ : '';

const pad = (n: number) => String(n).padStart(2, '0');

/** `v<yyyy.mm.dd> · <commit>` (dev builds: `dev · <commit>`), and a title with the Mol* version and the build time */
export function versionLabel(v: { commit: string, timestamp: number, molstar: string }): { text: string, title: string } {
    const d = new Date(v.timestamp);
    const day = `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
    const commit = v.commit.slice(0, 7);
    const dev = v.molstar.includes('dev');
    const head = dev ? 'dev' : `v${day}`;
    return {
        text: commit ? `${head} · ${commit}` : head,
        title: `Virus on the Rock${commit ? ` ${commit}` : ''}, built ${day.replace(/\./g, '-')} ${pad(d.getHours())}:${pad(d.getMinutes())} on Mol* ${v.molstar}`,
    };
}

/** this build's label */
export const VotrVersion = versionLabel({ commit: VotrCommit, timestamp: PLUGIN_VERSION_DATE.getTime(), molstar: PLUGIN_VERSION });
