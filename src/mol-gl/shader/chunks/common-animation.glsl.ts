/**
 * Copyright (c) 2026 mol* contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Alexander Rose <alexander.rose@weirdbyte.de>
 * @author Ludovic Autin <autin@scripps.edu>
 */

import { AttractBlendStart, LoopBounceEnd, LoopBounceHeight, LoopFallEnd, LoopFloor, LoopHoldIn, LoopHoldOut, LoopRest, LoopRestEnd, LoopStagger, LoopVortexCore, LoopVortexExpand, LoopVortexLift, LoopVortexTurns, ShapeHoldIn, ShapeHoldOut, ShapeHome, ShapeLeave, ShapeStagger } from '../../../mol-geo/geometry/motion-loop';

/** a GLSL ES float literal: a whole number needs its point */
const f = (v: number) => Number.isInteger(v) ? v.toFixed(1) : String(v);

export const common_animation = `
uniform float uWiggleSpeed;
uniform bool uAtomWiggleEnabled;
uniform float uWiggleAmplitude;
uniform float uWiggleFrequency;
uniform int uWiggleMode;
uniform bool uInstanceTumbleEnabled;
uniform float uTumbleSpeed;
uniform float uTumbleAmplitude;
uniform float uTumbleFrequency;
uniform int uTumbleTranslationMode;
uniform int uTumbleAxisSource;
uniform int uTumbleAxis;
uniform int uAudioWiggleSource;
uniform float uAudioWiggleStrength;
uniform float uAudioWiggleFloor;
uniform int uAudioTumbleSource;
uniform float uAudioTumbleStrength;
uniform float uAudioTumbleFloor;
uniform bool uObjectTransformEnabled;
uniform float uObjectTransformSpeed;
uniform float uObjectTransformAmplitude;
uniform int uObjectTransformSource;
uniform float uObjectTransformStrength;
uniform float uObjectTransformFloor;
uniform int uObjectTransformMode;

uniform float uAudioAmplitude;
uniform float uAudioPeakAmplitude;
uniform float uAudioBeatIntensity;
uniform float uAudioDominantFrequency;
uniform float uAudioMix;
uniform float uAudioSubBass;
uniform float uAudioBass;
uniform float uAudioLowMids;
uniform float uAudioMids;
uniform float uAudioHighMids;
uniform float uAudioTreble;
uniform float uAudioWiggleScale;
uniform float uAudioTumbleScale;
uniform float uAudioObjectTransformScale;
uniform float uAudioAssemblyAxisAmplitudeScale;
uniform int uAudioAssemblyAxisCount;
uniform vec3 uAudioAssemblyAxisCenter;
uniform vec3 uAudioAssemblyAxes[32];
uniform float uAudioWaveRadial;
uniform float uAudioLodMotionScale;
uniform float uAudioStemDrums;
uniform float uAudioStemBass;
uniform float uAudioStemOther;
uniform float uAudioStemVocals;
uniform float uAudioDriveSymAxis;
uniform float uAudioDriveInstanceRandom;
uniform float uAudioDriveInstanceAxis;
uniform float uAudioDriveInstanceNormal;
uniform float uAudioDriveInstanceWave;
uniform float uAudioDriveWiggle;
uniform float uAudioDriveObject;
uniform float uOrderDrive;
uniform float uLoopPhase;
uniform float uLoopKind;
uniform vec4 uLoopCenter;
uniform vec4 uOrderOrigin;
uniform vec4 uOrderRight;
uniform vec3 uOrderUp;
uniform vec4 uOrderLayout;
uniform vec4 uOrderPivot;
uniform float uAttractBase;
uniform vec4 uFlyFrom;
uniform vec4 uFlyTo;
uniform float uFlyLeg;
uniform vec2 uAttractDim;
uniform sampler2D tAttractState;
uniform float uShapeBase;
uniform vec2 uShapeDim;
uniform sampler2D tShapeTarget;
uniform int uAudioScopeCount;
uniform int uAudioScopeKind[8];
uniform float uAudioScopeDrive[8];
// one slot per narrowed route: x instance or -1, y group start or -1, z group end, w < 0 miss, w < 0.5 atoms only
uniform vec4 uAudioAffectRanges[8];

#ifdef dWiggle
    uniform vec2 uWiggleTexDim;
    uniform sampler2D tWiggle;
    uniform float uWiggleStrength;
#endif

float getAudioSource(int source) {
    if (source == 1) return uAudioAmplitude;
    if (source == 2) return uAudioPeakAmplitude;
    if (source == 3) return uAudioBeatIntensity;
    if (source == 4) return uAudioMix;
    if (source == 5) return uAudioSubBass * 1.75;
    if (source == 6) return uAudioBass * 1.45;
    if (source == 7) return uAudioLowMids;
    if (source == 8) return uAudioMids;
    if (source == 9) return uAudioHighMids;
    if (source == 10) return uAudioTreble;
    if (source == 11) return uAudioDominantFrequency;
    if (source == 12) return clamp(uAudioMix * 0.25 + uAudioMids * 0.45 + uAudioHighMids * 0.35 + uAudioTreble * 0.25, 0.0, 2.0);
    if (source == 13) return uAudioStemDrums;
    if (source == 14) return uAudioStemBass;
    if (source == 15) return uAudioStemOther;
    if (source == 16) return uAudioStemVocals;
    return 1.0;
}

float getSoftAudioDrive(int source, float strength, float floorValue, float scale) {
    float sourceValue = source == 0 ? 1.0 : getAudioSource(source);
    float drive = clamp((floorValue + sourceValue * strength) * scale, 0.0, 2.0);
    return pow(drive, 0.65);
}

vec3 getTumbleAxisVector(mat4 transform, int axis) {
    // Use the instance's own local coordinate frame (columns of the 3x3 rotation block).
    if (axis == 0) return normalize(transform[0].xyz);
    if (axis == 1) return normalize(transform[1].xyz);
    return normalize(transform[2].xyz);
}

vec3 getGlobalTumbleAxisVector(int axis, vec3 instanceCenter) {
    // World-space X/Y/Z with sign chosen so all instances in a shell move outward together.
    vec3 axisVector = axis == 0 ? vec3(1.0, 0.0, 0.0) : axis == 1 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
    float radialLength = length(instanceCenter);
    if (radialLength > 0.00001) {
        float projection = dot(instanceCenter / radialLength, axisVector);
        return axisVector * (projection >= 0.0 ? 1.0 : -1.0);
    }
    return axisVector;
}

vec3 getResolvedAssemblyTumbleAxisVector(mat4 transform, vec3 instanceCenter) {
    mat3 basis = mat3(transform);
    vec3 assemblyCenter = transform[3].xyz + basis * uAudioAssemblyAxisCenter;
    vec3 radial = instanceCenter - assemblyCenter;
    float radialLength = length(radial);
    if (radialLength <= 0.00001) {
        radial = instanceCenter;
        radialLength = length(radial);
    }
    radial = radialLength > 0.00001 ? radial / radialLength : vec3(0.0, 0.0, 1.0);

    float bestScore = -1.0;
    vec3 bestAxis = vec3(0.0, 0.0, 1.0);
    float bestSign = 1.0;

    for (int i = 0; i < 32; ++i) {
        if (i >= uAudioAssemblyAxisCount) break;
        vec3 axis = basis * uAudioAssemblyAxes[i];
        float axisLength = length(axis);
        if (axisLength <= 0.00001) continue;
        axis /= axisLength;
        float projection = dot(radial, axis);
        float score = abs(projection);
        if (score > bestScore) {
            bestScore = score;
            bestAxis = axis;
            bestSign = projection >= 0.0 ? 1.0 : -1.0;
        }
    }

    return bestAxis * bestSign;
}

bool hasResolvedAssemblyTumbleAxis() {
    return uTumbleAxisSource != 2 || uAudioAssemblyAxisCount > 0;
}

// kind: 1 symmetry, 2 instance random, 3 instance axis, 4 instance normal, 5 instance wave, 6 atom wiggle, 7 whole object,
// 8 illumination, 9 colour spectrum
float scopedDrive(int kind, float instanceIndex, float groupId, bool instanceOnly) {
    float extra = 0.0;
    for (int i = 0; i < 8; ++i) {
        if (i >= uAudioScopeCount) break;
        if (uAudioScopeKind[i] != kind) continue;
        vec4 span = uAudioAffectRanges[i];
        if (span.w < 0.0) continue;
        if (instanceOnly && span.w < 0.5) continue;
        if (span.x >= 0.0 && abs(instanceIndex - span.x) > 0.5) continue;
        if (!instanceOnly && span.y >= 0.0 && !(groupId >= span.y && groupId < span.z)) continue;
        extra += uAudioScopeDrive[i];
    }
    return extra;
}

float getAssemblyAxisDrive() {
    return clamp(uAudioBass * 0.9 + uAudioSubBass * 1.25 + uAudioBeatIntensity * 0.35, 0.0, 3.0);
}

vec3 applyWiggle(vec3 pos, float groupId, float instanceId) {
    if (!uEnableAnimation || !uAtomWiggleEnabled) return pos;
    // routes on All, plus any route narrowed onto this atom
    float wiggleDrive = uAudioDriveWiggle + scopedDrive(6, instanceId, groupId, false);
    float amplitude = wiggleDrive > 0.0
        ? uWiggleAmplitude * pow(clamp(wiggleDrive * uAudioWiggleScale, 0.0, 40.0), 0.65)
        : 0.0;
    #ifdef dWiggle
        #if defined(dWiggleType_instance)
            amplitude += readFromTexture(tWiggle, instanceId, uWiggleTexDim).a * uWiggleStrength;
        #elif defined(dWiggleType_groupInstance)
            amplitude += readFromTexture(tWiggle, instanceId * float(uGroupCount) + groupId, uWiggleTexDim).a * uWiggleStrength;
        #endif
    #endif
    amplitude *= uAudioLodMotionScale;
    if (amplitude > 0.0 && uWiggleSpeed > 0.0 && uWiggleFrequency > 0.0) {
        float t = uTime * uWiggleSpeed;
        vec3 s;
        if (uWiggleMode == 0) {
            // Position mode: spatial position correlates nearby atoms
            s = pos;
        } else {
            // Group mode: per-group independent noise
            // Hash groupId into a well-distributed 3D seed to avoid repetition
            s = vec3(
                fract(sin(groupId * 127.1) * 43758.5453) * 1000.0,
                fract(sin(groupId * 269.5) * 21639.7182) * 1000.0,
                fract(sin(groupId * 419.2) * 32517.3926) * 1000.0
            );
        }
        s *= uWiggleFrequency;
        pos.x += (fbm(vec3(s.x, s.y + t, s.z)) / 0.4375 - 1.0) * amplitude;
        pos.y += (fbm(vec3(s.x + 37.0, s.y, s.z + t)) / 0.4375 - 1.0) * amplitude;
        pos.z += (fbm(vec3(s.x + t, s.y + 73.0, s.z)) / 0.4375 - 1.0) * amplitude;
    }
    return pos;
}

mat4 applyTumble(mat4 transform, float instanceIndex, float uObjectId) {
    if (!uEnableAnimation) return transform;
    // routes on All, plus any route narrowed onto this instance. The wave still runs when Instance Beats is off.
    float driveWave = clamp((uAudioDriveInstanceWave + scopedDrive(5, instanceIndex, 0.0, true)) * uAudioTumbleScale, 0.0, 40.0);
    if (!uInstanceTumbleEnabled && driveWave <= 0.0) return transform;
    float driveRandom = clamp((uAudioDriveInstanceRandom + scopedDrive(2, instanceIndex, 0.0, true)) * uAudioTumbleScale, 0.0, 40.0);
    float driveAxis = clamp((uAudioDriveInstanceAxis + scopedDrive(3, instanceIndex, 0.0, true)) * uAudioTumbleScale, 0.0, 40.0);
    float driveNormal = clamp((uAudioDriveInstanceNormal + scopedDrive(4, instanceIndex, 0.0, true)) * uAudioTumbleScale, 0.0, 40.0);
    float driveSym = clamp((uAudioDriveSymAxis + scopedDrive(1, instanceIndex, 0.0, true)) * uAudioTumbleScale, 0.0, 40.0);
    float tumbleAmplitude = uTumbleAmplitude * uAudioLodMotionScale;
    bool hasNoise = uInstanceTumbleEnabled && tumbleAmplitude > 0.0 && uTumbleSpeed > 0.0 && uTumbleFrequency > 0.0 && driveRandom + driveAxis + driveNormal + driveSym > 0.0;
    if (hasNoise || driveWave > 0.0) {
        // Scale amplitude inversely with bounding-sphere radius (Stokes-Einstein: D ~ 1/r)
        float amplitude = tumbleAmplitude / max(uInvariantBoundingSphere.w, 1.0);
        float t = uTime * uTumbleSpeed;
        float seed = (instanceIndex * 127.1 + uObjectId * 311.7) * uTumbleFrequency;
        vec3 localCenter = mat3(transform) * uInvariantBoundingSphere.xyz;
        vec3 instanceCenter = transform[3].xyz + localCenter;
        // Per-instance rotation angles from layered noise (Brownian-like): the random channel
        mat3 rot = mat3(1.0);
        if (hasNoise && driveRandom > 0.0) {
            float angleX = (fbm(vec3(seed, t, 0.0)) / 0.4375 - 1.0) * amplitude * driveRandom;
            float angleY = (fbm(vec3(seed, 0.0, t)) / 0.4375 - 1.0) * amplitude * driveRandom;
            float angleZ = (fbm(vec3(0.0, seed, t)) / 0.4375 - 1.0) * amplitude * driveRandom;

            float cx = cos(angleX); float sx = sin(angleX);
            float cy = cos(angleY); float sy = sin(angleY);
            float cz = cos(angleZ); float sz = sin(angleZ);

            // Combined rotation matrix (Rz * Ry * Rx)
            rot = mat3(
                cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz,
                -cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz,
                sy, -sx * cy, cx * cy
            );
        }

        vec3 offset = vec3(0.0);
        // random: per-instance translation from layered noise (Brownian-like)
        if (hasNoise && driveRandom > 0.0) {
            offset += vec3(
                (fbm(vec3(seed + 31.7, t, 0.0)) / 0.4375 - 1.0),
                (fbm(vec3(seed + 31.7, 0.0, t)) / 0.4375 - 1.0),
                (fbm(vec3(0.0, seed + 31.7, t)) / 0.4375 - 1.0)
            ) * amplitude * driveRandom;
        }
        // along an axis: the instance's own (local) or a world axis, flat, radius-independent
        if (hasNoise && driveAxis > 0.0) {
            vec3 axis = uTumbleAxisSource == 1 ? getGlobalTumbleAxisVector(uTumbleAxis, instanceCenter) : getTumbleAxisVector(transform, uTumbleAxis);
            offset += axis * tumbleAmplitude * driveAxis;
        }
        // the assembly's middle: through the instance's transform where the structure has symmetry axes, else world
        // space (the middle of every structure of the same file, syncStructureAssemblyAxes)
        vec3 assemblyMiddle = uAudioAssemblyAxisCount > 0
            ? transform[3].xyz + mat3(transform) * uAudioAssemblyAxisCenter
            : uAudioAssemblyAxisCenter;
        // along the normal: straight out from the assembly's middle
        if (hasNoise && driveNormal > 0.0) {
            vec3 radial = instanceCenter - assemblyMiddle;
            float radialLength = length(radial);
            if (radialLength > 0.00001) offset += radial / radialLength * tumbleAmplitude * driveNormal;
        }
        // the symmetry axes: out along the nearest axis of the structure's symmetry, Stokes-Einstein scaled. Without
        // axes (mesoscale models), straight out from the middle, scaled alike, so the same routes burst them too
        if (hasNoise && driveSym > 0.0) {
            vec3 axis;
            if (uAudioAssemblyAxisCount > 0) {
                axis = getResolvedAssemblyTumbleAxisVector(transform, instanceCenter);
            } else {
                vec3 radial = instanceCenter - assemblyMiddle;
                float radialLength = length(radial);
                axis = radialLength > 0.00001 ? radial / radialLength : vec3(0.0);
            }
            offset += axis * amplitude * driveSym * max(uAudioAssemblyAxisAmplitudeScale, 1.0);
        }
        // position wave: neighbours along the assembly rise in turn. The height is the channel's drive,
        // which is the route's source (the picked stem) after its gain and release.
        if (driveWave > 0.0) {
            float along = dot(instanceCenter, vec3(0.02, 0.0, 0.015));
            float phase = along + instanceIndex * 0.35 + uTime * 1.6;
            float waveAmp = max(uTumbleAmplitude, 4.0) * uAudioLodMotionScale * driveWave;
            vec3 radial = instanceCenter - assemblyMiddle;
            float radialLength = length(radial);
            if (uAudioWaveRadial > 0.5 && radialLength > 0.00001) {
                // a membrane and its proteins: in and out along the surface normal (radial from the middle, for a round
                // virion), the wave running over the surface by position alone: instance indices restart in each part
                offset += radial / radialLength * sin(along + uTime * 1.6) * (waveAmp * 0.6);
            } else {
                offset += vec3(sin(phase), sin(phase + 2.094395), sin(phase + 4.18879)) * (waveAmp * 0.5);
            }
        }

        // === FINAL MATRIX ASSEMBLY ===
        // Rotation is applied to the object's basis vectors
        // Pivot correction rotates AROUND the local center
        // offset is added in WORLD space
        mat4 result = transform;
        result[0].xyz = rot * transform[0].xyz;
        result[1].xyz = rot * transform[1].xyz;
        result[2].xyz = rot * transform[2].xyz;

        // Adjust translation so rotation pivots around the transformed center
        result[3].xyz = transform[3].xyz + localCenter - rot * localCenter + offset;

        return result;
    }
    return transform;
}

mat4 applyObjectTransform(mat4 transform, float instanceIndex, float uObjectId) {
    if (!uEnableAnimation || !uObjectTransformEnabled || uObjectTransformAmplitude <= 0.0 || uObjectTransformSpeed <= 0.0) return transform;

    float drive = pow(clamp((uAudioDriveObject + scopedDrive(7, instanceIndex, 0.0, true)) * uAudioObjectTransformScale, 0.0, 40.0), 0.65);
    float amplitude = uObjectTransformAmplitude * drive * uAudioLodMotionScale;
    if (amplitude <= 0.0) return transform;

    float t = uTime * uObjectTransformSpeed;
    float seed = 0.0;
    float radius = max(uInvariantBoundingSphere.w, 1.0);
    float rotationAmplitude = amplitude * 0.28;
    float translationAmplitude = radius * amplitude * 0.07;

    float angleX = sin(t * 0.71 + seed + 0.3) * rotationAmplitude;
    float angleY = sin(t * 0.53 + seed * 1.7 + 1.9) * rotationAmplitude;
    float angleZ = sin(t * 0.37 + seed * 2.3 + 3.4) * rotationAmplitude * 0.7;

    float cx = cos(angleX); float sx = sin(angleX);
    float cy = cos(angleY); float sy = sin(angleY);
    float cz = cos(angleZ); float sz = sin(angleZ);

    mat3 rot = mat3(
        cy * cz, cx * sz + sx * sy * cz, sx * sz - cx * sy * cz,
        -cy * sz, cx * cz - sx * sy * sz, sx * cz + cx * sy * sz,
        sy, -sx * cy, cx * cy
    );

    vec3 localCenter = mat3(transform) * uInvariantBoundingSphere.xyz;
    vec3 offset;
    if (uObjectTransformMode == 1) {
        // Spectral mode: X/Y/Z driven independently by bass / mids / treble
        float bassScale   = clamp(uAudioSubBass * 1.1 + uAudioBass * 1.45, 0.0, 2.5);
        float midsScale   = clamp(uAudioLowMids * 0.9 + uAudioMids * 1.0, 0.0, 2.5);
        float trebleScale = clamp(uAudioHighMids * 0.8 + uAudioTreble * 1.2, 0.0, 2.5);
        offset = vec3(
            sin(t * 0.41 + seed + 5.1) * translationAmplitude * (1.0 + bassScale),
            sin(t * 0.29 + seed * 1.3 + 2.6) * translationAmplitude * (1.0 + midsScale),
            sin(t * 0.47 + seed * 1.9 + 0.8) * translationAmplitude * (1.0 + trebleScale)
        );
    } else {
        offset = vec3(
            sin(t * 0.41 + seed + 5.1),
            sin(t * 0.29 + seed * 1.3 + 2.6),
            sin(t * 0.47 + seed * 1.9 + 0.8)
        ) * translationAmplitude;
    }

    mat4 result = transform;
    result[0].xyz = rot * transform[0].xyz;
    result[1].xyz = rot * transform[1].xyz;
    result[2].xyz = rot * transform[2].xyz;
    result[3].xyz = transform[3].xyz + localCenter - rot * localCenter + offset;

    return result;
}

// the narrowed illumination and colour-spectrum routes on this vertex: (glow, hue turns), scaled on the CPU
#define dAudioScopedLight
vec2 audioScopedLight(float instanceIndex, float groupId) {
    if (uAudioScopeCount == 0) return vec2(0.0);
    return vec2(scopedDrive(8, instanceIndex, groupId, false), scopedDrive(9, instanceIndex, groupId, false));
}


// the motion loop (Ludo, 2026-12-01): a closed motion of every part of an object (tower, vortex, gravity) that the other
// routes distort. It is added to the matrix the other routes produce, computed from the *home* transform, a part keeps its
// size, and a part is home at phase 0 and at phase 1. The tower's slot comes from the instance index, the object's layout
// and the tower's basis, so no instance data is uploaded. Under LoopRest the object is not touched. The constants are
// motion-loop.ts's, so the TypeScript mirror (the tests) and this cannot drift
#define LoopRest ${f(LoopRest)}
#define LoopStagger ${f(LoopStagger)}
#define LoopHoldIn ${f(LoopHoldIn)}
#define LoopHoldOut ${f(LoopHoldOut)}
#define LoopVortexTurns ${f(LoopVortexTurns)}
#define LoopVortexCore ${f(LoopVortexCore)}
#define LoopVortexExpand ${f(LoopVortexExpand)}
#define LoopVortexLift ${f(LoopVortexLift)}
#define LoopFloor ${f(LoopFloor)}
#define LoopFallEnd ${f(LoopFallEnd)}
#define LoopBounceEnd ${f(LoopBounceEnd)}
#define LoopRestEnd ${f(LoopRestEnd)}
#define LoopBounceHeight ${f(LoopBounceHeight)}
#define AttractBlendStart ${f(AttractBlendStart)}
#define ShapeStagger ${f(ShapeStagger)}
#define ShapeHoldIn ${f(ShapeHoldIn)}
#define ShapeHoldOut ${f(ShapeHoldOut)}
#define ShapeLeave ${f(ShapeLeave)}
#define ShapeHome ${f(ShapeHome)}

// the part's rank (0-1): its shelf's first copy, then the copy; it staggers the loop
float loopRank(float instanceIndex) {
    return uOrderPivot.w + uOrderRight.w * (instanceIndex / max(float(uInstanceCount) - 1.0, 1.0));
}

// the part's progress through the loop, 0 at home before it leaves and after it is back
float loopProgress(float instanceIndex) {
    float rank = loopRank(instanceIndex);
    return clamp(uLoopPhase * (1.0 + LoopStagger) - rank * LoopStagger, 0.0, 1.0);
}

// out, hold, back: 0 at both ends
float loopEase(float u) {
    return smoothstep(0.0, LoopHoldIn, u) * (1.0 - smoothstep(LoopHoldOut, 1.0, u));
}

// gravity: the share of the fall done (w^2 down, the floor, a smoothstep back up) and the bounce's hop
float loopFall(float u) {
    if (u < LoopFallEnd) {
        float w = u / LoopFallEnd;
        return w * w;
    }
    if (u < LoopRestEnd) return 1.0;
    float w = (u - LoopRestEnd) / (1.0 - LoopRestEnd);
    return 1.0 - w * w * (3.0 - 2.0 * w);
}
float loopHop(float u) {
    if (u < LoopFallEnd || u >= LoopBounceEnd) return 0.0;
    float w = (u - LoopFallEnd) / (LoopBounceEnd - LoopFallEnd);
    return 4.0 * w * (1.0 - w);
}

mat4 applyLoop(mat4 transform, mat4 home, float instanceIndex) {
    if (uOrderDrive <= LoopRest || uOrderLayout.x <= 0.0) return transform;
    if (uLoopKind > 4.5) {
        // shape: the part flies from home to its target in the shape (texel uShapeBase + instance, laid out by the app once a
        // round), holds, and flies home; a smaller stagger and a longer hold than the tower's, so every rank holds together
        // (motion-loop.ts shapeShare is the mirror). Only the translation: the part keeps its size and its rotation, never mirrored
        if (uShapeBase < 0.0) return transform;
        float v = clamp(uLoopPhase * (1.0 + ShapeStagger) - loopRank(instanceIndex) * ShapeStagger, 0.0, 1.0);
        float e = smoothstep(ShapeLeave, ShapeHoldIn, v) * (1.0 - smoothstep(ShapeHoldOut, ShapeHome, v)) * uOrderDrive;
        if (e <= 0.0) return transform;
        vec3 from = home[3].xyz + mat3(home) * uOrderPivot.xyz;
        vec3 target = readFromTexture(tShapeTarget, uShapeBase + instanceIndex, uShapeDim).xyz;
        vec3 toward = cross(uOrderRight.xyz, uOrderUp);
        transform[3].xyz += (target - from) * e + toward * (uOrderOrigin.w * sin(3.14159265 * e));
        return transform;
    }
    if (uLoopKind > 3.5) {
        // attract: the part's offset from home is the simulation's (attract.frag.ts), not a function of the phase; a part
        // that is not in it (base < 0) stays home, and the display blends to exactly home at the round's end
        if (uAttractBase < 0.0) return transform;
        vec3 offset = readFromTexture(tAttractState, 2.0 * (uAttractBase + instanceIndex), uAttractDim).xyz;
        transform[3].xyz += offset * (1.0 - smoothstep(AttractBlendStart, 1.0, uLoopPhase));
        return transform;
    }
    float u = loopProgress(instanceIndex);
    if (u <= 0.0 || u >= 1.0) return transform;

    vec3 from = home[3].xyz + mat3(home) * uOrderPivot.xyz;
    vec3 center = uLoopCenter.xyz;
    float R = uLoopCenter.w;
    float A = uOrderDrive;

    if (uLoopKind < 1.5) {
        // tower: the part's slot is (instance mod columns, instance / columns) along right and up
        float e = loopEase(u) * A;
        float row = floor((instanceIndex + 0.5) / uOrderLayout.x);
        float col = instanceIndex - row * uOrderLayout.x;
        vec3 slot = uOrderOrigin.xyz
            + uOrderRight.xyz * (uOrderLayout.w + (col + 0.5) * uOrderLayout.y)
            + uOrderUp * (uOrderLayout.z + (row + 0.5) * uOrderLayout.y);
        vec3 toward = cross(uOrderRight.xyz, uOrderUp);
        transform[3].xyz += (slot - from) * e + toward * (uOrderOrigin.w * sin(3.14159265 * e));
        return transform;
    }
    if (uLoopKind < 2.5) {
        // vortex: a swirl about the axis through the centre; the angular speed is a Lamb-Oseen vortex's (a solid core,
        // falling as 1/r^2 outside), the part turns with the flow, grows out and spirals up, and unwinds back
        vec3 d = from - center;
        vec3 rho = d - dot(d, uOrderUp) * uOrderUp;
        float r = length(rho);
        float x = r / (LoopVortexCore * R);
        x *= x;
        float w = x < 1e-4 ? 1.0 : (1.0 - exp(-x)) / x;
        float e = loopEase(u) * A;
        float th = 6.2831853 * LoopVortexTurns * w * e;
        float cs = cos(th), sn = sin(th);
        vec3 k = uOrderUp;
        mat3 rot = mat3(
            cs + k.x * k.x * (1.0 - cs), k.y * k.x * (1.0 - cs) + k.z * sn, k.z * k.x * (1.0 - cs) - k.y * sn,
            k.x * k.y * (1.0 - cs) - k.z * sn, cs + k.y * k.y * (1.0 - cs), k.z * k.y * (1.0 - cs) + k.x * sn,
            k.x * k.z * (1.0 - cs) + k.y * sn, k.y * k.z * (1.0 - cs) - k.x * sn, cs + k.z * k.z * (1.0 - cs)
        );
        float lift = LoopVortexLift * R * e * (1.0 - 0.5 * clamp(r / R, 0.0, 1.0));
        vec3 t = center + rot * (transform[3].xyz - center) + rot * rho * (LoopVortexExpand * e) + uOrderUp * lift;
        transform[0].xyz = rot * transform[0].xyz;
        transform[1].xyz = rot * transform[1].xyz;
        transform[2].xyz = rot * transform[2].xyz;
        transform[3].xyz = t;
        return transform;
    }
    // gravity: down is minus the axis; a part falls from its height to the floor, bounces, rests and rises back
    float D = max(dot(from - center, uOrderUp) + LoopFloor * R, 0.0);
    transform[3].xyz -= uOrderUp * (D * A * (loopFall(u) - LoopBounceHeight * loopHop(u)));
    return transform;
}

// a flight to the rest pose and away from it, a closed form of the time: at uFlyFrom.xyz from it until uFlyFrom.w, home
// a leg later, away again from uFlyTo.w, at uFlyTo.xyz from it a leg after that
mat4 applyFly(mat4 transform) {
    if (uFlyLeg <= 0.0) return transform;
    float arrive = smoothstep(0.0, 1.0, (uTime - uFlyFrom.w) / uFlyLeg);
    float leave = smoothstep(0.0, 1.0, (uTime - uFlyTo.w) / uFlyLeg);
    transform[3].xyz += uFlyFrom.xyz * (1.0 - arrive) + uFlyTo.xyz * leave;
    return transform;
}

mat4 applyTransformAnimation(mat4 transform, float instanceIndex, float uObjectId) {
    return applyFly(applyLoop(applyObjectTransform(applyTumble(transform, instanceIndex, uObjectId), instanceIndex, uObjectId), transform, instanceIndex));
}
`;
