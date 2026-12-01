/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Ludovic Autin <autin@scripps.edu>
 *
 * One step of the Attract loop's simulation for every part at once (see attract.ts for the reference this mirrors, and the
 * constants it is built from). The state texture is two texels wide per part: texel 2k the offset from home, 2k+1 the velocity;
 * the static texture holds the part's home (xyz) and its shell's radius (w), one texel per part.
 */

import {
    AttractBurst, AttractDrag, AttractLetGoEnd, AttractLetGoStart, AttractMaxDt, AttractMaxSpeed, AttractPull, AttractPullIn, AttractReach, AttractSpring,
    AttractSpringEnd, AttractSpringStart
} from '../../mol-geo/geometry/motion-loop';

const f = (v: number) => Number.isInteger(v) ? v.toFixed(1) : String(v);

export const attract_frag = `
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D tState;
uniform sampler2D tStatic;
// parts per row, parts
uniform vec2 uLayout;
// the scene's centre (xyz) and radius
uniform vec4 uCenter;
uniform vec3 uAttractor;
// phase, step in rounds, gain, 1 = start the round again (every part home, at rest)
uniform vec4 uStep;

float sstep(float a, float b, float x) {
    float t = clamp((x - a) / (b - a), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

void main(void) {
    ivec2 px = ivec2(gl_FragCoord.xy);
    int col = px.x / 2;
    bool wantVelocity = (px.x - col * 2) == 1;
    int k = px.y * int(uLayout.x) + col;
    if (float(k) >= uLayout.y || uStep.w > 0.5) {
        gl_FragColor = vec4(0.0);
        return;
    }
    vec3 off = texelFetch(tState, ivec2(col * 2, px.y), 0).xyz;
    vec3 vel = texelFetch(tState, ivec2(col * 2 + 1, px.y), 0).xyz;
    vec4 st = texelFetch(tStatic, ivec2(col, px.y), 0);
    vec3 home = st.xyz;
    float standoff = st.w;

    float phase = uStep.x;
    float dt = clamp(uStep.y, 0.0, ${f(AttractMaxDt)});
    float R = uCenter.w;
    float pull = sstep(0.0, ${f(AttractPullIn)}, phase) * (1.0 - sstep(${f(AttractLetGoStart)}, ${f(AttractLetGoEnd)}, phase));
    float k2 = ${f(AttractSpring)} * sstep(${f(AttractSpringStart)}, ${f(AttractSpringEnd)}, phase);
    float mid = ${f((AttractLetGoStart + AttractLetGoEnd) / 2)};
    float burst = sstep(${f(AttractLetGoStart)}, mid, phase) * (1.0 - sstep(mid, ${f(AttractLetGoEnd)}, phase));

    vec3 x = home + off;
    vec3 d = uAttractor - x;
    vec3 dir = d / max(length(d), 1e-6);
    float acc = ${f(AttractPull)} * R * pull * uStep.z - ${f(AttractBurst)} * R * burst;
    vel += (dir * acc + (home - x) * k2) * dt;
    vel *= exp(-(${f(AttractDrag)} + 2.0 * sqrt(k2)) * dt);
    float speed = length(vel);
    float cap = ${f(AttractMaxSpeed)} * R;
    if (speed > cap) vel *= cap / speed;
    x += vel * dt;

    if (pull > 0.0) {
        vec3 n = x - uAttractor;
        float dist = length(n);
        if (dist < standoff) {
            n = dist > 1e-6 ? n / dist : vec3(0.0, 1.0, 0.0);
            x += (uAttractor + n * standoff - x) * pull;
            float vn = dot(vel, n);
            if (vn < 0.0) vel -= n * (vn * pull);
        }
    }

    vec3 r = x - uCenter.xyz;
    float out_ = length(r);
    float reach = ${f(AttractReach)} * R;
    if (out_ > reach) {
        vec3 n = r / out_;
        x = uCenter.xyz + n * reach;
        float vn = dot(vel, n);
        if (vn > 0.0) vel -= n * vn;
    }
    gl_FragColor = vec4(wantVelocity ? vel : x - home, 0.0);
}
`;
