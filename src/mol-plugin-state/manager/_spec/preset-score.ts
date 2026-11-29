/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * The preset scorer: a preset's routes and analysis run over a clip through the offline pipeline
 * (audio-pipeline-helper.ts, the real manager tick), and each target a route drives is measured: how much of the time
 * the music plays it is active, saturated, or dead, its valley/peak, and how it follows the clip. Not a spec itself.
 *
 * Definitions (lane votr/presets; recorded in progress/2026-11-28-presets.md, Decided):
 * - music frames: the frame's 50 ms RMS is within 40 dB of the clip's median RMS (gaps and fade-outs do not count);
 * - cap of a target: the sum of its enabled routes' floors plus the gains of the routes acting: with stem events live
 *   (`events`) the event routes and the non-stand-ins, without them the stand-ins and the non-event routes (a stem
 *   level route counts at its full gain either way: its stand-in value is weak, so a sway cap that holds one is high). Saturated: drive >=
 *   0.9 cap on a music frame. Pinned: the same held for 0.5 s or more (a peak touching the cap is not a virus pinned
 *   at full). Dead (sway targets): drive - sum of floors < 0.05 sum of gains on a music frame (a floor hides a dead
 *   route). Frozen (hit targets, where a drive is at rest between hits by design): the share of 2 s windows of music
 *   with two or more reference onsets and no drive event;
 * - hit target (a route in Hits mode or on an event source): the drive's events (rise of 10 % of its p99, peaks 70 ms
 *   apart) against the reference onsets, stem-study's matcher (30 ms early, 120 ms late), its valley/peak between hits
 *   and the Spearman correlation of hit height with hit strength; the reference is the study's real kicks (angine) or
 *   a proxy computed from the raw audio, a log-flux peak picker that shares nothing with the app's band onsets;
 * - sway target (a Level route): Pearson correlation with the clip's smoothed RMS, lag searched over +-2 frames;
 * - flashes per second of `background` and `illumination`: drive peaks over 0.3 cap per music second.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AudioReactiveAnimationManagerValues } from '../audio-reactive-animation';
import { AudioRoute, AudioRouteTarget, isStemEventSource } from '../audio-routing';
import { AudioPipelineTrace, AudioSignal, runAudioPipeline } from './audio-pipeline-helper';

export type ScoreClip = {
    name: string, sampleRate: number, samples: Float32Array,
    /** the reference onsets, seconds in the clip, and each one's strength (the study's kicks and their dB) */
    refOnsetsS?: readonly number[], refStrength?: readonly number[],
};

export type TargetScore = {
    target: AudioRouteTarget, kind: 'hit' | 'sway',
    cap: number, floors: number, gains: number,
    /** shares of the music frames */
    active: number, saturated: number, pinned: number, dead: number,
    /** hit target: share of the 2 s windows with reference onsets that have no drive event */
    frozen?: number,
    /** p10 / p99 of the drive over the music frames */
    valleyPeak: number,
    /** hit target: share of reference onsets with a drive event, share of drive events with no onset, hit-strength rho */
    hitRate?: number, extra?: number, strengthRho?: number,
    /** sway target: Pearson rho with the RMS envelope, best of +-2 frames. Hit targets: with the onset train */
    rho: number,
    /** background / illumination only: flashes per music second */
    flashesPerS?: number,
};

export type PresetClipScore = { clip: string, frames: number, musicShare: number, targets: TargetScore[] };

// ---- the reference: a log-flux onset curve and its peaks, from the raw audio ----

function fft(re: Float64Array, im: Float64Array) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
        const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
        for (let i = 0; i < n; i += len) {
            let cr = 1, ci = 0;
            for (let k = 0; k < len / 2; k++) {
                const a = i + k, b = a + len / 2;
                const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
                re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
                const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
            }
        }
    }
}

/** half-wave log-magnitude flux, one value per hop (10 ms): the onset strength curve of the raw audio */
export function logFlux(samples: Float32Array, sr: number) {
    const win = 1024, hop = Math.round(sr / 100), bins = win / 2;
    const frames = Math.max(0, Math.floor((samples.length - win) / hop));
    const re = new Float64Array(win), im = new Float64Array(win);
    const hann = Float64Array.from({ length: win }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / win));
    let prev = new Float64Array(bins);
    const cur = new Float64Array(bins);
    const flux = new Float64Array(frames);
    for (let f = 0; f < frames; f++) {
        for (let i = 0; i < win; i++) { re[i] = samples[f * hop + i] * hann[i]; im[i] = 0; }
        fft(re, im);
        let s = 0;
        for (let k = 1; k < bins; k++) {
            cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k]) / win * 4);
            s += Math.max(0, cur[k] - prev[k]);
        }
        flux[f] = f === 0 ? 0 : s;
        prev = Float64Array.from(cur);
    }
    return { flux, hopS: hop / sr, offsetS: (win / 2) / sr };
}

/** peaks of the flux: local maxima over +-60 ms above the local mean + 1.2 sd (1.5 s window), at least 80 ms apart */
export function referenceOnsets(samples: Float32Array, sr: number) {
    const { flux, hopS, offsetS } = logFlux(samples, sr);
    const times: number[] = [], strength: number[] = [];
    const half = Math.round(0.06 / hopS), w = Math.round(0.75 / hopS);
    let last = -1;
    for (let i = 1; i < flux.length - 1; i++) {
        let isMax = true;
        for (let j = Math.max(0, i - half); j <= Math.min(flux.length - 1, i + half); j++) if (flux[j] > flux[i]) { isMax = false; break; }
        if (!isMax) continue;
        let m = 0, c = 0;
        for (let j = Math.max(0, i - w); j < Math.min(flux.length, i + w); j++) { m += flux[j]; c++; }
        m /= c;
        let v = 0;
        for (let j = Math.max(0, i - w); j < Math.min(flux.length, i + w); j++) v += (flux[j] - m) ** 2;
        const sd = Math.sqrt(v / c);
        if (flux[i] < m + 1.2 * sd) continue;
        if (last >= 0 && i - last < Math.round(0.08 / hopS)) continue;
        last = i;
        times.push(i * hopS + offsetS); strength.push(flux[i]);
    }
    return { times, strength };
}

/** what a clip is made of, for describing it: onsets per second, spectral centroid (Hz), a tempo from the onset autocorrelation (BPM) */
export function describeClip(samples: Float32Array, sr: number) {
    const { flux, hopS } = logFlux(samples, sr);
    const ref = referenceOnsets(samples, sr);
    let best = 0, bestLag = 0;
    const mean = flux.reduce((a, b) => a + b, 0) / flux.length;
    for (let lag = Math.round(60 / 200 / hopS); lag <= Math.round(60 / 60 / hopS); lag++) {
        let s = 0;
        for (let i = lag; i < flux.length; i++) s += (flux[i] - mean) * (flux[i - lag] - mean);
        if (s > best) { best = s; bestLag = lag; }
    }
    const win = 2048, re = new Float64Array(win), im = new Float64Array(win);
    let num = 0, den = 0;
    for (let s0 = 0; s0 + win < samples.length; s0 += sr) {
        for (let i = 0; i < win; i++) { re[i] = samples[s0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / win)); im[i] = 0; }
        fft(re, im);
        for (let k = 1; k < win / 2; k++) { const m = Math.hypot(re[k], im[k]); num += m * k * sr / win; den += m; }
    }
    const rms = Math.sqrt(samples.reduce((a, b) => a + b * b, 0) / samples.length);
    return { seconds: samples.length / sr, onsetsPerS: ref.times.length / (samples.length / sr), centroidHz: den > 0 ? num / den : 0, tempoBpm: bestLag ? 60 / (bestLag * hopS) : 0, rms };
}

// ---- measuring a drive ----

function percentile(a: ArrayLike<number>, p: number) {
    const s = Array.from(a).sort((x, y) => x - y);
    return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0;
}

function pearson(a: ArrayLike<number>, b: ArrayLike<number>, mask: Uint8Array) {
    let n = 0, sa = 0, sb = 0;
    for (let i = 0; i < a.length; i++) if (mask[i]) { n++; sa += a[i]; sb += b[i]; }
    if (n < 3) return 0;
    const ma = sa / n, mb = sb / n;
    let c = 0, va = 0, vb = 0;
    for (let i = 0; i < a.length; i++) if (mask[i]) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; }
    return va > 0 && vb > 0 ? c / Math.sqrt(va * vb) : 0;
}

function ranks(a: number[]) {
    const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
    const r = new Array<number>(a.length);
    idx.forEach(([, i], k) => { r[i] = k; });
    return r;
}
function spearman(a: number[], b: number[]) {
    if (a.length < 5) return NaN;
    const ra = ranks(a), rb = ranks(b), m = new Uint8Array(a.length).fill(1);
    return pearson(ra, rb, m);
}

/** the drive's events: rises of 10 % of the p99 over 3 frames, local maxima over +-70 ms, each at the max within 250 ms */
export function driveEvents(x: ArrayLike<number>, fps: number, musicMask?: Uint8Array) {
    const p99 = percentile(x, 0.99);
    if (!(p99 > 0)) return [];
    const thr = 0.1 * p99, loc = Math.max(1, Math.round(0.07 * fps)), reach = Math.round(0.25 * fps);
    const rise = new Float64Array(x.length);
    for (let i = 3; i < x.length; i++) rise[i] = x[i] - x[i - 3];
    const peaks: number[] = [];
    for (let i = 3; i < x.length; i++) {
        if (rise[i] < thr || (musicMask && !musicMask[i])) continue;
        let isMax = true;
        for (let j = Math.max(0, i - loc); j <= Math.min(x.length - 1, i + loc); j++) if (rise[j] > rise[i]) { isMax = false; break; }
        if (!isMax) continue;
        let jb = i;
        for (let j = i; j <= Math.min(x.length - 1, i + reach); j++) if (x[j] > x[jb]) jb = j;
        if (peaks.length && jb - peaks[peaks.length - 1] < loc) continue;
        peaks.push(jb);
    }
    return peaks;
}

/** stem-study's matcher: a drive event within [-30 ms, +120 ms] of an onset, each event used once */
function matchEvents(evT: number[], refT: readonly number[]) {
    const used = new Uint8Array(evT.length), hit = new Uint8Array(refT.length);
    refT.forEach((r, k) => {
        let best = -1;
        for (let j = 0; j < evT.length; j++) {
            if (evT[j] < r - 0.03) continue;
            if (evT[j] > r + 0.12) break;
            if (!used[j] && (best < 0 || Math.abs(evT[j] - r) < Math.abs(evT[best] - r))) best = j;
        }
        if (best >= 0) { used[best] = 1; hit[k] = 1; }
    });
    return { hit, used };
}

export type ScoreOptions = {
    analysis: Partial<AudioReactiveAnimationManagerValues>,
    frameMs?: number,
    /** the run was delayed by this many frames (a stem delay): the drives are read from there */
    shiftFrames?: number,
    /** a pipeline run already made (with stems): scored instead of running the mix */
    trace?: AudioPipelineTrace,
    stemDelayS?: number,
    /** stem events are live in the run (a model): the cap counts the event routes, not the stand-ins; else the stand-ins, not the event routes */
    events?: boolean,
};

/**
 * Scores `routes` over `clip`. `frames` is the clip's frames (the trace may be longer by the delay, read from
 * `shiftFrames`)
 */
export function scoreRoutes(clip: ScoreClip, routes: readonly AudioRoute[], opts: ScoreOptions): PresetClipScore {
    const frameMs = opts.frameMs ?? 16;
    const fps = 1000 / frameMs;
    const signal: AudioSignal = { name: clip.name, sampleRate: clip.sampleRate, samples: clip.samples };
    const shift = opts.shiftFrames ?? 0;
    const clipS = clip.samples.length / clip.sampleRate;
    const trace = opts.trace ?? runAudioPipeline(signal, routes, { analysis: opts.analysis, beatThreshold: 1.1, frameMs, durationS: clipS });
    const n = Math.floor(clipS * fps);
    const tf = (i: number) => (i + 1) / fps;

    // music frames: 50 ms RMS within 40 dB of the median
    const win = Math.round(0.05 * clip.sampleRate);
    const db = new Float64Array(n);
    const rmsLin = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const end = Math.min(clip.samples.length, Math.round(tf(i) * clip.sampleRate)), start = Math.max(0, end - win);
        let s = 0;
        for (let j = start; j < end; j++) s += clip.samples[j] * clip.samples[j];
        const rms = Math.sqrt(s / Math.max(1, end - start));
        rmsLin[i] = rms; db[i] = 20 * Math.log10(rms + 1e-9);
    }
    const med = percentile(db, 0.5);
    const mask = new Uint8Array(n);
    let musicN = 0;
    for (let i = 0; i < n; i++) if (db[i] > med - 40) { mask[i] = 1; musicN++; }
    // the RMS envelope smoothed over 200 ms, for the sway correlation
    const env = new Float64Array(n);
    let e = 0; const a = 1 - Math.exp(-frameMs / 200);
    for (let i = 0; i < n; i++) { e += (rmsLin[i] - e) * a; env[i] = e; }

    // the reference onsets and an onset train (impulses decaying over 120 ms)
    const ref = clip.refOnsetsS ? { times: [...clip.refOnsetsS], strength: [...(clip.refStrength ?? clip.refOnsetsS.map(() => 1))] } : referenceOnsets(clip.samples, clip.sampleRate);
    const train = new Float64Array(n);
    ref.times.forEach((t, k) => {
        const i0 = Math.floor(t * fps);
        for (let i = Math.max(0, i0); i < Math.min(n, i0 + Math.round(0.5 * fps)); i++) train[i] = Math.max(train[i], Math.exp(-(i - i0) * frameMs / 120));
        void k;
    });

    const targets: TargetScore[] = [];
    const byTarget = new Map<AudioRouteTarget, AudioRoute[]>();
    for (const r of routes) if (r.enabled) { const l = byTarget.get(r.target) ?? []; l.push(r); byTarget.set(r.target, l); }
    for (const [target, rs] of byTarget) {
        if (target === 'duck') continue;
        const x = new Float64Array(n);
        for (let i = 0; i < n; i++) x[i] = (trace.drives[target][i + shift] ?? 0) + (trace.scoped[target][i + shift] ?? 0);
        const floors = rs.reduce((s, r) => s + r.floor, 0);
        // the routes acting: with events live the event routes and the non-stand-ins, else the stand-ins and the non-event routes
        const acting = rs.filter(r => opts.events ? !r.standIn : !isStemEventSource(r.source));
        const gains = acting.reduce((s, r) => s + r.gain, 0);
        const cap = floors + gains;
        let act = 0, sat = 0, pin = 0, run = 0;
        const music: number[] = [];
        const hold = Math.round(0.5 * fps);
        for (let i = 0; i < n; i++) {
            const at = mask[i] && x[i] >= 0.9 * cap;
            run = at ? run + 1 : 0;
            // a run of `hold` frames counts from its first frame
            if (run === hold) pin += hold; else if (run > hold) pin++;
            if (!mask[i]) continue;
            music.push(x[i]);
            if (x[i] - floors >= 0.05 * gains) act++;
            if (at) sat++;
        }
        const m = Math.max(1, musicN);
        const p99 = percentile(music, 0.99);
        const kind = rs.some(r => r.mode === 'onset' || isStemEventSource(r.source)) ? 'hit' : 'sway';
        const best = (ref: ArrayLike<number>) => {
            let b = -2;
            for (let lag = -2; lag <= 2; lag++) {
                const shifted = new Float64Array(n);
                for (let i = 0; i < n; i++) shifted[i] = x[Math.min(n - 1, Math.max(0, i + lag))];
                b = Math.max(b, pearson(shifted, ref, mask));
            }
            return b;
        };
        const s: TargetScore = {
            target, kind, cap, floors, gains, active: act / m, saturated: sat / m, pinned: pin / m, dead: 1 - act / m,
            valleyPeak: p99 > 0 ? percentile(music, 0.1) / p99 : 0,
            rho: best(kind === 'hit' ? train : env),
        };
        if (kind === 'hit') {
            const ev = driveEvents(x, fps, mask);
            const evT = ev.map(i => tf(i));
            const inRange = ref.times.map((t, k) => [t, k] as const).filter(([t]) => t > 1 && t < clipS - 0.5);
            const rt = inRange.map(([t]) => t);
            const { hit, used } = matchEvents(evT, rt);
            s.hitRate = rt.length ? hit.reduce((a2, b2) => a2 + b2, 0) / rt.length : 0;
            s.extra = evT.length ? 1 - used.reduce((a2, b2) => a2 + b2, 0) / evT.length : 0;
            // hit height against hit strength
            const hs: number[] = [], st: number[] = [];
            inRange.forEach(([t, k], j) => {
                if (!hit[j]) return;
                const i0 = Math.floor(t * fps) - 1;
                let pk = 0;
                for (let i = Math.max(0, i0 - 3); i < Math.min(n, i0 + Math.round(0.25 * fps)); i++) pk = Math.max(pk, x[i]);
                hs.push(pk); st.push(ref.strength[k]);
            });
            s.strengthRho = spearman(hs, st);
            // frozen: 2 s windows of music with two or more reference onsets and no drive event
            const win2 = 2 * fps;
            let withOnsets = 0, frozen = 0;
            for (let w0 = 0; w0 + win2 <= n; w0 += win2) {
                let mus = 0;
                for (let i = w0; i < w0 + win2; i++) mus += mask[i];
                if (mus < 0.8 * win2) continue;
                const onsets = ref.times.filter(t => t >= w0 / fps && t < (w0 + win2) / fps).length;
                if (onsets < 2) continue;
                withOnsets++;
                if (!ev.some(i => i >= w0 && i < w0 + win2)) frozen++;
            }
            s.frozen = withOnsets ? frozen / withOnsets : 0;
        }
        if (target === 'background' || target === 'illumination') {
            const evs = driveEvents(x.map(v => (v >= 0.3 * cap ? v : 0)), fps, mask);
            s.flashesPerS = evs.length / Math.max(1, musicN / fps);
        }
        targets.push(s);
    }
    return { clip: clip.name, frames: n, musicShare: musicN / n, targets };
}

/** one line per target, for the PR's table */
export function formatScore(label: string, s: PresetClipScore) {
    const p = (v: number | undefined) => v === undefined || Number.isNaN(v) ? '  - ' : (100 * v).toFixed(0).padStart(3) + '%';
    return s.targets.map(t => `${label.padEnd(22)} ${s.clip.padEnd(10)} ${t.target.padEnd(14)} ${t.kind.padEnd(5)} act ${p(t.active)} sat ${p(t.saturated)} pin ${p(t.pinned)} dead ${p(t.dead)} v/p ${t.valleyPeak.toFixed(2)} rho ${t.rho.toFixed(2)}`
        + (t.hitRate !== undefined ? ` frozen ${p(t.frozen)} hit ${p(t.hitRate)} extra ${p(t.extra)} srho ${Number.isNaN(t.strengthRho) ? ' -' : (t.strengthRho as number).toFixed(2)}` : '')
        + (t.flashesPerS !== undefined ? ` flash/s ${t.flashesPerS.toFixed(1)}` : '')).join('\n');
}
