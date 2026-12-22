import * as THREE from 'three';

const vertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = cameraPosition - wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Output is written in display (sRGB) space on purpose: no lighting, so the
// palette and the overlay texture (NoColorSpace) are authored as final colors.
const fragment = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
uniform sampler2D uOverlay;
uniform float uTime;

// Pastel iridescence: channels stay in ~0.68..1.0 so nothing gets neon.
vec3 palette(float t) {
  return 0.84 + 0.16 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  float facing = abs(dot(n, v));
  float tilt = v.x;                       // sweeps as the card turns
  float diag = vUv.x * 0.8 + vUv.y;

  // Thin-film style hue drift, pushed toward pastel.
  float hue = diag * 0.85 + tilt * 0.8 + (1.0 - facing) * 0.5 + uTime * 0.015;
  vec3 irid = palette(hue);
  vec3 base = mix(vec3(0.975, 0.965, 0.955), irid, 0.85);

  // Broad soft bands.
  float bands = 0.5 + 0.5 * sin(diag * 7.0 + tilt * 6.0);
  base += 0.03 * bands;

  // Moving glint tied to the card angle.
  float center = 0.55 + tilt * 1.6;
  float glint = exp(-pow((diag - center) * 3.2, 2.0));
  base += vec3(1.0) * glint * 0.16;

  // Gentle vignette so the face is not flat.
  vec2 c = vUv - 0.5;
  base *= 1.0 - dot(c, c) * 0.22;

  vec4 o = texture2D(uOverlay, vUv);
  gl_FragColor = vec4(mix(base, o.rgb, o.a), 1.0);
}
`;

export function createHoloMaterial(overlay: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      uOverlay: { value: overlay },
      uTime: { value: 0 },
    },
  });
}
