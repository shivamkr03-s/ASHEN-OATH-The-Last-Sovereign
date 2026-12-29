import * as THREE from 'three';

export function createSkyDomeMaterial(
  topColor: string,
  horizonColor: string,
  bottomColor: string,
  sunColor: string,
  isEclipse = false
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(topColor) },
      uHorizonColor: { value: new THREE.Color(horizonColor) },
      uBottomColor: { value: new THREE.Color(bottomColor) },
      uSunColor: { value: new THREE.Color(sunColor) },
      // Positioned cleanly behind & above the cathedral towers so it frames the vista
      uSunDir: { value: new THREE.Vector3(0.337, 0.292, -0.96).normalize() },
      uTime: { value: 0 },
      uEclipse: { value: isEclipse ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uEclipse;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = d.y;
        vec3 col = mix(uHorizonColor, uTopColor, smoothstep(-0.02, 0.55, max(0.0, h)));
        col = mix(col, uBottomColor, smoothstep(0.0, 0.35, max(0.0, -h)));

        // Atmospheric horizon scattering band
        float horizGlow = exp(-abs(h - 0.04) * 7.5);
        col += mix(uHorizonColor, uSunColor, 0.35) * horizGlow * 0.22;

        // Multi-octave storm clouds catching sun/eclipse rim glow
        if (h > 0.01) {
          vec2 cuv = d.xz / (h + 0.16) * 1.45 + vec2(uTime * 0.008, uTime * 0.003);
          float c = fbm(cuv);
          float cDetail = fbm(cuv * 2.3 - vec2(uTime * 0.006, 0.0));
          float cloudDensity = smoothstep(0.36, 0.78, c * 0.72 + cDetail * 0.28);
          float cloudFade = smoothstep(0.01, 0.22, h);
          float sunEdge = pow(max(0.0, dot(d, normalize(uSunDir))), 5.0);
          vec3 cloudDark = mix(uTopColor * 0.55, uHorizonColor * 0.65, 0.45);
          vec3 cloudLit = uSunColor * (0.48 + sunEdge * 0.95);
          vec3 cloudCol = mix(cloudDark, cloudLit, smoothstep(0.45, 0.85, cDetail) * (0.35 + sunEdge * 0.65));
          col = mix(col, cloudCol, cloudDensity * cloudFade * 0.72);
        }

        // Moon / Sun / Dark Eclipse framing the cathedral spires
        float sd = max(0.0, dot(d, normalize(uSunDir)));
        float wideHalo = pow(sd, 6.0) * 0.14;
        float tightHalo = pow(sd, 48.0) * 0.36;
        col += uSunColor * (wideHalo + tightHalo);

        if (uEclipse > 0.5) {
          float ring = smoothstep(0.9935, 0.9964, sd) * (1.0 - smoothstep(0.9966, 0.9978, sd));
          float corona = pow(max(0.0, dot(d, normalize(uSunDir))), 120.0) * 1.2;
          float core = smoothstep(0.9966, 0.9975, sd);
          col += vec3(1.0, 0.52, 0.16) * corona * 0.75;
          col = mix(col, vec3(0.02, 0.015, 0.025), core);
          col += vec3(1.0, 0.58, 0.2) * ring * 2.4;
        } else {
          float disc = smoothstep(0.996, 0.9985, sd);
          col = mix(col, uSunColor * 1.35, disc * 0.82);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createLavaShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(p.x * 0.25 + uTime * 1.3) * 0.08;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      void main() {
        vec2 uv = vUv * 8.0;
        float n1 = noise(uv + vec2(uTime * 0.22, uTime * 0.14));
        float n2 = noise(uv * 2.3 - vec2(uTime * 0.18, -uTime * 0.16));
        float n3 = noise(uv * 4.8 + vec2(0.0, uTime * 0.1));
        float flow = n1 * 0.5 + n2 * 0.35 + n3 * 0.15;
        vec3 crust = vec3(0.08, 0.03, 0.025);
        vec3 darkMagma = vec3(0.68, 0.14, 0.02);
        vec3 magma = vec3(1.0, 0.36, 0.06);
        vec3 hot = vec3(1.0, 0.88, 0.42);
        vec3 col = mix(crust, darkMagma, smoothstep(0.32, 0.52, flow));
        col = mix(col, magma, smoothstep(0.5, 0.72, flow));
        col = mix(col, hot, smoothstep(0.74, 0.9, flow));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createOceanShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color('#091622') },
      uShallowColor: { value: new THREE.Color('#1d4459') },
      uFoamColor: { value: new THREE.Color('#a8c4d1') },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w = sin(p.x * 0.14 + uTime * 1.6) * 0.45 + cos(p.y * 0.18 + uTime * 1.2) * 0.35 + sin((p.x + p.y) * 0.28 + uTime * 2.1) * 0.15;
        p.z += w*.64;
        vWave = w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      varying float vWave;
      varying vec2 vUv;
      void main() {
        float h = smoothstep(-0.68, 0.85, vWave);
        vec3 col = mix(uDeepColor, uShallowColor, h);
        float glint = pow(smoothstep(0.3, 0.95, h), 4.0) * 0.22;
        col += vec3(0.45, 0.62, 0.72) * glint;
        float foam = smoothstep(0.54, 0.82, vWave);
        col = mix(col, uFoamColor, foam * 0.52);
        gl_FragColor = vec4(col, 0.95);
      }
    `,
    transparent: true,
  });
}

export function createFlameShaderMaterial(colorHex = '#ff7218'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        float sway = sin(uTime * 7.5 + p.y * 4.2) * 0.12 * uv.y * uv.y;
        p.x += sway;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      void main() {
        vec2 uv = vUv;
        float n = noise(vec2(uv.x * 4.2, uv.y * 5.0 - uTime * 4.2)) * 0.65 + noise(vec2(uv.x * 9.0, uv.y * 10.0 - uTime * 7.5)) * 0.35;
        float distX = abs(uv.x - 0.5 + (n-.52)*.50*uv.y) * 2.15;
        float taper = pow(max(0.0, 1.0 - uv.y), 0.72);
        float shape = taper * (1.0 - smoothstep(0.08, 0.96, distX / max(0.2, taper + 0.15)));
        float tongue = shape * (0.15 + n * 1.74);
        float alpha = smoothstep(0.135, 0.62, tongue);
        vec3 outer = uColor * 0.82;
        vec3 mid = mix(uColor, vec3(1.0, 0.65, 0.18), 0.6);
        vec3 core = vec3(1.0, 0.95, 0.68);
        vec3 col = mix(outer, mid, smoothstep(0.2, 0.55, tongue));
        col = mix(col, core, smoothstep(0.62, 0.96, tongue));
        gl_FragColor = vec4(col, alpha * (1.0 - uv.y * 0.25));
      }
    `,
  });
}

export function createFogGateShaderMaterial(colorHex = '#d9b56a'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      void main() {
        float n1 = noise(vUv * 4.5 + vec2(uTime * 0.2, -uTime * 0.45));
        float n2 = noise(vUv * 9.0 - vec2(uTime * 0.3, uTime * 0.35));
        float swirl = n1 * 0.6 + n2 * 0.4;
        float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x) * smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
        float alpha = edge * (0.18 + 0.32 * swirl);
        gl_FragColor = vec4(uColor * (0.7 + 0.55 * swirl), alpha);
      }
    `,
  });
}

export function createLightShaftMaterial(colorHex = '#ffbe73', baseOpacity = 0.08): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float edgeX = sin(vUv.x * 3.14159265);
        float fadeY = smoothstep(0.0, 0.45, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
        float shimmer = 0.86 + 0.14 * sin(uTime * 0.8 + vUv.x * 6.0);
        float alpha = edgeX * edgeX * fadeY * uOpacity * shimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

export function createGroundMistMaterial(colorHex = '#5f636e', opacity = 0.16): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      void main() {
        float radial = 1.0 - smoothstep(0.25, 0.5, length(vUv - 0.5));
        float w = noise(vUv * 5.0 + vec2(uTime * 0.06, -uTime * 0.04));
        float w2 = noise(vUv * 10.0 - vec2(uTime * 0.09, uTime * 0.03));
        float mask = radial * smoothstep(0.3, 0.78, w * 0.65 + w2 * 0.35);
        gl_FragColor = vec4(uColor, mask * uOpacity);
      }
    `,
  });
}
