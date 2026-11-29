#!/usr/bin/env node
/**
 * Sync check of what moves on screen against the stem you hear, on a real song, over several plays. The song plays with a
 * stem model and an audio delay, Drums & Bass Burst, one stem speaker on. A silent script processor taps that stem as heard
 * (after its gain, on the context clock, as listensync does) and finds its onsets (a block rms over its slow average, walked back to the attack's start). Per
 * frame the page records the context time leaving the speakers (getOutputTimestamp, aged to now: the heard time of the
 * frame), the value of every route of that stem, the symAxis drive, the stem's meter and the separator's status.
 * Reported, per play and per minute: each heard onset's offset to the nearest route peak (heard time of the frame minus
 * the onset: the median and p5/p95, in ms; the per-onset figure is noisy, the best lag per 30 s window is the headline), a linear fit of the offset over time (the drift in ms/min), any step (a jump of the
 * minute's median over one frame), the separator's lost/late/headroom, and the frames over 50 ms.
 *
 * node scripts/votr-sync/heardsync.mjs --port 1355 [--listen drums|bass|other|vocals] [--plays 2] [--seconds 313]
 *     [--delay 25] [--model htdemucs] [--provider webgpu] [--url examples/angine.mp3] [--out run.json] [--in run.json]
 *     [--frame 17] [--headless]
 * `--seconds` stops a play early (60 for an iteration run). `--in` analyses a saved run again.
 * Headed Chrome, no background throttling: the window must stay visible (a throttled page is not a measurement).
 * @author Ludovic Autin <autin@scripps.edu>
 */
import { readdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { loadavg } from 'node:os';

const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def; };
const inFile = arg('in', '');
const port = +arg('port', '');
if (!inFile && (!Number.isInteger(port) || port <= 0)) { console.error('--port is required (your lane\'s dev server)'); process.exit(2); }
const listen = arg('listen', 'drums');
const plays = +arg('plays', 2);
const seconds = +arg('seconds', 313);
const delay = +arg('delay', 25);
const model = arg('model', 'htdemucs');
const provider = arg('provider', 'webgpu');
const url = arg('url', 'examples/angine.mp3');
const outFile = arg('out', '');
const frameMs = +arg('frame', 17);
const headless = argv.includes('--headless');
const seek2 = +arg('seek2', 0);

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

async function measure() {
    const { chromium } = loadPlaywright();
    const browser = await chromium.launch({ headless, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'] });
    try {
        const page = await browser.newPage();
        page.on('pageerror', e => console.error('pageerror', e.message));
        await page.goto(`http://localhost:${port}/build/virus-on-the-rock/`);
        await page.waitForFunction(() => !!window.__vorProbe, null, { timeout: 60000 });
        await page.waitForTimeout(12000);
        return await page.evaluate(async ([model, provider, delay, url, listen, plays, seconds, seek2]) => {
            const app = window.__vorProbe, m = app.viewer.plugin.managers.audioReactive;
            m.setParams({ stemModel: model, stemExecutionProvider: provider, stemDelaySeconds: delay, lookahead: false });
            await app.applyAudioPreset('drums-bass-burst');
            await m.loadUrl(url);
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
            const ctx = m['audioContext'], player = m['stemPlayer'];
            const routes = m.state.routes.value.map(r => ({ id: r.id, source: r.source, target: r.target, mode: r.mode, standIn: !!r.standIn }));
            // the tap: the stem as heard, after its gain; the rms of every block with its context time (onsets are found after)
            const blocks = [];
            const proc = ctx.createScriptProcessor(256, 1, 1);
            let on = false;
            proc.onaudioprocess = e => {
                if (!on) return;
                const d = e.inputBuffer.getChannelData(0);
                let sum = 0;
                for (let i = 0; i < d.length; i++) sum += d[i] * d[i];
                blocks.push(e.playbackTime, Math.sqrt(sum / d.length));
            };
            // the drums are tapped through a low pass (the kicks: the hats and snares do not move the kick route); the others as heard
            if (listen === 'drums') {
                const lp = ctx.createBiquadFilter();
                lp.type = 'lowpass'; lp.frequency.value = 150; lp.Q.value = 0.7;
                player['gains'][listen].connect(lp);
                lp.connect(proc);
            } else player['gains'][listen].connect(proc);
            proc.connect(ctx.destination);
            const frames = [], starts = [];
            let recording = false, T0 = performance.now();
            const stemIndex = ['drums', 'bass', 'other', 'vocals'].indexOf(listen);
            const loop = () => {
                if (recording) {
                    const ts = ctx.getOutputTimestamp();
                    const age = (performance.now() - ts.performanceTime) / 1000;
                    const st = m.state.status.value.stemStatus;
                    const rv = m.routeValues;
                    frames.push([performance.now() - T0, ctx.currentTime, ts.contextTime > 0 ? ts.contextTime + age : NaN, ctx.outputLatency, m.drives.symAxis, m.stems[listen],
                        st.headroom === undefined ? NaN : st.headroom, st.lostMs || 0, st.lateMs || 0, ...routes.map(r => rv.get(r.id) || 0)]);
                }
                requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
            on = true; recording = true; T0 = performance.now();
            m.setStemListen(listen, true);
            for (let p = 0; p < plays; p++) {
                await m.play();
                const a = m.state.audioPlayer.value;
                starts.push({ ctx: ctx.currentTime, perf: performance.now() - T0 });
                await new Promise(done => { const f = () => (a.ended || a.currentTime >= seconds) ? done() : setTimeout(f, 200); f(); });
                // the end of the song, then the delay line's tail plays out before the next play
                a.pause();
                await new Promise(r => setTimeout(r, (delay + 2) * 1000));
                a.currentTime = seek2;
            }
            recording = false; on = false;
            m.stop();
            return { seek2, frames, blocks, blockSeconds: 256 / ctx.sampleRate, starts, routes, delay, listen, stemIndex, model, provider, seconds, plays };
        }, [model, provider, delay, url, listen, plays, seconds, seek2]);
    } finally {
        await browser.close().catch(() => { });
    }
}

const med = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const pct = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const f1 = x => Number.isFinite(x) ? x.toFixed(1) : 'n/a';
/** least squares slope of y on x */
function slope(xs, ys) {
    const n = xs.length; if (n < 3) return NaN;
    const mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
    return den > 0 ? num / den : NaN;
}

const FrameCols = 9;
/**
 * The onsets of a stem's block rms, [time, rms, ...] flat: a block over twice the slow average of the rms (0.3 s) and over a floor
 * (a refractory time of 0.1 s), then walked back to the first block under a fifth of the attack's peak (the next 6 blocks), so the time
 * is the attack's start, not when a threshold was crossed (which trails it by a block or two and by more on a soft attack)
 */
export function findOnsets(blocks, dt) {
    const n = blocks.length >> 1, out = [];
    let slow = 0, last = -1;
    for (let i = 0; i < n; i++) {
        const t = blocks[2 * i], rms = blocks[2 * i + 1];
        if (rms > 0.012 && rms > 2.2 * slow + 0.004 && t - last > 0.1) {
            let peak = rms;
            for (let j = i + 1; j < Math.min(n, i + 7); j++) peak = Math.max(peak, blocks[2 * j + 1]);
            let k = i;
            while (k > 0 && i - k < 10 && blocks[2 * (k - 1) + 1] >= 0.2 * peak) k--;
            out.push(blocks[2 * k]);
            last = t;
        }
        slow += (rms - slow) * Math.min(1, dt / 0.3);
    }
    return out;
}
function analyse(r) {
    const { frames, starts, routes, delay: D } = r;
    const onsets = findOnsets(r.blocks, r.blockSeconds);
    // the columns: 0 wall ms, 1 ctx now, 2 heard ctx, 3 outputLatency, 4 symAxis, 5 stem meter, 6 headroom, 7 lost, 8 late, 9.. the routes
    const series = [{ name: 'symAxis', col: 4 }, ...routes.map((rt, i) => ({ name: `${rt.source}->${rt.target}`, col: FrameCols + i, source: rt.source, standIn: rt.standIn || rt.source === 'stemDrums' || rt.source === 'stemBass' }))]
        .filter(s => s.name === 'symAxis' || s.source.startsWith('stem'));
    const stemRoutes = series.filter(s => s.name === 'symAxis' || (s.source !== undefined && ownsStem(s.source, r.listen)));
    const out = { frames: frames.length, onsets: onsets.length, series: [] };
    const wall = frames.map(f => f[0]);
    const dts = wall.slice(1).map((w, i) => w - wall[i]);
    out.framesOver50 = dts.filter(d => d > 50).length;
    out.frameMedianMs = med(dts);
    // getOutputTimestamp returns junk across the pause between plays: a heard time more than 0.5 s from the context's is dropped
    const heardCtx = frames.map(f => Math.abs(f[1] - f[2]) < 0.5 ? f[2] : NaN);
    for (const s of stemRoutes) {
        const vals = frames.map(f => f[s.col]);
        const top = pct(vals.filter(v => v > 0), 0.9);
        const rows = []; // [onset ctx, offset ms, play]
        // the route's peaks: local maxima of the value over 2 frames each side, over a quarter of its own 90th percentile
        const peaks = [];
        for (let i = 2; i < frames.length - 2; i++) {
            const v = vals[i];
            if (v > 0.25 * top && v >= vals[i - 1] && v >= vals[i - 2] && v > vals[i + 1] && v > vals[i + 2] && Number.isFinite(heardCtx[i])) peaks.push(heardCtx[i]);
        }
        let unmatched = 0;
        for (const T of onsets) {
            // the nearest peak within 0.2 s of the heard onset, either side
            let best = NaN;
            for (const h of peaks) if (Math.abs(h - T) < 0.2 && !(Math.abs(h - T) >= Math.abs(best - T))) best = h;
            if (!Number.isFinite(best)) { unmatched++; continue; }
            // a play: the last start at or before this onset (heard music begins D after the play started)
            let play = 0;
            for (let p = 0; p < starts.length; p++) if (T >= starts[p].ctx + D - 1) play = p;
            rows.push([T, (best - T) * 1000, play]);
        }
        const res = { name: s.name, standIn: !!s.standIn, matched: rows.length, unmatched, median: med(rows.map(x => x[1])), p5: pct(rows.map(x => x[1]), 0.05), p95: pct(rows.map(x => x[1]), 0.95), plays: [] };
        for (let p = 0; p < starts.length; p++) {
            const pr = rows.filter(x => x[2] === p);
            const t0 = starts[p].ctx + D;
            const minutes = [];
            for (const x of pr) { const k = Math.floor((x[0] - t0) / 60); (minutes[k] = minutes[k] || []).push(x[1]); }
            const perMinute = minutes.map((a, k) => a ? { minute: k, n: a.length, median: med(a), p5: pct(a, 0.05), p95: pct(a, 0.95) } : { minute: k, n: 0 });
            const meds = perMinute.filter(x => x.n >= 5).map(x => x.median);
            let step = 0;
            for (let i = 1; i < meds.length; i++) step = Math.max(step, Math.abs(meds[i] - meds[i - 1]));
            res.plays.push({
                play: p, n: pr.length, median: med(pr.map(x => x[1])), p5: pct(pr.map(x => x[1]), 0.05), p95: pct(pr.map(x => x[1]), 0.95),
                driftMsPerMin: slope(pr.map(x => (x[0] - t0) / 60), pr.map(x => x[1])), maxMinuteStepMs: step, perMinute,
            });
        }
        // the drift over every play: the offset against the time since the first play's heard start
        const t00 = starts[0].ctx + D;
        // the lag that best lines the route up with the heard onsets, per 30 s window: the sum of the route's value (linear between
        // the frames) at onset + lag, over lags of -150 to 150 ms; robust to onsets the route does not answer (a kick route
        // against a tap that also hears a bass) where the nearest peak is not
        const valueAt = (h, from) => {
            let lo = from.i;
            while (lo < frames.length - 2 && !(heardCtx[lo + 1] > h)) lo++;
            from.i = lo;
            const a = heardCtx[lo], b = heardCtx[lo + 1];
            if (!(b > a)) return vals[lo];
            return vals[lo] + (vals[lo + 1] - vals[lo]) * Math.min(1, Math.max(0, (h - a) / (b - a)));
        };
        const lagOf = ons => {
            let bestLag = NaN, bestSum = -Infinity;
            const sums = [];
            for (let lag = -150; lag <= 150; lag += 5) {
                const from = { i: 0 };
                let sum = 0;
                for (const T of ons) sum += valueAt(T + lag / 1000, from);
                sums.push(sum);
                if (sum > bestSum) { bestSum = sum; bestLag = lag; }
            }
            return bestSum > 0 ? bestLag : NaN;
        };
        const firstFinite = heardCtx.findIndex(Number.isFinite);
        res.windows = [];
        for (let p = 0; p < starts.length; p++) {
            const t0 = starts[p].ctx + D;
            for (let k = 0; ; k++) {
                const ons = onsets.filter(T => T >= t0 + k * 30 && T < t0 + (k + 1) * 30).sort((x, y) => x - y);
                if (k * 30 > seconds + 1) break;
                if (ons.length >= 15 && firstFinite >= 0) res.windows.push({ play: p, t: (t0 + k * 30 - starts[p].ctx - D) / 60, lag: lagOf(ons), n: ons.length });
            }
        }
        // per play: the windows' slope; and play 1 against play 2 by song time (window k with window k): if they follow each other the
        // trend is the song's content (attack shapes), not the clock, which does not start again with the song
        res.playSlopes = starts.map((_, p) => { const w = res.windows.filter(x => x.play === p && Number.isFinite(x.lag)); return slope(w.map(x => x.t), w.map(x => x.lag)); });
        const byPlay = starts.map((_, p) => res.windows.filter(x => x.play === p));
        // by song time (a play after the first starts --seek2 s in): window of play 2 at song time x against play 1's at x
        const seek = r.seek2 || 0, songT = (w, p) => Math.round((w.t * 60 + (p > 0 ? seek : 0)) / 30);
        res.playDiff = byPlay.length > 1 ? byPlay[1].map(w2 => { const w1 = byPlay[0].find(w => songT(w, 0) === songT(w2, 1)); return w1 && Number.isFinite(w1.lag) && Number.isFinite(w2.lag) ? w2.lag - w1.lag : NaN; }).filter(Number.isFinite) : [];
        const good = res.windows.filter(w => Number.isFinite(w.lag));
        res.lagMedian = med(good.map(w => w.lag));
        res.lagDrift = slope(good.map(w => w.t), good.map(w => w.lag));
        res.driftAllMsPerMin = slope(rows.map(x => (x[0] - t00) / 60), rows.map(x => x[1]));
        out.series.push(res);
    }
    // routes of what is not heard (another stem, a band): frames with a value after the mix is muted (the first 30 s of a play's heard
    // time are skipped: the model's start-up, the mix is heard until the first chunk); expected 0 with the stem speaker on
    out.notHeard = routes.map((rt, i) => ({ rt, col: FrameCols + i })).filter(x => !ownsStem(x.rt.source, r.listen)).map(({ rt, col }) => {
        let n = 0, nonzero = 0, peak = 0;
        for (let i = 0; i < frames.length; i++) {
            const t = frames[i][1];
            if (!starts.some(st => t >= st.ctx + D + 30 && t < st.ctx + D + r.seconds + 1)) continue;
            n++;
            if (frames[i][col] > 0) { nonzero++; peak = Math.max(peak, frames[i][col]); }
        }
        return { name: `${rt.source}->${rt.target}`, frames: n, nonzero, peak };
    });
    // the separator's status over time, per minute of wall time
    const status = [];
    for (const f of frames) {
        const k = Math.floor(f[0] / 60000);
        const e = status[k] = status[k] || { minute: k, lostMax: 0, lateMax: 0, headroomMin: Infinity };
        e.lostMax = Math.max(e.lostMax, f[7]); e.lateMax = Math.max(e.lateMax, f[8]);
        if (Number.isFinite(f[6])) e.headroomMin = Math.min(e.headroomMin, f[6]);
    }
    out.status = status.filter(Boolean);
    out.outputLatencyMs = med(frames.map(f => f[3] * 1000));
    return out;
}

/** whether a route's source is a stem's (stemDrums, stemKick and stemSnare are the drums'; stemBass and stemBassNote the bass's) */
function ownsStem(source, stem) {
    return { drums: ['stemDrums', 'stemKick', 'stemSnare'], bass: ['stemBass', 'stemBassNote'], other: ['stemOther'], vocals: ['stemVocals'] }[stem].includes(source);
}

async function main() {
    let result;
    if (inFile) result = JSON.parse(readFileSync(inFile, 'utf8'));
    else {
        for (let t = 1; t <= 2 && !result; t++) {
            try { result = await measure(); } catch (e) { console.error(`try ${t} failed: ${e.message.split('\n')[0]}`); }
        }
    }
    if (!result) process.exit(1);
    if (outFile && !inFile) writeFileSync(outFile, JSON.stringify(result));
    const a = analyse(result);
    console.log(`load average ${loadavg().map(x => x.toFixed(1)).join(' ')} (now; a loaded machine slows the frames)`);
    console.log(`${url}: ${result.model} on ${result.provider}, delay ${result.delay} s, ${result.listen} speaker on, ${result.plays} plays of ${result.seconds} s; ${a.frames} frames (median step ${f1(a.frameMedianMs)} ms, ${a.framesOver50} over 50 ms), ${a.onsets} heard ${result.listen} onsets, output latency ${f1(a.outputLatencyMs)} ms`);
    for (const s of a.series) {
        console.log(`${s.name}: ${s.matched} onsets with a peak within 0.2 s (${s.unmatched} without); offset (route peak minus heard onset) median ${f1(s.median)} ms, p5 ${f1(s.p5)}, p95 ${f1(s.p95)}; drift over all plays ${f1(s.driftAllMsPerMin)} ms/min`);
        for (const p of s.plays) {
            console.log(`  play ${p.play + 1}: n ${p.n}, median ${f1(p.median)} ms, p5 ${f1(p.p5)}, p95 ${f1(p.p95)}, drift ${f1(p.driftMsPerMin)} ms/min, largest step between minutes ${f1(p.maxMinuteStepMs)} ms (${p.maxMinuteStepMs > frameMs ? 'STEP' : 'no step'})`);
            console.log(`    per minute: ${p.perMinute.map(x => x.n ? `${x.minute}: ${f1(x.median)} [${f1(x.p5)}, ${f1(x.p95)}] n${x.n}` : `${x.minute}: none`).join(' | ')}`);
        }
        console.log(`  best lag per 30 s window (route peak minus heard onset, 5 ms steps): median ${f1(s.lagMedian)} ms, drift ${f1(s.lagDrift)} ms/min; ${s.windows.map(w => `p${w.play + 1}@${w.t.toFixed(1)}m ${f1(w.lag)}`).join(' ')}`);
        console.log(`  windowed drift per play: ${s.playSlopes.map(v => f1(v)).join(', ')} ms/min; play 2 minus play 1 by song time: mean ${f1(s.playDiff.reduce((a, b) => a + b, 0) / (s.playDiff.length || NaN))} ms, max |${f1(Math.max(0, ...s.playDiff.map(Math.abs)))}| ms over ${s.playDiff.length} windows (small: the trend follows the song, not the clock)`);
        if (s.standIn) { console.log('  stand-in route: rests at 0 while the stem events are live (expected, not measured)'); continue; }
        const pass = Math.abs(s.lagMedian) <= frameMs && !(Math.abs(s.lagDrift) >= 2) && s.plays.every(p => !(p.maxMinuteStepMs > frameMs));
        console.log(`  ${pass ? 'PASS' : 'FAIL'} (median within ${frameMs} ms, drift under 2 ms/min, no step)`);
    }
    console.log(`routes of what is not heard, frames with a value after the mix is muted: ${a.notHeard.map(x => `${x.name} ${x.nonzero}/${x.frames} (peak ${x.peak.toFixed(2)})`).join(', ')}`);
    console.log('separator per minute (wall): ' + a.status.map(e => `${e.minute}: lost ${e.lostMax.toFixed(0)} ms, late ${e.lateMax.toFixed(0)} ms, headroom min ${f1(e.headroomMin)} s`).join(' | '));
}

main().catch(e => { console.error(e); process.exit(1); });
