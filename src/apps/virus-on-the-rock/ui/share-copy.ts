/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { PluginCommands } from '../../../mol-plugin/commands';
import type { VirusOnTheRockApp } from '../app';

export type ShareResult = { url: string, notes: string[], copied: boolean };

/** Builds the link and copies it; the caller shows the result (a popover), so a refused clipboard still leaves the link to copy by hand */
export async function copyShareLink(app: VirusOnTheRockApp): Promise<ShareResult> {
    const { url, notes } = await app.shareLink();
    let copied = false;
    try {
        await navigator.clipboard.writeText(url);
        copied = true;
    } catch {
        // no clipboard permission, or an insecure page
    }
    if (copied) PluginCommands.Toast.Show(app.viewer.plugin, { title: 'Share', message: 'Link copied', timeoutMs: 3000 });
    return { url, notes, copied };
}
