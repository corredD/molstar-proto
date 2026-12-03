/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * A preset in one URL (lane share-link, 2026-12-02): the fragment `#p=<payload>`, the payload base64url of the
 * deflated JSON document. The ideas are Fluoddity-Web's share link:
 * - the fragment, never the query: never sent to a server, not in its logs;
 * - read with startsWith/slice, never URLSearchParams, which turns a `+` into a space;
 * - base64url (no `+ / =`), so the payload needs no escaping in a fragment;
 * - a truncated link (the likeliest damage: a chat client that links half of it) is reported, never read as defaults;
 * - one reader: the routes go through `parseAudioRouting`, the reader of the routing files and of the saved list.
 *
 * The document holds the base preset and only what differs from it (the preset applied on a fresh boot,
 * `shareBaseline`); applying it sets the whole resolved state, so the result does not depend on what the receiver
 * did before. No camera. Pure: no DOM, no `window`, no fetch; the app's side is `ShareApplyPorts`.
 */

import { getAnimationParam, type AnimationProps } from '../../mol-geo/geometry/animation';
import { DefaultMotionLoop, MotionLoopKindOptions, type MotionLoopSettings } from '../../mol-geo/geometry/motion-loop';
import { AudioReactivePresetDefinitions, getAudioReactivePreset, getPresetRoutes, type AudioReactivePresetName } from '../../mol-plugin-state/helpers/audio-reactive-presets';
import { AudioReactiveAnimationManagerParams, type AudioReactiveAnimationManagerValues } from '../../mol-plugin-state/manager/audio-reactive-animation';
import { canonicalAudioAffect, parseAudioRouting, type AudioAffect, type AudioRoute, type AudioRouteDraft } from '../../mol-plugin-state/manager/audio-routing';
import { ParamDefinition as PD } from '../../mol-util/param-definition';
import { BootMotionLoop, DefaultAudioUrl, DefaultEffectKnobs, DefaultMesoscaleId, DefaultPdbId, DefaultPresetName, MesoscaleExamples } from './catalog';

export const ShareVersion = 1;
/** the fragment's key: a hash without it is not a shared link (an anchor, someone else's) */
const ShareKey = 'p=';
/** caps on what a link may carry (the inflated JSON is a few hundred bytes for a preset with 30 routes) */
export const MaxSharePayloadLength = 8192;
export const MaxShareJsonBytes = 65536;
/** routes in a link: the route buffers and the Routing card's rows are sized from them */
export const MaxShareRoutes = 64;
const MaxLabelLength = 120;
const MaxUrlLength = 2048;

/**
 * The analysis params a link carries: the reading of the music and the effect knobs. The rest (`ShareAnalysisSkipped`)
 * belong to the device or to the Axis card, and a link must not switch the receiver's stem model or its sync
 */
export const ShareAnalysisKeys = [
    'lodScaleEnabled', 'wiggleEffectScale', 'tumbleEffectScale', 'objectTransformEffectScale', 'assemblyAxisAmplitudeScale',
    'fftSize', 'analysisSampleRate', 'bandNormalizationGain',
    'amplitudeAttackMs', 'amplitudeReleaseMs', 'bandAttackMs', 'bandReleaseMs', 'beatAttackMs', 'beatReleaseMs',
    'dominantFrequencyAttackMs', 'dominantFrequencyReleaseMs',
    'beatThreshold', 'beatSensitivity', 'beatBaselineMs', 'onsetHalfLifeMs', 'onsetWeight', 'temperature', 'activityThreshold',
] as const satisfies readonly (keyof AudioReactiveAnimationManagerValues)[];
export const ShareAnalysisSkipped = [
    'assemblyAxisOrder', 'stemModel', 'stemExecutionProvider', 'stemDelaySeconds', 'lookahead', 'lookaheadTrimMs', 'stemTimelineLeadMs',
] as const satisfies readonly (keyof AudioReactiveAnimationManagerValues)[];
/** the Axis card's: `applyAudioPreset` writes them from the app's state, so they do not travel */
const ShareAnimationSkipped: readonly string[] = ['tumbleTranslationMode', 'tumbleAxisSource', 'tumbleAxis'];

export type ShareAnalysis = Pick<AudioReactiveAnimationManagerValues, typeof ShareAnalysisKeys[number]>;
export type ShareAnimation = Omit<AnimationProps, 'tumbleTranslationMode' | 'tumbleAxisSource' | 'tumbleAxis'>;
export type ShareStructure = { pdb: string } | { meso: string };
export type ShareAudio = { url: string, label?: string };
/** a route on the link: the reader's defaults left out (`enabled: true`, `curve: 'linear'`, `affect` All...) */
export type ShareRoute = Partial<AudioRouteDraft> & Pick<AudioRouteDraft, 'source' | 'mode' | 'target'>;

export type ShareDocument = {
    v: typeof ShareVersion,
    preset: AudioReactivePresetName,
    analysis?: Partial<ShareAnalysis>,
    animation?: Partial<ShareAnimation>,
    loop?: Partial<MotionLoopSettings>,
    /** absent: the preset's routes; [] no routes */
    routes?: ShareRoute[],
    /** absent: the app's default model (a local file is absent too, with a note) */
    structure?: ShareStructure,
    /** absent: the app's default audio (a local file is absent too, with a note) */
    audio?: ShareAudio,
    /** what the sender had that could not travel (a local file): the receiver is told, and loads its default */
    unshared?: ShareUnshared[],
};
export type ShareUnshared = 'structure' | 'audio';

/** the source after a PDB entry was added: it replaces, or is the first; stacked on others it is no single entry ('local': not shared) */
export function shareStructureAfterPdb(current: ShareSource['structure'], pdb: string, replaced: boolean): ShareSource['structure'] {
    return replaced || current === undefined ? { pdb } : 'local';
}

/** where the scene's model and audio came from; undefined: the app's defaults, 'local': a file of this computer */
export type ShareSource = { structure?: ShareStructure | 'local', audio?: ShareAudio | 'local' };

/** what the app has now, to share */
export type ShareState = {
    preset: AudioReactivePresetName,
    analysis: AudioReactiveAnimationManagerValues,
    animation: AnimationProps,
    loop: Readonly<MotionLoopSettings>,
    routes: readonly AudioRouteDraft[],
    source: ShareSource,
};

/** a document as the app applies it: every shared field set */
export type ShareResolved = {
    preset: AudioReactivePresetName,
    analysis: ShareAnalysis,
    animation: ShareAnimation,
    loop: MotionLoopSettings,
    routes: AudioRouteDraft[],
    structure?: ShareStructure,
    audio?: ShareAudio,
    unshared?: ShareUnshared[],
};

export type ShareDecoded = { ok: true, doc: ShareDocument, notes: string[] } | { ok: false, error: string };

const Damaged = 'The shared link is damaged or incomplete (most likely cut short when it was copied): the app opened on its defaults.';
const TooLarge = 'The shared link is too large to be a preset: the app opened on its defaults.';
const NotAPreset = 'The shared link does not hold a Virus on the Rock preset: the app opened on its defaults.';

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isPresetName(name: unknown): name is AudioReactivePresetName {
    return AudioReactivePresetDefinitions.some(p => p.name === name);
}

/** a route's Who without its session ref: `modelRef` names a cell of the sender's state tree; `setRouteAffect` finds it again by the entry */
function shareAffect(affect: AudioAffect): AudioAffect {
    return canonicalAudioAffect({ ...affect, modelRef: void 0 });
}

/** one key order, the session ref dropped: two routes that mean the same are equal as JSON */
function canonicalRoute(r: AudioRouteDraft): AudioRouteDraft {
    return {
        enabled: r.enabled, source: r.source, mode: r.mode, curve: r.curve, target: r.target, gain: r.gain, floor: r.floor,
        releaseMs: r.releaseMs, attackMs: r.attackMs, threshold: r.threshold, standIn: r.standIn, affect: shareAffect(r.affect),
        ...(r.noStemsSource !== undefined ? { noStemsSource: r.noStemsSource } : {}),
    };
}

/** the values `parseAudioRouting` fills in for a missing field: not written */
const RouteReaderDefaults: Partial<Record<keyof AudioRouteDraft, unknown>> = {
    enabled: true, curve: 'linear', gain: 1, floor: 0, releaseMs: 250, attackMs: 0, threshold: 0, standIn: false,
};

function compactRoute(route: AudioRouteDraft): ShareRoute {
    const r = canonicalRoute(route);
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(r)) {
        if (RouteReaderDefaults[key as keyof AudioRouteDraft] === value) continue;
        if (key === 'affect' && Object.keys(value as AudioAffect).length === 1 && (value as AudioAffect).level === 'all') continue;
        out[key] = value;
    }
    return out as ShareRoute;
}

/** through the route-file reader: unknown sources and targets dropped, values clamped; [] stays no routes */
function readRoutes(value: unknown): { routes: AudioRouteDraft[], dropped: number } | undefined {
    if (!Array.isArray(value)) return;
    if (value.length === 0) return { routes: [], dropped: 0 };
    const parsed = parseAudioRouting(JSON.stringify({ version: 1, name: 'Shared', routes: value.slice(0, MaxShareRoutes) }));
    const routes = (parsed?.[0]?.routes ?? []).map(canonicalRoute);
    return { routes, dropped: value.length - routes.length };
}

/** a value as its param definition takes it: a number clamped to its range, a select among its options; else undefined */
function paramValue(param: PD.Any, value: unknown): unknown {
    switch (param.type) {
        case 'number':
            if (typeof value !== 'number' || !Number.isFinite(value)) return;
            return Math.min(param.max ?? Infinity, Math.max(param.min ?? -Infinity, value));
        case 'boolean': return typeof value === 'boolean' ? value : void 0;
        case 'select': return param.options.some(o => o[0] === value) ? value : void 0;
        default: return;
    }
}

function readParams<T>(params: PD.Params, keys: readonly string[], value: unknown): Partial<T> | undefined {
    if (!isRecord(value)) return;
    const out: Record<string, unknown> = {};
    for (const key of keys) {
        if (!(key in value)) continue;
        const v = paramValue(params[key], value[key]);
        if (v !== undefined) out[key] = v;
    }
    return Object.keys(out).length ? out as Partial<T> : void 0;
}

function animationParams() {
    return getAnimationParam().params;
}

function animationKeys() {
    return Object.keys(animationParams()).filter(k => !ShareAnimationSkipped.includes(k));
}

function readLoop(value: unknown): Partial<MotionLoopSettings> | undefined {
    if (!isRecord(value)) return;
    const out: Partial<MotionLoopSettings> = {};
    const kind = MotionLoopKindOptions.find(o => o[0] === value.kind);
    if (kind) out.kind = kind[0];
    if (typeof value.periodS === 'number' && Number.isFinite(value.periodS) && value.periodS > 0) out.periodS = value.periodS;
    return Object.keys(out).length ? out : void 0;
}

function mesoscaleLabel(id: string) {
    return MesoscaleExamples.find(e => e.id === id)?.label ?? id;
}

function structureLabel(s: ShareStructure) {
    return 'pdb' in s ? s.pdb.toUpperCase() : mesoscaleLabel(s.meso);
}

function readStructure(value: unknown, notes: string[]): ShareStructure | undefined {
    if (!isRecord(value)) return;
    if (typeof value.pdb === 'string' && /^[A-Za-z0-9_]{4,16}$/.test(value.pdb)) return { pdb: value.pdb };
    if (typeof value.meso === 'string' && MesoscaleExamples.some(e => e.id === value.meso)) return { meso: value.meso };
    notes.push('The structure of the link is not known here: it was left out.');
}

function isPublicUrl(url: string) {
    return url.length <= MaxUrlLength && /^https?:\/\//i.test(url);
}

function readAudio(value: unknown, notes: string[]): ShareAudio | undefined {
    if (!isRecord(value)) return;
    if (typeof value.url !== 'string' || !isPublicUrl(value.url)) {
        notes.push('The audio of the link is not at an http(s) address: it was left out.');
        return;
    }
    const label = typeof value.label === 'string' ? value.label.trim().slice(0, MaxLabelLength) : '';
    return label ? { url: value.url, label } : { url: value.url };
}

/** what a fresh boot has once `applyAudioPreset(preset, 'replace')` ran: what a document is the difference from */
export function shareBaseline(preset: AudioReactivePresetName): Omit<ShareResolved, 'structure' | 'audio'> {
    const p = getAudioReactivePreset(preset);
    // the knobs win over the preset's analysis: applyAudioPreset sets them from the app's state
    const values = { ...PD.getDefaultValues(AudioReactiveAnimationManagerParams), ...p.analysis, ...DefaultEffectKnobs };
    const analysis = Object.fromEntries(ShareAnalysisKeys.map(k => [k, values[k]])) as ShareAnalysis;
    const allAnimation: Record<string, unknown> = { ...PD.getDefaultValues(animationParams()), ...p.animation };
    const animation = Object.fromEntries(animationKeys().map(k => [k, allAnimation[k]])) as ShareAnimation;
    const loop = { ...DefaultMotionLoop, ...BootMotionLoop, ...p.loop };
    const routes = getPresetRoutes(p).map((r: AudioRoute) => canonicalRoute(r));
    return { preset, analysis, animation, loop, routes };
}

/** the document for the app's state: the preset and what differs from it, and what was left out (a local file) */
export function buildShareDocument(state: ShareState): { doc: ShareDocument, notes: string[] } {
    const base = shareBaseline(state.preset);
    const doc: ShareDocument = { v: ShareVersion, preset: state.preset };
    const notes: string[] = [];

    const analysis: Record<string, unknown> = {};
    for (const k of ShareAnalysisKeys) if (state.analysis[k] !== base.analysis[k]) analysis[k] = state.analysis[k];
    if (Object.keys(analysis).length) doc.analysis = analysis as Partial<ShareAnalysis>;

    const animation: Record<string, unknown> = {};
    const current = state.animation as unknown as Record<string, unknown>;
    const baseAnimation = base.animation as unknown as Record<string, unknown>;
    for (const k of animationKeys()) if (current[k] !== baseAnimation[k]) animation[k] = current[k];
    if (Object.keys(animation).length) doc.animation = animation as Partial<ShareAnimation>;

    const loop: Partial<MotionLoopSettings> = {};
    if (state.loop.kind !== base.loop.kind) loop.kind = state.loop.kind;
    if (state.loop.periodS !== base.loop.periodS) loop.periodS = state.loop.periodS;
    if (Object.keys(loop).length) doc.loop = loop;

    const routes = state.routes.map(canonicalRoute);
    if (JSON.stringify(routes) !== JSON.stringify(base.routes)) doc.routes = routes.map(compactRoute);

    const { structure, audio } = state.source;
    const unshared: ShareUnshared[] = [];
    if (structure === 'local') {
        notes.push('The structure is a local file or a stack of entries: it was not shared.');
        unshared.push('structure');
    } else if (structure && !('meso' in structure && structure.meso === DefaultMesoscaleId)) doc.structure = structure;
    if (audio === 'local' || (audio && !isPublicUrl(audio.url))) {
        notes.push(audio === 'local' ? 'The audio is a local file: it was not shared.' : 'The audio is not at an http(s) address: it was not shared.');
        unshared.push('audio');
    } else if (audio && audio.url !== DefaultAudioUrl) doc.audio = audio.label && audio.label !== audio.url ? { url: audio.url, label: audio.label } : { url: audio.url };
    if (unshared.length) doc.unshared = unshared;
    return { doc, notes };
}

/** a read document, its unknown fields dropped and its values checked; an unknown preset falls back to the default one */
function readShareDocument(data: unknown): ShareDecoded {
    if (!isRecord(data)) return { ok: false, error: NotAPreset };
    if (data.v !== ShareVersion) {
        if (typeof data.v === 'number' && data.v > ShareVersion) {
            return { ok: false, error: `The shared link was made by a newer version (v${data.v}) of Virus on the Rock: the app opened on its defaults.` };
        }
        return { ok: false, error: NotAPreset };
    }
    const notes: string[] = [];
    let preset = DefaultPresetName;
    if (isPresetName(data.preset)) preset = data.preset;
    else notes.push(`The preset "${String(data.preset).slice(0, 40)}" is not known here: the link opened on ${getAudioReactivePreset(DefaultPresetName).label}.`);
    const doc: ShareDocument = { v: ShareVersion, preset };
    const analysis = readParams<ShareAnalysis>(AudioReactiveAnimationManagerParams, ShareAnalysisKeys, data.analysis);
    if (analysis) doc.analysis = analysis;
    const animation = readParams<ShareAnimation>(animationParams(), animationKeys(), data.animation);
    if (animation) doc.animation = animation;
    const loop = readLoop(data.loop);
    if (loop) doc.loop = loop;
    const routes = readRoutes(data.routes);
    if (routes) {
        doc.routes = routes.routes;
        const n = routes.dropped;
        if (n > 0) notes.push(`${n} route${n > 1 ? 's' : ''} of the link ${n > 1 ? 'were' : 'was'} not understood and left out.`);
    }
    const structure = readStructure(data.structure, notes);
    if (structure) doc.structure = structure;
    const audio = readAudio(data.audio, notes);
    if (audio) doc.audio = audio;
    const unshared = Array.isArray(data.unshared) ? (['structure', 'audio'] as const).filter(k => (data.unshared as unknown[]).includes(k)) : [];
    if (unshared.length) doc.unshared = unshared;
    if (unshared.includes('structure') && !structure) notes.push(`The model was a local file of the sender and was not shared: opened on ${mesoscaleLabel(DefaultMesoscaleId)}.`);
    if (unshared.includes('audio') && !audio) notes.push('The audio was a local file of the sender and was not shared: the default audio plays.');
    return { ok: true, doc, notes };
}

/** every shared field set: the baseline of the document's preset, then the document */
export function resolveShareDocument(doc: ShareDocument): ShareResolved {
    const base = shareBaseline(doc.preset);
    return {
        preset: doc.preset,
        analysis: { ...base.analysis, ...doc.analysis },
        animation: { ...base.animation, ...doc.animation },
        loop: { ...base.loop, ...doc.loop },
        routes: doc.routes ? readRoutes(doc.routes)!.routes : base.routes,
        ...(doc.structure ? { structure: doc.structure } : {}),
        ...(doc.audio ? { audio: doc.audio } : {}),
        ...(doc.unshared ? { unshared: doc.unshared } : {}),
    };
}

/** base64url: base64 with `-` and `_` for `+` and `/`, no `=` padding. In chunks: one spread argument per byte overflows the stack */
export function toBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** throws on a character outside the alphabet or an impossible length (a cut in the wrong place) */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
    if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

class ShareSizeError extends Error {}

/** bytes through a (de)compression stream, at most `maxBytes` out. Read in a loop: a truncated input rejects here, not unhandled */
async function pipeBytes(bytes: Uint8Array<ArrayBuffer>, transform: CompressionStream | DecompressionStream, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
    const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > maxBytes) {
            await reader.cancel();
            throw new ShareSizeError();
        }
        chunks.push(value);
    }
    const out = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}

/** the payload of a `#p=` hash (with or without the `#`); undefined for any other hash. startsWith/slice: a `+` stays a `+` */
export function readShareFragment(hash: string): string | undefined {
    const body = hash.startsWith('#') ? hash.slice(1) : hash;
    return body.startsWith(ShareKey) ? body.slice(ShareKey.length) : void 0;
}

/** any JSON value as a `#p=` fragment; `encodeShareDocument` is the one the app uses */
export async function encodeSharePayload(value: unknown): Promise<string> {
    const json = new TextEncoder().encode(JSON.stringify(value));
    const deflated = await pipeBytes(json, new CompressionStream('deflate-raw'), Infinity);
    return `#${ShareKey}${toBase64Url(deflated)}`;
}

export function encodeShareDocument(doc: ShareDocument): Promise<string> {
    return encodeSharePayload(doc);
}

/** undefined: the hash is not a shared link. Else the document and its notes, or why it cannot be read */
export async function decodeShareFragment(hash: string): Promise<ShareDecoded | undefined> {
    const payload = readShareFragment(hash);
    if (payload === undefined) return;
    if (payload.length > MaxSharePayloadLength) return { ok: false, error: TooLarge };
    let text: string;
    try {
        const json = await pipeBytes(fromBase64Url(payload), new DecompressionStream('deflate-raw'), MaxShareJsonBytes);
        text = new TextDecoder('utf-8', { fatal: true }).decode(json);
    } catch (e) {
        return { ok: false, error: e instanceof ShareSizeError ? TooLarge : Damaged };
    }
    // an empty inflate is a cut link too, not an empty preset
    if (!text) return { ok: false, error: Damaged };
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        return { ok: false, error: Damaged };
    }
    return readShareDocument(data);
}

/** the page's address with the fragment; the query is kept (a `?debug` page shares a `?debug` page) */
export function shareUrl(loc: { readonly origin: string, readonly pathname: string, readonly search: string }, fragment: string): string {
    return `${loc.origin}${loc.pathname}${loc.search}${fragment}`;
}

/** the link for the app's state, and the notes on what it leaves out */
export async function createShareLink(loc: { readonly origin: string, readonly pathname: string, readonly search: string }, state: ShareState): Promise<{ url: string, notes: string[] }> {
    // a file served with the app ('examples/angine.mp3') is public: its address from the page's
    const audio = state.source.audio;
    const source = audio && audio !== 'local' && !/^[a-z][a-z0-9+.-]*:/i.test(audio.url) ? { ...state.source, audio: { ...audio, url: new URL(audio.url, loc.origin + loc.pathname).href } } : state.source;
    const { doc, notes } = buildShareDocument({ ...state, source });
    return { url: shareUrl(loc, await encodeShareDocument(doc)), notes };
}

/** what opening a link does in the app, through its existing load paths */
export type ShareApplyPorts = {
    /** a PDB entry or a mesoscale example in place of the current models; rejects when it cannot be loaded */
    loadStructure(structure: ShareStructure): Promise<unknown>,
    /** the preset picked ('replace'): its analysis, motions, routes and loop */
    applyPreset(name: AudioReactivePresetName): Promise<unknown>,
    /** the routes installed, each Who attached to the models loaded now */
    setRoutes(routes: AudioRouteDraft[]): void,
    setLoop(loop: MotionLoopSettings): void,
    setAnalysis(values: ShareAnalysis): void,
    setAnimation(values: ShareAnimation): Promise<unknown>,
    /** undefined: the app's default audio, played as at boot. Loads only a shared one (`play` plays it) */
    loadAudio(audio: ShareAudio | undefined): Promise<unknown>,
    /** rejects when autoplay is blocked (a tab opened from a link has no user gesture); may stay pending */
    play(): Promise<unknown>,
    /** the message is HTML-escaped already (a toast renders markup) */
    notify(message: string, error: boolean): void,
};

const HtmlEscapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' };
export function escapeHtml(text: string) {
    return text.replace(/[&<>"']/g, c => HtmlEscapes[c]);
}

async function loadSharedStructure(ports: ShareApplyPorts, structure: ShareStructure, notes: string[]) {
    try {
        await ports.loadStructure(structure);
        return;
    } catch (e) {
        if ('pdb' in structure && structure.pdb === DefaultPdbId) {
            notes.push(`The structure ${structureLabel(structure)} could not be loaded (${e}).`);
            return;
        }
        notes.push(`The structure ${structureLabel(structure)} could not be loaded (${e}): opened on ${DefaultPdbId.toUpperCase()}.`);
    }
    try {
        await ports.loadStructure({ pdb: DefaultPdbId });
    } catch (e) {
        notes.push(`${DefaultPdbId.toUpperCase()} could not be loaded either (${e}).`);
    }
}

/**
 * Opens the link in `hash` in place of the startup preset, structure and audio. False when there is no link, or it
 * cannot be read (the error is told): the caller goes on with its defaults. The order matters: every structure load
 * re-applies the active preset ('keep'), so the structure comes first, then the preset and the document over it; the
 * routes before the motions, so the route follower's switches do not undo the document's; the audio last, as its
 * play() may stay pending.
 */
export async function openShareLink(hash: string, rawPorts: ShareApplyPorts): Promise<boolean> {
    // Mol*'s toast renders its message as HTML and a note quotes the link's own text: what the port gets is escaped
    const ports: ShareApplyPorts = { ...rawPorts, notify: (message, error) => rawPorts.notify(escapeHtml(message), error) };
    const decoded = await decodeShareFragment(hash);
    if (!decoded) return false;
    if (!decoded.ok) {
        ports.notify(decoded.error, true);
        return false;
    }
    const shared = resolveShareDocument(decoded.doc);
    const notes = [...decoded.notes];
    await loadSharedStructure(ports, shared.structure ?? { meso: DefaultMesoscaleId }, notes);
    try {
        await ports.applyPreset(shared.preset);
        ports.setRoutes(shared.routes);
        ports.setLoop(shared.loop);
        ports.setAnalysis(shared.analysis);
        await ports.setAnimation(shared.animation);
        ports.notify(['Opened a shared preset.', ...notes].join(' '), false);
    } catch (e) {
        ports.notify(`The shared preset could not be applied: ${e}`, true);
    }
    try {
        await ports.loadAudio(shared.audio);
    } catch (e) {
        ports.notify(`The shared audio could not be loaded: ${e}`, true);
        return true;
    }
    // not awaited: play() may stay pending; a refusal is the browser's autoplay rule, not a failure
    if (shared.audio) ports.play().catch(() => ports.notify('Autoplay was blocked: press Play to hear the shared audio.', false));
    return true;
}
