#!/usr/bin/env node
/**
 * Records the gallery's loops (lane preset-gallery): for each preset, ~4 s of the app's canvas at 360x240 on 2TBV
 * (Blob), to the same clip of examples/angine.mp3, as gallery/recordings/<preset>.webm and a poster <preset>.jpg.
 *
 * node scripts/votr-gallery/record-presets.mjs --port 1359 [--presets lpump,heartbeat] [--out <dir>] [--start 40] [--seconds 4] [--headed]
 *
 * One headless Chromium at a time, closed before the next preset (a laptop froze once on parallel work). The page is
 * opened on the preset's share link, as a card opens it (the fragment is built here the way share-codec.ts builds it:
 * the JSON deflated raw, base64url). Zen is pressed; the canvas is copied each draw to a 360x240 canvas, whose
 * captureStream feeds a MediaRecorder (VP8, ~200 kbit/s). Where a preset has a motion loop, the audio starts at the
 * start of a round (phase < 0.03), so the recording, a second later, shows the parts moving, not home. Stems are off: the clip is analysed
 * by the bands, the same for every preset. `ffmpeg -c copy` (when found) adds the duration the recorder leaves out, so
 * a <video loop> loops cleanly.
 * Playwright is not a dependency: LAB_PLAYWRIGHT, else the prism-me install, else `playwright`.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { deflateRawSync } from 'node:zlib';

// the script's own place (process.argv[1]), not import.meta: the repo's linter reads .mjs as an older ecmaVersion
const root = join(dirname(process.argv[1]), '../..');
const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def; };
const port = +arg('port', '');
if (!Number.isInteger(port) || port <= 0) {
    console.error('--port is required: the dev server of your lane (node ./scripts/build.mjs -a virus-on-the-rock -p <port>); 1338 is Ludo\'s');
    process.exit(2);
}
const outDir = arg('out', join(root, 'src/apps/virus-on-the-rock/gallery/recordings'));
const startS = +arg('start', 40);
const seconds = +arg('seconds', 4);
const headed = argv.includes('--headed');
const W = 360, H = 240;

/** the preset names: the registry page's presets table (the registry spec keeps it complete) */
function allPresets() {
    const lines = readFileSync(join(root, 'src/apps/virus-on-the-rock/_spec/motion-registry.md'), 'utf8').split('\n');
    const at = lines.indexOf('<!-- registry:presets -->');
    if (at < 0) throw new Error('motion-registry.md has no presets table (<!-- registry:presets -->)');
    const names = [];
    for (let i = at + 3; i < lines.length && lines[i].startsWith('|'); i++) names.push(lines[i].split('|')[1].trim().replace(/`/g, ''));
    return names;
}
const presets = arg('presets', '') ? arg('presets', '').split(',') : allPresets();

const fragmentOf = preset => '#p=' + deflateRawSync(Buffer.from(JSON.stringify({ v: 1, preset, structure: { pdb: '2tbv' } }))).toString('base64url');

function loadPlaywright() {
    for (const spec of [process.env.LAB_PLAYWRIGHT, '/Users/ludovicautin/molstar-prism-me/node_modules/.pnpm/playwright@1.63.0/node_modules/playwright/index.js', 'playwright']) {
        if (!spec) continue;
        try { return createRequire(join(root, 'x.js'))(spec); } catch (e) { /* next */ }
    }
    throw new Error('playwright not found: set LAB_PLAYWRIGHT to its index.js');
}
const pw = loadPlaywright();
const chromium = pw.chromium || (pw.default && pw.default.chromium);

/** ffmpeg, if there is one: a stream copy that writes the duration and the seek index the recorder leaves out */
function remux(file) {
    const tmp = file + '.tmp.webm';
    try {
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-c', 'copy', tmp], { stdio: 'inherit' });
        renameSync(tmp, file);
    } catch (e) {
        if (existsSync(tmp)) unlinkSync(tmp);
        console.warn('  (no ffmpeg: the webm keeps no duration)');
    }
}

async function record(preset) {
    const browser = await chromium.launch({ headless: !headed, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
    try {
        const page = await browser.newPage({ viewport: { width: 720, height: 480 } });
        page.on('pageerror', e => console.error('  pageerror', e.message));
        await page.goto(`http://localhost:${port}/build/virus-on-the-rock/index.html${fragmentOf(preset)}`);
        await page.waitForFunction(() => !!window.__vorProbe, null, { timeout: 90000 });
        // the share link opened: the preset is the active one and the model has drawn
        await page.waitForFunction(p => window.__vorProbe.state.value.activePreset === p && (window.__vorProbe.viewer.plugin.canvas3d ? window.__vorProbe.viewer.plugin.canvas3d.getRenderObjects().length : 0) > 5, preset, { timeout: 240000, polling: 250 });
        await page.getByRole('button', { name: 'Zen', exact: true }).first().click({ timeout: 5000 }).catch(() => console.warn('  (no Zen button)'));
        await page.waitForTimeout(4000);

        const result = await page.evaluate(async ([audioUrl, startS, seconds, W, H]) => {
            const app = window.__vorProbe, m = app.viewer.plugin.managers.audioReactive, c3 = app.viewer.plugin.canvas3d;
            m.setParams({ stemModel: 'off' });
            // no axes helper, the camera on the whole model (the app frames on its own events; this is the same view for every preset)
            app.viewer.plugin.canvas3d.setProps({ camera: { helper: { axes: { name: 'off', params: {} } } } });
            // a motion loop's round starts at home (phase 0): the audio starts at the start of a round, so the recording shows motion
            const loop = m.state.motionLoop.value.kind;
            if (loop !== 'off') {
                const t0 = performance.now();
                while (performance.now() - t0 < 30000) {
                    const clk = m.loopClock;
                    if (clk.active !== 'off' && clk.phase < 0.03) break;
                    await new Promise(r => setTimeout(r, 20));
                }
            }
            await m.loadUrl(new URL(audioUrl, location.href).href, 'angine');
            const audio = m.state.audioPlayer.value;
            await new Promise(r => { audio.addEventListener('seeked', r, { once: true }); audio.currentTime = startS; });
            await m.play();
            // heard: the clip advanced past the start by a second
            for (let i = 0; i < 100 && !(audio.currentTime > startS + 1 && !audio.paused); i++) await new Promise(r => setTimeout(r, 100));
            if (!(audio.currentTime > startS + 1)) return { error: 'audio not heard' };
            // the camera. Where the preset has its own loop (tower, vortex, ...) the app has framed the loop's whole reach:
            // closer on the same target, the parts that fly out still in view. Otherwise the app's frame is for the Cycle's
            // reach and leaves a dot, so: on the model's own sphere
            const own = loop !== 'off' && loop !== 'cycle';
            const { state, viewport } = c3.camera;
            const dir = state.position.map((v, i) => v - state.target[i]), len = Math.hypot(...dir);
            const sphere = app.viewer.plugin.managers.structure.hierarchy.current.structures[0] && app.viewer.plugin.managers.structure.hierarchy.current.structures[0].cell.obj.data.boundary.sphere;
            if (own && sphere) {
                c3.camera.setState({ position: state.position.map((v, i) => state.target[i] + dir[i] * 0.75) }, 0);
            } else if (sphere) {
                const half = Math.min(state.fov, 2 * Math.atan(Math.tan(state.fov / 2) * (viewport.width / viewport.height))) / 2;
                const d = 1.55 * sphere.radius / Math.sin(half);
                const target = [...sphere.center];
                c3.camera.setState({ target, position: target.map((v, i) => v + dir[i] / len * d) }, 0);
            }
            await new Promise(r => setTimeout(r, 500));
            const small = document.createElement('canvas'); small.width = W; small.height = H;
            const ctx = small.getContext('2d');
            const src = c3.webgl.gl.canvas;
            const sub = c3.didDraw.subscribe(() => { ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, W, H); });
            const stream = small.captureStream(24);
            const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 200000 });
            const chunks = [];
            rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
            const stopped = new Promise(r => { rec.onstop = r; });
            rec.start(250);
            await new Promise(r => setTimeout(r, seconds * 500));
            const poster = small.toDataURL('image/jpeg', 0.72);
            await new Promise(r => setTimeout(r, seconds * 500));
            rec.stop();
            await stopped;
            sub.unsubscribe();
            const atS = audio.currentTime;
            m.stop();
            const blob = new Blob(chunks, { type: 'video/webm' });
            const bytes = new Uint8Array(await blob.arrayBuffer());
            let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            return { loop, video: btoa(bin), poster, atS };
        }, ['examples/angine.mp3', startS, seconds, W, H]);
        if (result.error) throw new Error(result.error);

        mkdirSync(outDir, { recursive: true });
        const webm = join(outDir, `${preset}.webm`);
        writeFileSync(webm, Buffer.from(result.video, 'base64'));
        remux(webm);
        writeFileSync(join(outDir, `${preset}.jpg`), Buffer.from(result.poster.split(',')[1], 'base64'));
        const kb = statSync(webm).size / 1024;
        console.log(`${preset}: ${kb.toFixed(0)} KB, loop ${result.loop}, ended at ${result.atS.toFixed(1)} s of the clip`);
        return kb;
    } finally {
        await browser.close();
    }
}

async function main() {
    let total = 0, failed = 0;
    for (const preset of presets) {
        try {
            total += await record(preset);
        } catch (e) {
            failed++;
            console.error(`${preset}: FAILED ${e.message.split('\n')[0]}`);
        }
    }
    console.log(`${presets.length - failed} of ${presets.length} recorded, ${total.toFixed(0)} KB webm in all`);
    process.exit(failed ? 1 : 0);
}

main();
