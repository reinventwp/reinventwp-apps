import { Box } from "@mui/material";
import { useEffect, useRef } from "react";
import type { FluidGradientColorPack } from "../palette";
import type {
  FluidGradientOrbExternalForce,
  FluidGradientOrbForceShape,
} from "./externalForce";
import forcePhysics from "./forcePhysics";
import type { FluidGradientOrbDebugView } from "./types";

interface FluidGradientOrbCanvasProps {
  colorPack: FluidGradientColorPack;
  colorIntensity: number;
  movementSpeed: number;
  loudness: number;
  debugView: FluidGradientOrbDebugView;
  externalForce?: FluidGradientOrbExternalForce;
  surface?: "box" | "orb";
}

const vertexShaderSource = `
  attribute vec2 aPosition;
  varying vec2 vUv;

  void main() {
    vUv = aPosition * 0.5 + 0.5;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const fragmentShaderSource = `
  precision highp float;

  varying vec2 vUv;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uAudioTime;
  uniform float uIntensity;
  uniform float uLoudness;
  uniform float uOrb;
  uniform float uDebugView;
  uniform float uExternalForceEnabled;
  uniform float uExternalForceEnergy;
  uniform float uExternalForceMemory;
  uniform float uExternalButterflyEffect;
  uniform float uExternalForceDistance;
  uniform float uExternalForceSensitivity;
  uniform float uExternalForcePhysics;
  uniform vec4 uExternalShapeA;
  uniform vec4 uExternalShapeB;
  uniform vec3 uExternalShapePhase;
  uniform vec3 uColor0;
  uniform vec3 uColor1;
  uniform vec3 uColor2;
  uniform vec3 uColor3;

  float random(vec2 point) {
    return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 point) {
    vec2 cell = floor(point);
    vec2 local = fract(point);
    vec2 curve = local * local * (3.0 - 2.0 * local);
    return mix(
      mix(random(cell), random(cell + vec2(1.0, 0.0)), curve.x),
      mix(
        random(cell + vec2(0.0, 1.0)),
        random(cell + vec2(1.0, 1.0)),
        curve.x
      ),
      curve.y
    );
  }

  float fluidNoise(vec2 point) {
    float value = 0.0;
    float amplitude = 0.52;
    mat2 rotation = mat2(0.8, -0.6, 0.6, 0.8);

    for (int octave = 0; octave < 4; octave++) {
      value += noise(point) * amplitude;
      point = rotation * point * 2.03 + 7.13;
      amplitude *= 0.5;
    }

    return value;
  }

  float field(vec2 point, vec2 center, float size) {
    vec2 delta = point - center;
    return exp(-dot(delta, delta) * size);
  }

  float roundedRectangleDistance(vec2 point, vec2 halfSize, float radius) {
    vec2 distanceToEdge = abs(point) - halfSize + radius;
    return min(max(distanceToEdge.x, distanceToEdge.y), 0.0)
      + length(max(distanceToEdge, 0.0))
      - radius;
  }

  vec2 voiceMassMotion(float seed, float audioTime) {
    return vec2(
      fluidNoise(vec2(seed, audioTime * 0.31 + seed * 1.7)),
      fluidNoise(vec2(audioTime * 0.27 - seed * 2.1, seed + 4.3))
    ) * 2.0 - 1.0;
  }

  vec4 voiceSkeletonExtents(
    float aspect,
    float audioTime,
    float audioPressure
  ) {
    float expansionPressure = pow(audioPressure, 0.64);
    float leftExpansion = clamp(
      expansionPressure * (
        0.42 + fluidNoise(vec2(audioTime * 0.47, 2.7)) * 0.82
      ),
      0.0,
      1.0
    );
    float rightExpansion = clamp(
      expansionPressure * (
        0.42 + fluidNoise(vec2(6.4, audioTime * 0.53)) * 0.82
      ),
      0.0,
      1.0
    );
    float bottomExpansion = clamp(
      expansionPressure * (
        0.38 + fluidNoise(vec2(audioTime * 0.59, 10.8)) * 0.9
      ),
      0.0,
      1.0
    );
    float topExpansion = clamp(
      expansionPressure * (
        0.38 + fluidNoise(vec2(14.2, audioTime * 0.43)) * 0.9
      ),
      0.0,
      1.0
    );

    return vec4(
      aspect * mix(0.68, 0.99, leftExpansion),
      aspect * mix(0.68, 0.99, rightExpansion),
      mix(0.32, 0.94, bottomExpansion),
      mix(0.32, 0.94, topExpansion)
    );
  }

  vec2 voiceSkeletonHalfSize(
    float aspect,
    float audioTime,
    float audioPressure
  ) {
    if (uOrb > 0.5) {
      float pressure = pow(audioPressure, 0.62);
      float horizontal = fluidNoise(vec2(audioTime * 0.34, 3.8)) * 2.0 - 1.0;
      float vertical = fluidNoise(vec2(8.7, audioTime * 0.29)) * 2.0 - 1.0;

      return vec2(
        0.61 + horizontal * pressure * 0.1,
        0.61 + vertical * pressure * 0.1
      );
    }

    vec4 extents = voiceSkeletonExtents(
      aspect,
      audioTime,
      audioPressure
    );

    return vec2(
      (extents.x + extents.y) * 0.5,
      (extents.z + extents.w) * 0.5
    );
  }

  vec2 voiceSkeletonCenter(
    float aspect,
    float audioTime,
    float audioPressure
  ) {
    if (uOrb > 0.5) {
      float pressure = pow(audioPressure, 0.72);
      vec2 drift = vec2(
        fluidNoise(vec2(audioTime * 0.23, 13.7)),
        fluidNoise(vec2(19.2, audioTime * 0.2))
      ) * 2.0 - 1.0;

      return drift * pressure * 0.22;
    }

    vec4 extents = voiceSkeletonExtents(
      aspect,
      audioTime,
      audioPressure
    );
    vec2 asymmetricOffset = vec2(
      (extents.y - extents.x) * 0.5,
      (extents.w - extents.z) * 0.5
    );
    float horizontalDrift = noise(vec2(audioTime * 0.19, 11.3)) * 2.0 - 1.0;
    float verticalDrift = noise(vec2(17.8, audioTime * 0.23)) * 2.0 - 1.0;
    float driftPressure = pow(audioPressure, 0.8);

    return asymmetricOffset + vec2(
        horizontalDrift * aspect * 0.08,
        verticalDrift * 0.14
      ) * driftPressure;
  }

  float voiceSkeletonDistance(
    vec2 point,
    float aspect,
    float audioTime,
    float audioPressure
  ) {
    vec2 halfSize = voiceSkeletonHalfSize(
      aspect,
      audioTime,
      audioPressure
    );
    vec2 skeletonCenter = voiceSkeletonCenter(
      aspect,
      audioTime,
      audioPressure
    );
    vec2 skeletonPoint = point - skeletonCenter;
    vec2 normalizedPoint = skeletonPoint / max(halfSize, vec2(0.001));
    float perimeterPhase = atan(normalizedPoint.y, normalizedPoint.x);
    vec2 loopPoint = vec2(cos(perimeterPhase), sin(perimeterPhase));
    float broadVibration = fluidNoise(
      loopPoint * 1.45 + vec2(audioTime * 0.24, -audioTime * 0.18)
    ) * 2.0 - 1.0;
    float middleVibration = fluidNoise(
      loopPoint * 3.4 + vec2(5.1 - audioTime * 0.31, audioTime * 0.27)
    ) * 2.0 - 1.0;
    float fineVibration = noise(
      loopPoint * 8.7 + vec2(audioTime * 0.43, 7.3 - audioTime * 0.36)
    ) * 2.0 - 1.0;
    float horizontalVibration = noise(vec2(
      normalizedPoint.x * 6.8 + audioTime * 0.34,
      3.4 - audioTime * 0.23
    )) * 2.0 - 1.0;
    float verticalVibration = noise(vec2(
      normalizedPoint.y * 6.8 - audioTime * 0.29,
      8.2 + audioTime * 0.21
    )) * 2.0 - 1.0;
    float edgeDirection = step(
      abs(normalizedPoint.x),
      abs(normalizedPoint.y)
    );
    float edgeVibration = mix(
      verticalVibration,
      horizontalVibration,
      edgeDirection
    );
    float voiceVibration = broadVibration * 0.34
      + middleVibration * 0.25
      + fineVibration * 0.11
      + edgeVibration * 0.3;
    float vibrationPressure = pow(audioPressure, 0.55);

    if (uOrb > 0.5) {
      float radialDistance = (length(normalizedPoint) - 1.0)
        * min(halfSize.x, halfSize.y);
      float travellingWave = sin(perimeterPhase - audioTime * 0.92);
      float asymmetricWave = sin(
        perimeterPhase * 2.0 + audioTime * 0.57 + 1.8
      );
      float circularVibration = broadVibration * 0.085
        + travellingWave * 0.07
        + asymmetricWave * 0.035;

      return radialDistance
        - circularVibration * vibrationPressure;
    }

    return roundedRectangleDistance(skeletonPoint, halfSize, 0.36)
      - voiceVibration * vibrationPressure * 0.32;
  }

  vec3 externalForceAt(vec2 point, float forceTime) {
    if (uExternalForceEnabled < 0.5) return vec3(0.0);

    float energy = max(
      clamp(uExternalForceEnergy, 0.0, 1.0),
      clamp(uExternalForceMemory, 0.0, 1.0) * 0.78
    );
    if (energy < 0.001) return vec3(0.0);

    vec2 shapeAspect = max(uExternalShapeA.xy, vec2(0.01));
    float orientation = uExternalShapeA.z;
    float cosine = cos(orientation);
    float sine = sin(orientation);
    vec2 rotated = vec2(
      point.x * cosine + point.y * sine,
      -point.x * sine + point.y * cosine
    );
    vec2 local = rotated / shapeAspect;
    float angle = atan(local.y, local.x);
    float topology =
      sin(angle * 3.0 + uExternalShapePhase.x) * uExternalShapeB.y
      + sin(angle * 4.0 + uExternalShapePhase.y) * uExternalShapeB.z
      + sin(angle * 5.0 + uExternalShapePhase.z) * uExternalShapeB.w
      - uExternalShapeA.w * pow(abs(cos(angle - orientation)), 8.0);
    topology += sin(
      angle * 9.0 + forceTime * 0.76 + uExternalShapePhase.y
    ) * uExternalShapeB.x * (0.012 + energy * 0.028);
    topology += sin(
      angle * 14.0 - forceTime * 0.48 + uExternalShapePhase.z
    ) * uExternalShapeB.x * (0.006 + energy * 0.014);

    float sensitivity = clamp(uExternalForceSensitivity / 100.0, 0.0, 2.0);
    float shapeScale = 1.0 + pow(energy, 0.68) * 0.28 * sensitivity;
    float loopRadius = 0.57 * shapeScale * (1.0 + topology);
    float signedDistance = length(local) - loopRadius;
    float distanceControl = clamp(uExternalForceDistance / 100.0, 0.0, 1.0);
    float width = 0.024 + distanceControl * 0.24;
    float magnitude = exp(
      -(signedDistance * signedDistance) / max(width * width * 2.0, 0.0001)
    ) * pow(energy, 0.68);

    vec2 localRadial = normalize(local + vec2(0.0001));
    vec2 scaledRadial = normalize(localRadial * shapeAspect);
    vec2 radial = normalize(vec2(
      scaledRadial.x * cosine - scaledRadial.y * sine,
      scaledRadial.x * sine + scaledRadial.y * cosine
    ) + vec2(0.0001));
    vec2 tangent = vec2(-radial.y, radial.x);
    vec2 flow;

    if (uExternalForcePhysics < 0.5) {
      float polarity = signedDistance / (abs(signedDistance) + width);
      flow = -radial
        * polarity
        * magnitude
        * (0.2 + energy * 0.24);
    } else if (uExternalForcePhysics > 1.5) {
      float collisionSide = signedDistance < 0.0 ? -1.0 : 1.0;
      float wake = sin(angle * 3.0 - forceTime * 1.7 + uExternalShapePhase.x);
      flow = (
        radial * collisionSide * (0.22 + energy * 0.22)
        + tangent * wake * (0.1 + uExternalShapeB.x * 0.13)
      ) * magnitude;
    } else {
      float windAngle = orientation + sin(forceTime * 0.42) * 0.72;
      vec2 wind = vec2(cos(windAngle), sin(windAngle));
      float swirl = sin(angle * 2.0 - forceTime * 1.3 + uExternalShapePhase.y);
      flow = (
        wind * (0.16 + energy * 0.2)
        + tangent * swirl * (0.11 + uExternalShapeB.x * 0.12)
      ) * magnitude;
    }

    return vec3(flow * uExternalButterflyEffect, magnitude);
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 point = vUv * 2.0 - 1.0;
    point.x *= aspect;

    float time = uTime;

    if (uOrb > 1.5) {
      float audioPressure = pow(clamp(uLoudness, 0.0, 1.0), 0.72);
      float audioTime = uAudioTime;
      time *= 0.9 + audioPressure * 0.16;
      vec2 broadFlow = vec2(
        fluidNoise(point * 0.64 + vec2(time * 0.17, 2.8 - time * 0.13)),
        fluidNoise(point * 0.59 + vec2(6.3 - time * 0.14, time * 0.16))
      ) - 0.5;
      vec3 externalField = externalForceAt(point, audioTime);
      float rotationAngle = time * 0.08
        + sin(audioTime * 0.61) * audioPressure * 0.08;
      mat2 orbRotation = mat2(
        cos(rotationAngle),
        -sin(rotationAngle),
        sin(rotationAngle),
        cos(rotationAngle)
      );
      vec2 waveCenter0 = vec2(
        sin(audioTime * 0.31 + 0.4) * 0.38,
        cos(audioTime * 0.27 + 1.2) * 0.31
      );
      vec2 waveCenter1 = vec2(
        cos(audioTime * 0.24 + 2.3) * 0.52,
        sin(audioTime * 0.29 + 0.7) * 0.4
      );
      vec2 waveVector0 = point - waveCenter0;
      vec2 waveVector1 = point - waveCenter1;
      float waveDistance0 = length(waveVector0);
      float waveDistance1 = length(waveVector1);
      float waveNoise0 = fluidNoise(
        point * 1.25 + vec2(audioTime * 0.21, 4.7 - audioTime * 0.16)
      ) * 2.0 - 1.0;
      float waveNoise1 = fluidNoise(
        point * 0.92 + vec2(8.1 - audioTime * 0.14, audioTime * 0.19)
      ) * 2.0 - 1.0;
      float wave0 = sin(
        waveDistance0 * 8.2 - audioTime * 5.1 + waveNoise0 * 1.35
      );
      float wave1 = sin(
        waveDistance1 * 6.4 - audioTime * 3.8 + waveNoise1 * 1.6 + 2.1
      );
      float arcMask0 = smoothstep(-0.45, 0.62, dot(
        normalize(waveVector0 + vec2(0.001)),
        normalize(vec2(cos(audioTime * 0.37), sin(audioTime * 0.37)))
      ) + waveNoise1 * 0.34);
      float arcMask1 = smoothstep(-0.52, 0.56, dot(
        normalize(waveVector1 + vec2(0.001)),
        normalize(vec2(cos(2.4 - audioTime * 0.29), sin(2.4 - audioTime * 0.29)))
      ) - waveNoise0 * 0.3);
      float waveFalloff0 = exp(-waveDistance0 * waveDistance0 * 0.78);
      float waveFalloff1 = exp(-waveDistance1 * waveDistance1 * 0.7);
      vec2 waveFlow = normalize(waveVector0 + vec2(0.001))
        * wave0 * arcMask0 * waveFalloff0 * 0.13
        + normalize(waveVector1 + vec2(0.001))
          * wave1 * arcMask1 * waveFalloff1 * 0.1;
      vec2 warpedOrb = orbRotation * point
        + broadFlow * (0.72 + audioPressure * 0.12)
        + waveFlow * audioPressure
        + externalField.xy;
      float speechWave = sin(audioTime * 1.18) * audioPressure;
      float speechWaveSecond = sin(audioTime * 0.91 + 2.1) * audioPressure;
      vec2 center0 = vec2(
        -0.52 + sin(time * 0.92) * 0.34 + speechWave * 0.19,
        0.37 + cos(time * 0.76) * 0.28
      );
      vec2 center1 = vec2(
        0.32 + cos(time * 0.84 + 1.3) * 0.38,
        0.48 + sin(time * 0.72 + 0.7) * 0.28 + speechWaveSecond * 0.17
      );
      vec2 center2 = vec2(
        0.5 + sin(time * 0.78 + 2.2) * 0.36 - speechWave * 0.16,
        -0.36 + cos(time * 0.94 + 0.4) * 0.3
      );
      vec2 center3 = vec2(
        -0.3 + cos(time * 0.69 + 2.7) * 0.38,
        -0.46 + sin(time * 0.88 + 1.8) * 0.3 - speechWaveSecond * 0.18
      );
      center0 += externalForceAt(center0, audioTime).xy * 0.72;
      center1 += externalForceAt(center1, audioTime).xy * 0.72;
      center2 += externalForceAt(center2, audioTime).xy * 0.72;
      center3 += externalForceAt(center3, audioTime).xy * 0.72;
      float detailA = fluidNoise(
        warpedOrb * 0.73 + vec2(time * 0.1, 4.2 - time * 0.08)
      );
      float detailB = fluidNoise(
        warpedOrb * 0.68 + vec2(5.8 - time * 0.09, time * 0.11)
      );
      float fieldScale = 2.48 - audioPressure * 0.13;
      float weight0 = 1.35 * pow(
        field(warpedOrb, center0, fieldScale)
          * (0.42 + detailA * 0.96)
          + 0.025,
        1.48
      );
      float weight1 = pow(
        field(warpedOrb, center1, fieldScale * 0.94)
          * (0.48 + detailB * 0.92)
          + 0.025,
        1.48
      );
      float weight2 = pow(
        field(warpedOrb, center2, fieldScale * 1.05)
          * (1.35 - detailA * 0.88)
          + 0.025,
        1.48
      );
      float weight3 = pow(
        field(warpedOrb, center3, fieldScale * 0.97)
          * (1.32 - detailB * 0.82)
          + 0.025,
        1.48
      );
      float totalWeight = weight0 + weight1 + weight2 + weight3;
      vec3 orbColor = (
        uColor0 * weight0
          + uColor1 * weight1
          + uColor2 * weight2
          + uColor3 * weight3
      ) / totalWeight;
      float luminance = dot(orbColor, vec3(0.299, 0.587, 0.114));
      orbColor = mix(
        vec3(luminance),
        orbColor,
        mix(0.82, 1.2, uIntensity)
      );
      orbColor = (orbColor - 0.5)
        * mix(1.0, 1.24, uIntensity)
        + 0.5;
      float warmArc = max(
        wave0 * arcMask0 * waveFalloff0,
        wave1 * arcMask1 * waveFalloff1
      ) * audioPressure;
      float coolBasin = max(
        -wave0 * arcMask0 * waveFalloff0,
        -wave1 * arcMask1 * waveFalloff1
      ) * audioPressure;
      orbColor = mix(orbColor, vec3(1.0, 0.68, 0.58), warmArc * 0.14);
      orbColor = mix(orbColor, vec3(0.31, 0.27, 0.75), coolBasin * 0.12);
      orbColor *= mix(0.98, 1.04, uIntensity);
      float edgeShade = smoothstep(0.68, 1.18, length(point));
      orbColor *= 1.0 - edgeShade * 0.075;

      if (uDebugView > 1.5) {
        float forceMagnitude = audioPressure * (
          length(waveFlow) * 5.6
            + abs(speechWave) * 0.52
            + abs(speechWaveSecond) * 0.52
        );
        float forceInk = smoothstep(0.012, 0.82, forceMagnitude);
        gl_FragColor = vec4(vec3(1.0 - forceInk), 1.0);
        return;
      }

      gl_FragColor = vec4(clamp(orbColor, 0.0, 1.0), 1.0);
      return;
    }

    vec2 flowPoint = point * 0.72;
    vec2 firstWarp = vec2(
      fluidNoise(flowPoint + vec2(time * 0.31, -time * 0.21)),
      fluidNoise(flowPoint + vec2(5.2 - time * 0.22, 1.3 + time * 0.28))
    ) - 0.5;
    vec2 secondWarp = vec2(
      fluidNoise(flowPoint + firstWarp * 2.2 + vec2(1.7, 8.4 + time * 0.17)),
      fluidNoise(flowPoint + firstWarp * 2.2 + vec2(8.3 - time * 0.19, 2.8))
    ) - 0.5;
    float audioPressure = pow(clamp(uLoudness, 0.0, 1.0), 0.62);
    vec3 externalField = externalForceAt(point, uAudioTime);

    if (uDebugView > 1.5) {
      float forceInk = clamp(pow(externalField.z, 0.68) * 1.14, 0.0, 1.0);
      gl_FragColor = vec4(vec3(1.0 - forceInk), 1.0);
      return;
    }

    vec2 audioWarp = vec2(
      fluidNoise(point * 1.34 + secondWarp * 1.8 + vec2(6.2, time * 0.11)),
      fluidNoise(point * 1.27 + firstWarp * 1.7 + vec2(-time * 0.1, 9.1))
    ) - 0.5;
    float skeletonDistance = voiceSkeletonDistance(
      point,
      aspect,
      uAudioTime,
      audioPressure
    );
    vec2 skeletonHalfSize = voiceSkeletonHalfSize(
      aspect,
      uAudioTime,
      audioPressure
    );
    vec2 skeletonCenter = voiceSkeletonCenter(
      aspect,
      uAudioTime,
      audioPressure
    );
    vec2 skeletonPoint = point - skeletonCenter;
    float skeletonEpsilon = 0.015;
    vec2 skeletonGradient = normalize(vec2(
      voiceSkeletonDistance(
        point + vec2(skeletonEpsilon, 0.0),
        aspect,
        uAudioTime,
        audioPressure
      ) - voiceSkeletonDistance(
        point - vec2(skeletonEpsilon, 0.0),
        aspect,
        uAudioTime,
        audioPressure
      ),
      voiceSkeletonDistance(
        point + vec2(0.0, skeletonEpsilon),
        aspect,
        uAudioTime,
        audioPressure
      ) - voiceSkeletonDistance(
        point - vec2(0.0, skeletonEpsilon),
        aspect,
        uAudioTime,
        audioPressure
      )
    ) + vec2(0.0001));
    vec2 skeletonTangent = vec2(-skeletonGradient.y, skeletonGradient.x);
    float bandWidth = mix(
      0.14 + audioPressure * 0.13,
      0.18 + audioPressure * 0.17,
      uOrb
    );
    float normalizedBandDistance = skeletonDistance / bandWidth;
    float skeletonReach = exp(
      -normalizedBandDistance * normalizedBandDistance * 1.2
    );
    float propagationReach = exp(
      -abs(skeletonDistance) * mix(1.65, 0.72, audioPressure)
    );
    float foldPosition = normalizedBandDistance * 2.8;
    float magneticFold = (foldPosition / (1.0 + abs(foldPosition)))
      * skeletonReach
      * audioPressure
      * (0.34 + audioPressure * 0.14);
    vec2 magneticPull = -skeletonGradient
      * magneticFold
      * (1.0 - uOrb);
    vec2 normalizedSkeletonPoint = skeletonPoint
      / max(skeletonHalfSize, vec2(0.001));
    float perimeterPhase = atan(
      normalizedSkeletonPoint.y,
      normalizedSkeletonPoint.x
    );
    vec2 skeletonLoopPoint = vec2(
      cos(perimeterPhase),
      sin(perimeterPhase)
    );
    float voiceFlow = 0.48 + fluidNoise(
      skeletonLoopPoint * 2.75
        + vec2(uAudioTime * 0.26, 4.2 - uAudioTime * 0.21)
    ) * 0.52;
    vec2 dancingFlow = skeletonTangent
      * voiceFlow
      * skeletonReach
      * audioPressure
      * (0.18 + audioPressure * 0.14)
      * (1.0 - uOrb);
    float orbitalPulse = 0.42 + fluidNoise(
      skeletonLoopPoint * 1.85
        + vec2(3.7 - uAudioTime * 0.2, uAudioTime * 0.25)
    ) * 0.58;
    float orbRadius = length(skeletonPoint);
    vec2 curlPoint = point * 0.58 + vec2(
      uAudioTime * 0.22,
      -uAudioTime * 0.17
    );
    float curlEpsilon = 0.045;
    float curlDx = fluidNoise(curlPoint + vec2(curlEpsilon, 0.0))
      - fluidNoise(curlPoint - vec2(curlEpsilon, 0.0));
    float curlDy = fluidNoise(curlPoint + vec2(0.0, curlEpsilon))
      - fluidNoise(curlPoint - vec2(0.0, curlEpsilon));
    vec2 curlFlow = vec2(curlDy, -curlDx) / (curlEpsilon * 2.0);
    vec2 broadCurlPoint = point * 0.32 + vec2(
      5.3 - uAudioTime * 0.11,
      2.4 + uAudioTime * 0.14
    );
    float broadCurlDx = fluidNoise(
      broadCurlPoint + vec2(curlEpsilon, 0.0)
    ) - fluidNoise(
      broadCurlPoint - vec2(curlEpsilon, 0.0)
    );
    float broadCurlDy = fluidNoise(
      broadCurlPoint + vec2(0.0, curlEpsilon)
    ) - fluidNoise(
      broadCurlPoint - vec2(0.0, curlEpsilon)
    );
    vec2 broadCurlFlow = vec2(
      broadCurlDy,
      -broadCurlDx
    ) / (curlEpsilon * 2.0);
    float curlReach = exp(-orbRadius * orbRadius * 0.26);
    float broadRing = exp(-pow((orbRadius - 0.62) / 0.46, 2.0));
    float orbBreath = sin(
      perimeterPhase - uAudioTime * 0.66
    ) * 0.55 + sin(
      perimeterPhase * 2.0 + uAudioTime * 0.39 + 2.4
    ) * 0.22;
    vec2 orbCoherentFlow = (
      curlFlow * 0.12
        + broadCurlFlow * 0.28
        + skeletonTangent * orbitalPulse * broadRing * 0.1
        + skeletonGradient * orbBreath * broadRing * 0.05
    ) * curlReach
      * audioPressure
      * uOrb;
    float pressurePulse = fluidNoise(
      point * 0.74
        + vec2(uAudioTime * 0.23, 5.7 - uAudioTime * 0.19)
    ) * 2.0 - 1.0;
    vec2 propagatedFlow = (
      audioWarp * (0.24 + audioPressure * 0.22)
        + skeletonGradient * pressurePulse * 0.18 * (1.0 - uOrb)
        + skeletonTangent * voiceFlow * 0.1 * (1.0 - uOrb)
    ) * propagationReach * audioPressure;
    float vortexRadius = length(point);
    float vortexReach = 1.0 - smoothstep(0.08, 1.48, vortexRadius);
    float vortexPulse = 0.82 + sin(
      uAudioTime * 0.86 + vortexRadius * 4.1
    ) * 0.18;
    float vortexAngle = (
      uAudioTime * 0.72
        + fluidNoise(vec2(vortexRadius * 1.7, uAudioTime * 0.16)) * 1.35
    ) * audioPressure * vortexReach * vortexPulse;
    float vortexCos = cos(vortexAngle);
    float vortexSin = sin(vortexAngle);
    vec2 vortexPoint = vec2(
      point.x * vortexCos - point.y * vortexSin,
      point.x * vortexSin + point.y * vortexCos
    );
    vec2 vortexFlow = (vortexPoint - point) * uOrb;
    vec2 warped = point
      + firstWarp * 0.92
      + secondWarp * 0.68
      + audioWarp
        * audioPressure
        * (0.09 + skeletonReach * 0.16)
        * mix(1.0, 0.12, uOrb)
      + magneticPull
      + dancingFlow
      + orbCoherentFlow * 0.48
      + vortexFlow
      + propagatedFlow
      + externalField.xy * (0.62 + externalField.z * 0.46);

    vec2 center0 = vec2(
      -0.58 * aspect + sin(time * 0.82) * 0.42 * aspect,
      0.34 + cos(time * 0.61) * 0.38
    );
    vec2 center1 = vec2(
      0.12 * aspect + cos(time * 0.73 + 1.4) * 0.52 * aspect,
      0.52 + sin(time * 0.57 + 0.8) * 0.34
    );
    vec2 center2 = vec2(
      0.55 * aspect + sin(time * 0.64 + 2.1) * 0.4 * aspect,
      -0.42 + cos(time * 0.79 + 0.5) * 0.38
    );
    vec2 center3 = vec2(
      -0.3 * aspect + cos(time * 0.58 + 2.8) * 0.48 * aspect,
      -0.5 + sin(time * 0.7 + 1.7) * 0.36
    );

    float centerFalloff = mix(1.65, 0.72, audioPressure);
    float centerReach0 = exp(-abs(voiceSkeletonDistance(
      center0,
      aspect,
      uAudioTime,
      audioPressure
    )) * centerFalloff);
    float centerReach1 = exp(-abs(voiceSkeletonDistance(
      center1,
      aspect,
      uAudioTime,
      audioPressure
    )) * centerFalloff);
    float centerReach2 = exp(-abs(voiceSkeletonDistance(
      center2,
      aspect,
      uAudioTime,
      audioPressure
    )) * centerFalloff);
    float centerReach3 = exp(-abs(voiceSkeletonDistance(
      center3,
      aspect,
      uAudioTime,
      audioPressure
    )) * centerFalloff);
    float massResponse = audioPressure
      * (0.16 + audioPressure * 0.18)
      * mix(1.0, 2.7, uOrb);
    float massAudioTime = mix(uAudioTime, uAudioTime * 2.2, uOrb);
    center0 += voiceMassMotion(1.1, massAudioTime)
      * centerReach0
      * massResponse;
    center1 += voiceMassMotion(3.7, massAudioTime)
      * centerReach1
      * massResponse;
    center2 += voiceMassMotion(6.2, massAudioTime)
      * centerReach2
      * massResponse;
    center3 += voiceMassMotion(8.9, massAudioTime)
      * centerReach3
      * massResponse;
    center0 += externalForceAt(center0, uAudioTime).xy * 0.72;
    center1 += externalForceAt(center1, uAudioTime).xy * 0.72;
    center2 += externalForceAt(center2, uAudioTime).xy * 0.72;
    center3 += externalForceAt(center3, uAudioTime).xy * 0.72;

    float scale = mix(2.25, 1.35, clamp((aspect - 1.0) / 1.4, 0.0, 1.0));
    scale = mix(scale, 1.72, uOrb);
    float detail0 = fluidNoise(warped * 0.58 + vec2(time * 0.18, 3.1));
    float detail1 = fluidNoise(warped * 0.61 + vec2(4.8, -time * 0.16));
    float detail2 = fluidNoise(warped * 0.56 + vec2(-time * 0.2, 7.4));
    float detail3 = fluidNoise(warped * 0.64 + vec2(8.1, time * 0.14));
    float detailBase = mix(0.62, 0.82, uOrb);
    float detailStrength = mix(1.0, 0.4, uOrb);
    float weightPower = mix(1.55, 1.28, uOrb);
    float weight0 = pow(field(warped, center0, scale) * (detailBase + detail0 * detailStrength) + 0.02, weightPower);
    float weight1 = pow(field(warped, center1, scale * 0.92) * (detailBase + detail1 * detailStrength) + 0.02, weightPower);
    float weight2 = pow(field(warped, center2, scale * 1.08) * (detailBase + detail2 * detailStrength) + 0.02, weightPower);
    float weight3 = pow(field(warped, center3, scale * 0.96) * (detailBase + detail3 * detailStrength) + 0.02, weightPower);
    float total = weight0 + weight1 + weight2 + weight3;

    vec3 color = (
      uColor0 * weight0 +
      uColor1 * weight1 +
      uColor2 * weight2 +
      uColor3 * weight3
    ) / total;

    float contourPhase = perimeterPhase
      - uAudioTime * 0.48
      + fluidNoise(
        skeletonLoopPoint * 2.1
          + vec2(uAudioTime * 0.17, -uAudioTime * 0.13)
      ) * 1.55;
    float localContourResponse = skeletonReach
      * audioPressure
      * (0.18 + audioPressure * 0.2)
      * (1.0 - uOrb);
    color *= 1.0
      + sin(contourPhase * 2.2) * localContourResponse * 0.11;

    float orbHighlight = smoothstep(0.7, 0.98, fluidNoise(
      warped * 0.82 + vec2(1.7 - time * 0.13, time * 0.11)
    )) * uOrb;
    color = mix(color, vec3(1.0, 0.86, 0.91), orbHighlight * 0.16);

    float luminance = dot(color, vec3(0.299, 0.587, 0.114));
    float saturation = mix(
      mix(0.72, 1.42, uIntensity),
      mix(0.88, 1.38, uIntensity),
      uOrb
    );
    color = mix(vec3(luminance), color, saturation);
    float contrast = mix(
      mix(1.0, 1.34, uIntensity),
      mix(1.0, 1.27, uIntensity),
      uOrb
    );
    color = (color - 0.5) * contrast + 0.5;
    color *= mix(0.98, mix(1.1, 1.04, uOrb), uIntensity);
    float orbEdge = smoothstep(0.68, 1.18, length(point)) * uOrb;
    color *= 1.0 - orbEdge * 0.075;

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

/** Converts any browser-supported CSS color to normalized RGB. */
const colorToRGB = (color: string): [number, number, number] => {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d");

  if (!context) return [0, 0, 0];

  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return [red / 255, green / 255, blue / 255];
};

const neutralExternalShape: FluidGradientOrbForceShape = {
  aspectX: 1,
  aspectY: 1,
  orientation: 0,
  pinch: 0.015,
  turbulence: 0.16,
  harmonic3: 0.018,
  harmonic4: 0.012,
  harmonic5: 0.008,
  phase3: 0,
  phase4: 1.2,
  phase5: 2.4,
};

const externalShapeKeys = Object.keys(
  neutralExternalShape,
) as Array<keyof FluidGradientOrbForceShape>;

/** Creates and compiles one WebGL shader. */
const createShader = (
  gl: WebGLRenderingContext,
  type: number,
  source: string
) => {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }

  return shader;
};

export default function FluidGradientOrbCanvas({
  colorPack,
  colorIntensity,
  movementSpeed,
  loudness,
  debugView,
  externalForce,
  surface = "orb",
}: FluidGradientOrbCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const updateMovementSpeedRef = useRef<(speed: number) => void>(() => {});
  const updateLoudnessRef = useRef<(loudness: number) => void>(() => {});
  const updateExternalForceRef = useRef<() => void>(() => {});
  const externalForceRef = useRef(externalForce);
  const movementSpeedRef = useRef(movementSpeed);
  const loudnessRef = useRef(loudness);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      powerPreference: "low-power",
    });
    if (!gl) return undefined;

    const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = createShader(
      gl,
      gl.FRAGMENT_SHADER,
      fragmentShaderSource
    );
    if (!vertexShader || !fragmentShader) return undefined;

    const program = gl.createProgram();
    if (!program) return undefined;

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    gl.useProgram(program);
    const position = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const resolutionLocation = gl.getUniformLocation(program, "uResolution");
    const timeLocation = gl.getUniformLocation(program, "uTime");
    const audioTimeLocation = gl.getUniformLocation(program, "uAudioTime");
    const intensityLocation = gl.getUniformLocation(program, "uIntensity");
    const loudnessLocation = gl.getUniformLocation(program, "uLoudness");
    const orbLocation = gl.getUniformLocation(program, "uOrb");
    const debugViewLocation = gl.getUniformLocation(program, "uDebugView");
    const externalForceEnabledLocation = gl.getUniformLocation(
      program,
      "uExternalForceEnabled"
    );
    const externalForceEnergyLocation = gl.getUniformLocation(
      program,
      "uExternalForceEnergy"
    );
    const externalForceMemoryLocation = gl.getUniformLocation(
      program,
      "uExternalForceMemory"
    );
    const externalButterflyEffectLocation = gl.getUniformLocation(
      program,
      "uExternalButterflyEffect"
    );
    const externalForceDistanceLocation = gl.getUniformLocation(
      program,
      "uExternalForceDistance"
    );
    const externalForceSensitivityLocation = gl.getUniformLocation(
      program,
      "uExternalForceSensitivity"
    );
    const externalForcePhysicsLocation = gl.getUniformLocation(
      program,
      "uExternalForcePhysics"
    );
    const externalShapeALocation = gl.getUniformLocation(program, "uExternalShapeA");
    const externalShapeBLocation = gl.getUniformLocation(program, "uExternalShapeB");
    const externalShapePhaseLocation = gl.getUniformLocation(
      program,
      "uExternalShapePhase"
    );
    const colorLocations = colorPack.colors.map((_, index) =>
      gl.getUniformLocation(program, `uColor${index}`)
    );
    const colors = colorPack.colors.map(colorToRGB);
    colors.forEach((color, index) => {
      gl.uniform3fv(colorLocations[index], color);
    });
    gl.uniform1f(intensityLocation, Math.min(1, Math.max(0, colorIntensity)));
    gl.uniform1f(orbLocation, surface === "box" ? 0 : 2);
    gl.uniform1f(debugViewLocation, debugView === "force" ? 2 : 0);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let animationTime = 0;
    let audioTime = 0;
    let previousFrameTime = performance.now();
    let targetSpeed = Math.min(2, Math.max(0, movementSpeedRef.current));
    let currentSpeed = targetSpeed;
    let targetLoudness = Math.min(1, Math.max(0, loudnessRef.current));
    let currentLoudness = targetLoudness;
    let currentExternalEnergy = Math.min(
      1,
      Math.max(0, externalForceRef.current?.energy ?? 0)
    );
    let externalForceMemory = currentExternalEnergy;
    const currentExternalShape = {
      ...(externalForceRef.current?.shape ?? neutralExternalShape),
    };
    let isIntersecting = true;

    const resize = () => {
      const ratio = 0.55;
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      gl.viewport(0, 0, width, height);
      gl.uniform2f(resolutionLocation, width, height);
    };

    const draw = (now: number) => {
      frame = 0;
      if (!isIntersecting || document.visibilityState !== "visible") return;

      const elapsed = Math.min((now - previousFrameTime) / 1000, 0.1);
      previousFrameTime = now;
      currentSpeed +=
        (targetSpeed - currentSpeed) * Math.min(1, elapsed * 5);
      const loudnessResponse = targetLoudness > currentLoudness ? 24 : 5;
      currentLoudness +=
        (targetLoudness - currentLoudness) *
        Math.min(1, elapsed * loudnessResponse);
      const activeExternalForce = externalForceRef.current;
      const targetExternalEnergy = Math.min(
        1,
        Math.max(0, activeExternalForce?.energy ?? 0)
      );
      const externalEnergyResponse =
        targetExternalEnergy > currentExternalEnergy ? 22 : 6;
      currentExternalEnergy +=
        (targetExternalEnergy - currentExternalEnergy) *
        Math.min(1, elapsed * externalEnergyResponse);
      if (currentExternalEnergy > externalForceMemory) {
        externalForceMemory = currentExternalEnergy;
      } else {
        externalForceMemory +=
          (0 - externalForceMemory) * Math.min(1, elapsed * 0.72);
      }

      const targetExternalShape =
        activeExternalForce?.shape ?? neutralExternalShape;
      const externalShapeResponse = 10 + currentExternalEnergy * 5;
      externalShapeKeys.forEach((key) => {
        currentExternalShape[key] +=
          (targetExternalShape[key] - currentExternalShape[key]) *
          Math.min(1, elapsed * externalShapeResponse);
      });
      animationTime += elapsed * currentSpeed * 0.82;
      audioTime += elapsed * (1 + currentLoudness * 1.1);
      gl.uniform1f(timeLocation, animationTime);
      gl.uniform1f(audioTimeLocation, audioTime);
      gl.uniform1f(loudnessLocation, currentLoudness);
      gl.uniform1f(
        externalForceEnabledLocation,
        activeExternalForce ? 1 : 0
      );
      gl.uniform1f(externalForceEnergyLocation, currentExternalEnergy);
      gl.uniform1f(externalForceMemoryLocation, externalForceMemory);
      gl.uniform1f(
        externalButterflyEffectLocation,
        activeExternalForce?.butterflyEffect ?? 0
      );
      gl.uniform1f(
        externalForceDistanceLocation,
        activeExternalForce?.distance ?? 0
      );
      gl.uniform1f(
        externalForceSensitivityLocation,
        activeExternalForce?.sensitivity ?? 0
      );
      gl.uniform1f(
        externalForcePhysicsLocation,
        activeExternalForce
          ? forcePhysics.toUniform(activeExternalForce.physics)
          : 1
      );
      gl.uniform4f(
        externalShapeALocation,
        currentExternalShape.aspectX,
        currentExternalShape.aspectY,
        currentExternalShape.orientation,
        currentExternalShape.pinch
      );
      gl.uniform4f(
        externalShapeBLocation,
        currentExternalShape.turbulence,
        currentExternalShape.harmonic3,
        currentExternalShape.harmonic4,
        currentExternalShape.harmonic5
      );
      gl.uniform3f(
        externalShapePhaseLocation,
        currentExternalShape.phase3,
        currentExternalShape.phase4,
        currentExternalShape.phase5
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (
        (!reducedMotion.matches ||
          targetExternalEnergy > 0 ||
          externalForceMemory > 0.001) &&
        isIntersecting &&
        document.visibilityState === "visible" &&
        (targetSpeed > 0 ||
          currentSpeed > 0.001 ||
          targetLoudness > 0 ||
          currentLoudness > 0.001 ||
          targetExternalEnergy > 0 ||
          externalForceMemory > 0.001)
      ) {
        frame = window.requestAnimationFrame(draw);
      }
    };

    const restart = () => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      if (!isIntersecting || document.visibilityState !== "visible") return;

      previousFrameTime = performance.now();
      frame = window.requestAnimationFrame(draw);
    };

    updateMovementSpeedRef.current = (speed: number) => {
      targetSpeed = Math.min(2, Math.max(0, speed));
      if (!reducedMotion.matches && frame === 0) restart();
    };

    updateLoudnessRef.current = (nextLoudness: number) => {
      targetLoudness = Math.min(1, Math.max(0, nextLoudness));
      if (!reducedMotion.matches && frame === 0) restart();
    };

    updateExternalForceRef.current = () => {
      if (frame === 0) restart();
    };

    const resizeObserver = new ResizeObserver(() => {
      resize();
      restart();
    });
    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        isIntersecting = entry?.isIntersecting ?? true;
        restart();
      },
      { rootMargin: "64px" }
    );
    const handleVisibilityChange = () => restart();

    resize();
    resizeObserver.observe(canvas);
    intersectionObserver.observe(canvas);
    reducedMotion.addEventListener("change", restart);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    restart();

    return () => {
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      reducedMotion.removeEventListener("change", restart);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.cancelAnimationFrame(frame);
      updateMovementSpeedRef.current = () => {};
      updateLoudnessRef.current = () => {};
      updateExternalForceRef.current = () => {};
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
    };
  }, [colorIntensity, colorPack, debugView, surface]);

  useEffect(() => {
    updateMovementSpeedRef.current(movementSpeed);
  }, [movementSpeed]);

  useEffect(() => {
    updateLoudnessRef.current(loudness);
  }, [loudness]);

  useEffect(() => {
    externalForceRef.current = externalForce;
    updateExternalForceRef.current();
  }, [externalForce]);

  return (
    <Box
      component="canvas"
      ref={canvasRef}
      aria-hidden="true"
      sx={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        display: "block",
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        background:
          debugView === "force"
            ? "#ffffff"
            : `linear-gradient(125deg, ${colorPack.colors.join(", ")})`,
      }}
    />
  );
}
