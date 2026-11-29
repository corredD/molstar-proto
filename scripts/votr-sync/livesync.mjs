#!/usr/bin/env node
/**
 * Stop finder for Virus on the Rock's stem events, in one run: a click track (a kick every 0.5 s, an 80 Hz tone under
 * it, generated in the page) plays with a stem model and an audio delay. Per frame it records what the kick route is
 * given (the stem events' kick value, whether events are live, the separator's coverage and holes, the headroom, the
 * frame step), per worker run its arrival, compute time and lost audio, and per tap block the input gaps. Reported: every
 * stretch over --gap seconds (0.6 by default: the kicks are 0.5 s apart) in which the heard time moved with no kick fired, with its cause named (the
 * stand-in because events were not live; a frame skipped or restarted the read span; the events not in the ring; ...).
 * Every kick of the track is a kick event, so a stretch with none is a stop of the signal.
 *
 * node scripts/votr-sync/livesync.mjs --port 1354 [--model htdemucs] [--delay 25] [--seconds 120] [--provider webgpu]
 *     [--headed] [--lookahead] [--gap 0.6] [--out file.json]
 * `--in file.json` analyses a saved run again. A headed Chrome renderer on this machine dies at random: the run is retried (--tries, 3 by default).
 * @author Ludovic Autin <autin@scripps.edu>
 */
import { readdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def; };
const port = +arg('port', '');
if (!Number.isInteger(port) || port <= 0) { console.error('--port is required (your lane\'s dev server)'); process.exit(2); }
const model = arg('model', 'htdemucs');
const delay = +arg('delay', 25);
const seconds = +arg('seconds', 120);
const provider = arg('provider', 'webgpu');
const gapS = +arg('gap', 0.6);
const tries = +arg('tries', 3);
const outFile = arg('out', '');
const inFile = arg('in', '');
const headed = argv.includes('--headed');
const lookahead = argv.includes('--lookahead');

function loadPlaywright() {
    try { return createRequire(join(process.cwd(), 'x.js'))('playwright'); } catch (e) { /* the npx cache */ }
    const root = join(homedir(), '.npm', '_npx');
    if (existsSync(root)) {
        for (const d of readdirSync(root)) {
            const p = join(root, d, 'node_modules', 'playwright');
            if (existsSync(p)) return createRequire(join(p, 'x.js'))('playwright');
        }
    }
    throw new Error('playwright not found: run `npx playwright --version` once');
}
const { chromium } = loadPlaywright();

async function once() {
    const browser = await chromium.launch({ headless: !headed, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
    try {
        const page = await browser.newPage();
        page.on('pageerror', e => console.error('pageerror', e.message));
        page.on('requestfailed', r => { if (!r.url().includes('radio-proxy')) console.error('request failed', r.url().slice(0, 140), r.failure() && r.failure().errorText); });
        await page.goto(`http://localhost:${port}/build/virus-on-the-rock/`);
        await page.waitForFunction(() => !!window.__vorProbe, null, { timeout: 60000 });
        await page.waitForTimeout(12000);
        return await page.evaluate(async ([model, delay, seconds, provider, lookahead]) => {
            const app = window.__vorProbe, m = app.viewer.plugin.managers.audioReactive;
            m.setParams({ stemModel: model, stemExecutionProvider: provider, stemDelaySeconds: delay, lookahead });
            let seed = 12345;
            const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
            const sr = 44100, n = Math.ceil((seconds + delay + 2) * sr), pcm = new Int16Array(n);
            for (let k = 0.25; k < seconds + delay + 2; k += 0.5) {
                const s0 = Math.round(k * sr);
                for (let i = 0; i < 0.3 * sr && s0 + i < n; i++) {
                    const t = i / sr;
                    const v = 0.8 * Math.sin(2 * Math.PI * 60 * t) * Math.exp(-t / 0.07) + (i < 0.002 * sr ? 0.3 * (rnd() * 2 - 1) : 0);
                    pcm[s0 + i] += Math.round(Math.max(-1, Math.min(1, v)) * 32767);
                }
            }
            for (let i = 0; i < n; i++) pcm[i] += Math.round(0.05 * Math.sin(2 * Math.PI * 80 * i / sr) * 32767);
            const head = new ArrayBuffer(44), dv = new DataView(head);
            const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
            w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
            dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
            w(36, 'data'); dv.setUint32(40, n * 2, true);
            await m.loadFile(new File([head, pcm.buffer], 'click.wav', { type: 'audio/wav' }));
            const ctx = m['audioContext'];
            for (let i = 0; i < 100 && !m['separator']; i++) await new Promise(r => setTimeout(r, 100));
            const sep = m['separator'];
            if (!sep) throw new Error('no separator');
            // as a listener does: the model is ready (loaded, its tap in place, warmed up on WebGPU) before the song plays
            // (a model that failed to load, a fetch dropped by the network: picked again, up to 3 times)
            for (let retry = 0, i = 0; i < 1800; i++) {
                const state = m.state.status.value.stemStatus.state;
                if (state === 'warming' || state === 'running') break;
                if (state === 'error') {
                    if (retry++ >= 3) break;
                    m.setParams({ stemModel: 'off' });
                    await new Promise(r => setTimeout(r, 1000));
                    m.setParams({ stemModel: model });
                }
                await new Promise(r => setTimeout(r, 100));
            }
            const T0 = performance.now();
            const frames = [], runs = [], inputs = [], statuses = [];
            // per frame: the events read
            const origSample = sep.sampleEvents.bind(sep);
            sep.sampleEvents = (at, dtMs, out, shift) => {
                const lastRead = sep.eventsReadUntil, readAt = sep.eventsReadAt;
                const restart = !Number.isFinite(lastRead) || !(at - readAt <= 0.25);
                const live = origSample(at, dtMs, out, shift);
                frames.push({ w: performance.now() - T0, at, live, kick: out.kick, restart, readStep: at - readAt, from: sep.eventsFrom, until: sep.eventsUntil, holes: sep.holeCount, head: sep.status.headroom, covered: sep.coveredUntil });
                return live;
            };
            const origSkip = sep.skipEvents.bind(sep);
            sep.skipEvents = () => { frames.push({ w: performance.now() - T0, skip: true }); origSkip(); };
            // the worker's runs
            const worker = sep.worker;
            const wm = worker.onmessage;
            worker.onmessage = e => {
                const d = e.data;
                if (d.type === 'stems') runs.push({ w: performance.now() - T0, ctx: ctx.currentTime, computeMs: d.computeMs, audioMs: d.audioMs, lostMs: d.lostMs || 0, from: d.events && d.events.from, until: d.events && d.events.until, kicks: d.events ? Array.from(d.events.kinds).filter(k => k === 0).length : -1, epoch: d.epoch });
                else statuses.push({ w: performance.now() - T0, type: d.type, state: d.state, message: d.message });
                wm(e);
            };
            // the tap's input blocks: a gap in their times is the window starting again
            const tap = sep.tap, tm = tap.port.onmessage;
            let expected = -1;
            tap.port.onmessage = e => {
                const { time, left, sampleRate } = e.data;
                if (expected >= 0 && Math.abs(time - expected) > 0.01) inputs.push({ w: performance.now() - T0, time, gap: time - expected });
                expected = time + left.length / sampleRate;
                tm(e);
            };
            await m.play();
            const a = m.state.audioPlayer.value;
            const startCtx = ctx.currentTime, startMedia = a.currentTime;
            await new Promise(done => { const f = () => a.currentTime < seconds + delay ? setTimeout(f, 200) : done(); f(); });
            const endCtx = ctx.currentTime;
            const status = m.state.status.value.stemStatus;
            m.stop();
            return { frames, runs, inputs, statuses, startCtx, startMedia, endCtx, status: `${status.state} ${status.message || ''}`, delay };
        }, [model, delay, seconds, provider, lookahead]);
    } finally {
        await browser.close().catch(() => { });
    }
}

function analyse(r) {
    const fr = r.frames.filter(f => !f.skip);
    const skips = r.frames.filter(f => f.skip).length;
    // heard time starts when the delay line has filled: the first frame with live events, or at - startCtx > 0 (the heard time is ctx - D)
    const out = { frames: fr.length, skips, runs: r.runs.length, tapGaps: r.inputs.length };
    // the heard time of the first frame: ctx time at play minus D is before the track; the track starts at heard time `startCtx`
    const t0 = r.startCtx; // heard time t0 is track time 0 (the audio element's media time 0 enters the graph at startCtx - startMedia)
    const dts = fr.slice(1).map((f, i) => f.w - fr[i].w);
    const sorted = [...dts].sort((a, b) => a - b);
    out.frameStepMs = { median: sorted[sorted.length >> 1], p99: sorted[Math.floor(sorted.length * 0.99)], max: sorted[sorted.length - 1], over250: dts.filter(d => d > 250).length };
    // the stretches: the heard time `at` (>= the first heard time of the track) moving on with no kick
    const stretches = [];
    let startI = -1, lastKickAt = NaN;
    const trackStart = t0 - 0; // frames before the first heard audio have at < the track's first sound; a kick every 0.5 s from t0 + 0.25
    for (let i = 0; i < fr.length; i++) {
        const f = fr[i];
        if (f.at < t0 + 0.5) continue; // before the track is heard
        if (f.kick > 0) {
            if (startI >= 0 && f.at - fr[startI].at > gapS) stretches.push([startI, i]);
            startI = -1; lastKickAt = f.at;
        } else if (startI < 0) {
            startI = Number.isFinite(lastKickAt) ? i : -1;
            if (startI < 0 && Number.isNaN(lastKickAt)) { lastKickAt = f.at; startI = i; }
        }
    }
    if (startI >= 0 && fr[fr.length - 1].at - fr[startI].at > gapS) stretches.push([startI, fr.length - 1]);
    // the coverage gaps: where a run's events start after the last one's end (the worker lost the audio between)
    const holes = [];
    for (let i = 1; i < r.runs.length; i++) {
        const p = r.runs[i - 1], c = r.runs[i];
        if (c.from != null && p.until != null && c.from > p.until + 1e-3) holes.push([p.until, c.from]);
    }
    out.holes = holes.length;
    out.stretches = stretches.map(([a, b]) => {
        const seg = fr.slice(a, b + 1);
        const live = seg.filter(f => f.live).length, restarts = seg.filter(f => f.restart).length;
        const lo = fr[a].at, hi = fr[b].at;
        const inHole = holes.some(([x, y]) => x < hi + 0.1 && y > lo - 0.1);
        const before = seg.some(f => f.at < f.from);
        const late = seg.some(f => f.at > f.until);
        const gapsIn = r.inputs.filter(x => x.time + 0.1 >= lo && x.time - 0.1 <= hi).length;
        let cause = 'detector: live, covered, no kick in the ring';
        if (restarts > 0) cause = 'read span restarted (a frame gap over 0.25 s)';
        else if (inHole) cause = 'hole: the worker lost the audio (no run covered it)';
        else if (gapsIn) cause = 'tap input gap: the window started again';
        else if (before) cause = 'before the first run\'s coverage (warm-up)';
        else if (late) cause = 'late: the run covering it had not arrived';
        return { fromAt: +(lo - t0).toFixed(3), toAt: +(hi - t0).toFixed(3), heardS: +(hi - lo).toFixed(2), wallMs: Math.round(fr[b].w - fr[a].w), live, frames: seg.length, restarts, tapGaps: gapsIn, headroom: [Math.min(...seg.map(f => (f.head === undefined ? 99 : f.head))).toFixed(2), Math.max(...seg.map(f => (f.head === undefined ? -99 : f.head))).toFixed(2)], cause };
    });
    const byCause = {};
    for (const s of out.stretches) byCause[s.cause] = (byCause[s.cause] || 0) + 1;
    out.byCause = byCause;
    const heardFrames = fr.filter(f => f.at >= t0 + 0.5);
    out.heardFrames = heardFrames.length;
    out.liveFrames = heardFrames.filter(f => f.live).length;
    out.runsSummary = { computeMsMedian: median(r.runs.map(x => x.computeMs)), computeMsMax: Math.max(0, ...r.runs.map(x => x.computeMs)), audioMs: median(r.runs.map(x => x.audioMs)), lostRuns: r.runs.filter(x => x.lostMs > 0).length, lostMsTotal: r.runs.reduce((s, x) => s + x.lostMs, 0), tapGapsOver250ms: r.inputs.filter(x => Math.abs(x.gap) > 0.25).length };
    const hd = heardFrames.map(f => f.head).filter(h => h !== undefined && Number.isFinite(h));
    out.headroom = { min: Math.min(...hd), median: median(hd), max: Math.max(...hd) };
    return out;
}
const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

async function main() {
let result;
if (inFile) result = JSON.parse(readFileSync(inFile, 'utf8'));
for (let t = 1; t <= tries && !result; t++) {
    try { result = await once(); } catch (e) { console.error(`try ${t} failed: ${e.message.split('\n')[0]}`); }
}
if (!result) process.exit(1);
if (outFile && !inFile) writeFileSync(outFile, JSON.stringify(result));
console.log(`click track, ${model} on ${provider}, delay ${delay} s, ${seconds} s: ${result.status}`);
const a = analyse(result);
console.log(JSON.stringify({ ...a, stretches: undefined }));
console.log(`${a.stretches.length} stretches over ${gapS} s with no kick:`);
for (const s of a.stretches) console.log(' ', JSON.stringify(s));
console.log('runs (arrival, compute/audio, lost):', result.runs.map(r => `${(r.w / 1000).toFixed(1)}s ${(r.computeMs / 1000).toFixed(2)}/${(r.audioMs / 1000).toFixed(2)}${r.lostMs ? ' LOST ' + Math.round(r.lostMs) : ''}`).join(' | '));
if (result.inputs.length) console.log('tap input gaps:', JSON.stringify(result.inputs.slice(0, 20)));
}

main().catch(e => { console.error(e); process.exit(1); });
