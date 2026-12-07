import * as THREE from "three";

const app = document.querySelector("#app");
const VIEWPORTS = 3;

// --------------------------------------------------
// Tall page with the same S-path layout
// --------------------------------------------------
document.body.style.margin = "0";
document.body.style.minHeight = `${VIEWPORTS * 100}vh`;
document.body.style.background = "#000000";
document.body.style.overflowX = "hidden";
document.body.style.position = "relative";

app.style.position = "absolute";
app.style.top = "0";
app.style.left = "0";
app.style.width = "100%";
app.style.height = `${VIEWPORTS * 100}vh`;
app.style.pointerEvents = "none";
app.style.zIndex = "1";

// The red viewport guides are gone (also clean up any left in the DOM)
document.querySelectorAll(".viewport-guide").forEach((guide) => guide.remove());

const scene = new THREE.Scene();
scene.background = new THREE.Color("#000000");
scene.fog = new THREE.Fog("#000000", 18.8, 25);

const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
camera.position.set(0, 0, 20);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false,
  powerPreference: "high-performance"
});

renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);
renderer.domElement.style.display = "block";
renderer.domElement.style.position = "absolute";
renderer.domElement.style.top = "0";
renderer.domElement.style.left = "0";
renderer.domElement.style.zIndex = "1";
renderer.domElement.style.background = "#000000";
renderer.domElement.style.filter = "blur(0.5px)";
renderer.domElement.style.opacity = "0.82";

const world = new THREE.Group();
scene.add(world);

let worldWidth = 20;
let worldHeight = 20;
let pageHeight = 1000;
let helixTurns = 10;
let flowSystem = null;
let tipPoints = null;
let pathTable = null;
let bgMesh = null;
let growth = null;
let growables = [];

// --------------------------------------------------
// TUNING — change these to taste
// --------------------------------------------------
const CONFIG = {
  pitchRatio: 5.5,
  tubeRadius: 0.24,
  beadAmount: 0.05,
  jointScale: 1.12,
  plateScale: 1.3,
  plateLength: 1.5,
  rungSpacing: 0.42,
  rungRadius: 0.085,
  rungGap: 0.05,
  perspective: 0.12,
  growFade: 2.5,
  revealLead: 0.8,

  // Reduced particle density for a cleaner portfolio background
  dustNearCount: 650,
  dustFarDensity: 0.9,
  orbDensity: 0.025,
  brightOrbCount: 8,
  flowCount: 220
};

const perspective = (z, radius) => 1 + CONFIG.perspective * (z / radius);

// --------------------------------------------------
// Helpers
// --------------------------------------------------
const rgb = (hex) => {
  const v = parseInt(hex.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

const mixRGB = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t
];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const rand = (a, b) => a + Math.random() * (b - a);

const gauss = () => {
  let u = 0;
  while (u === 0) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
};

// Muted steel-blue palette
const C = {
  deep: rgb("#142B50"),
  mid: rgb("#315C85"),
  light: rgb("#6489AE"),
  white: rgb("#A5BDD3"),
  gold: rgb("#8496AA"),
  orbDark: rgb("#101F38"),
  orbLight: rgb("#243F61"),
  orbBright: rgb("#567A9F")
};

// --------------------------------------------------
// Studio-style lighting + reflections
// --------------------------------------------------
function createEnvironment() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          float h = vDir.y * 0.5 + 0.5;
          vec3 bottom = vec3(0.005, 0.008, 0.015);
          vec3 top = vec3(0.035, 0.055, 0.085);
          gl_FragColor = vec4(mix(bottom, top, pow(h, 1.2)), 1.0);
        }
      `
    })
  );

  envScene.add(sky);

  const panel = (w, h, color, intensity, pos) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        side: THREE.DoubleSide
      })
    );

    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  panel(30, 14, "#dce7f2", 2.2, [-25, 25, 20]);
  panel(10, 40, "#45698e", 1.2, [30, 5, 10]);
  panel(40, 6, "#263f60", 1.0, [0, -20, 15]);
  panel(24, 10, "#9aafc5", 1.2, [10, 28, -20]);

  const target = pmrem.fromScene(envScene, 0.02);
  scene.environment = target.texture;
  pmrem.dispose();
}

function createLights() {
  scene.add(new THREE.HemisphereLight("#7890aa", "#050b16", 0.48));

  const key = new THREE.DirectionalLight("#c4d2e0", 1.05);
  key.position.set(-8, 10, 14);
  scene.add(key);

  const fill = new THREE.DirectionalLight("#315477", 0.42);
  fill.position.set(10, -6, 8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight("#315B83", 0.3);
  rim.position.set(2, 6, -12);
  scene.add(rim);
}

// Uniforms that drive the growing backbone tubes
const tubeUniforms = {
  uHeadT: { value: 0 },
  uFade: { value: 0.03 }
};

// Adds a rim glow and the scroll-driven grow effect
function patchMaterial(material, {
  rimColor,
  rimStrength,
  rimPower = 2.4,
  grow = false
}) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = {
      value: new THREE.Color(rimColor)
    };

    shader.uniforms.uRimStrength = {
      value: rimStrength
    };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;"
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         float rimFactor = pow(
           1.0 - clamp(dot(normalize(normal), vec3(0.0, 0.0, 1.0)), 0.0, 1.0),
           ${rimPower.toFixed(1)}
         );
         totalEmissiveRadiance += uRimColor * rimFactor * uRimStrength;`
      );

    if (grow) {
      shader.uniforms.uHeadT = tubeUniforms.uHeadT;
      shader.uniforms.uFade = tubeUniforms.uFade;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           attribute vec3 aCenter;
           attribute float aT;
           uniform float uHeadT;
           uniform float uFade;`
        )
        .replace(
          "#include <begin_vertex>",
          `vec3 transformed = vec3(position);
           float growAmount = 1.0 - smoothstep(uHeadT - uFade, uHeadT, aT);
           transformed = mix(aCenter, transformed, growAmount);`
        );
    }
  };

  material.customProgramCacheKey = () =>
    `patched-${rimColor}-${rimStrength}-${rimPower}-${grow}`;
}

function makeBackboneMaterial(grow) {
  const material = new THREE.MeshPhysicalMaterial({
    color: "#315477",
    roughness: 0.48,
    metalness: 0.05,
    clearcoat: 0.45,
    clearcoatRoughness: 0.35,
    emissive: "#07182D",
    emissiveIntensity: 0.18,
    envMapIntensity: 0.55
  });

  patchMaterial(material, {
    rimColor: "#315B83",
    rimStrength: 0.3,
    grow
  });

  return material;
}

const tubeMaterial = makeBackboneMaterial(true);
const jointMaterial = makeBackboneMaterial(false);

const baseMaterial = new THREE.MeshStandardMaterial({
  color: "#718BA5",
  roughness: 0.55,
  metalness: 0.04,
  emissive: "#101F32",
  emissiveIntensity: 0.14,
  envMapIntensity: 0.5
});

patchMaterial(baseMaterial, {
  rimColor: "#52799F",
  rimStrength: 0.2
});

// --------------------------------------------------
// Point-sprite shaders (sparkles, dust, bokeh)
// --------------------------------------------------
const sharedUniforms = {
  uTime: { value: 0 },
  uScale: { value: 1 }
};

const pointVertex = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  uniform float uTwinkle;

  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aBlur;
  attribute vec4 aDrift;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vBlur;

  void main() {
    vec3 p = position;

    p.x += sin(uTime * aDrift.y + aDrift.z) * aDrift.x;
    p.y += cos(uTime * aDrift.y * 0.83 + aDrift.z * 1.7) * aDrift.x;

    float tw = 1.0 - uTwinkle * 0.5 *
      (1.0 + sin(uTime * aDrift.w + aDrift.z * 3.1));

    vColor = aColor;
    vAlpha = aAlpha * tw;
    vBlur = aBlur;

    gl_PointSize = aSize * uScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const dotFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vBlur;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d >= 1.0) discard;

    float crisp = 1.0 - smoothstep(0.35, 1.0, d);
    float soft = pow(1.0 - d, 2.0);
    float shape = mix(crisp, soft, vBlur);

    gl_FragColor = vec4(vColor, shape * vAlpha);
  }
`;

const orbFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vBlur;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d >= 1.0) discard;

    float edge = mix(0.93, 0.5, vBlur);
    float disc = 1.0 - smoothstep(edge, 1.0, d);
    float rim = smoothstep(0.55, edge, d) * disc;
    float shape = disc * (0.55 + 0.9 * rim * (1.0 - vBlur));

    gl_FragColor = vec4(vColor, shape * vAlpha);
  }
`;

function createPointMaterial(fragmentShader, twinkle) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uScale: sharedUniforms.uScale,
      uTwinkle: { value: twinkle }
    },
    vertexShader: pointVertex,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending
  });
}

const dustMaterial = createPointMaterial(dotFragment, 0.25);
const flowMaterial = createPointMaterial(dotFragment, 0.2);
const tipMaterial = createPointMaterial(dotFragment, 0.1);
const orbMaterial = createPointMaterial(orbFragment, 0.08);

class PointBuilder {
  constructor() {
    this.position = [];
    this.color = [];
    this.size = [];
    this.alpha = [];
    this.blur = [];
    this.drift = [];
  }

  add(x, y, z, size, alpha, blur, col, da = 0, ds = 0, dp = 0, dt = 0) {
    this.position.push(x, y, z);
    this.color.push(col[0], col[1], col[2]);
    this.size.push(size);
    this.alpha.push(alpha);
    this.blur.push(blur);
    this.drift.push(da, ds, dp, dt);
  }

  toPoints(material) {
    const g = new THREE.BufferGeometry();

    g.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(this.position), 3)
    );

    g.setAttribute(
      "aColor",
      new THREE.BufferAttribute(new Float32Array(this.color), 3)
    );

    g.setAttribute(
      "aSize",
      new THREE.BufferAttribute(new Float32Array(this.size), 1)
    );

    g.setAttribute(
      "aAlpha",
      new THREE.BufferAttribute(new Float32Array(this.alpha), 1)
    );

    g.setAttribute(
      "aBlur",
      new THREE.BufferAttribute(new Float32Array(this.blur), 1)
    );

    g.setAttribute(
      "aDrift",
      new THREE.BufferAttribute(new Float32Array(this.drift), 4)
    );

    const points = new THREE.Points(g, material);
    points.frustumCulled = false;

    return points;
  }
}

// --------------------------------------------------
// Same S path as the original code
// --------------------------------------------------
function screenPoint(xPercent, yPercent) {
  return new THREE.Vector3(
    (xPercent - 0.5) * worldWidth,
    worldHeight / 2 - yPercent * worldHeight,
    0
  );
}

function createSPath() {
  const points = [
    [0.75, 0.00],
    [0.75, 0.10],
    [0.67, 0.18],
    [0.48, 0.15],
    [0.28, 0.18],
    [0.15, 0.28],
    [0.20, 0.36],
    [0.38, 0.33],
    [0.60, 0.30],
    [0.80, 0.36],
    [0.82, 0.45],
    [0.72, 0.51],
    [0.50, 0.50],
    [0.28, 0.53],
    [0.15, 0.64],
    [0.23, 0.73],
    [0.45, 0.69],
    [0.70, 0.70],
    [0.83, 0.80],
    [0.76, 0.90],
    [0.55, 0.86],
    [0.32, 0.91],
    [0.17, 1.00]
  ];

  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y]) => screenPoint(x, y)),
    false,
    "catmullrom",
    0.35
  );

  curve.arcLengthDivisions = 2000;
  return curve;
}

function getHelixPoint(path, t, phase, radius) {
  const center = path.getPointAt(t);
  const tangent = path.getTangentAt(t).normalize();

  const nx = -tangent.y;
  const ny = tangent.x;
  const angle = t * helixTurns * Math.PI * 2 + phase;
  const c = Math.cos(angle) * radius;

  return new THREE.Vector3(
    center.x + nx * c,
    center.y + ny * c,
    Math.sin(angle) * radius
  );
}

function buildPathTable(path, n) {
  const centers = new Float32Array((n + 1) * 2);
  const normals = new Float32Array((n + 1) * 2);

  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = path.getPointAt(t);
    const tan = path.getTangentAt(t).normalize();

    centers[i * 2] = p.x;
    centers[i * 2 + 1] = p.y;

    normals[i * 2] = -tan.y;
    normals[i * 2 + 1] = tan.x;
  }

  return { n, centers, normals };
}

// --------------------------------------------------
// Items that grow in as you scroll
// --------------------------------------------------
const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _white = new THREE.Color("#ffffff");

function setInstance(mesh, index, position, quaternion, sx, sy, sz) {
  _scl.set(sx, sy, sz);
  _mat.compose(position, quaternion, _scl);
  mesh.setMatrixAt(index, _mat);
}

function addGrowableInstance(mesh, index, pos, quat, sx, sy, sz, t, kind) {
  growables.push({
    mesh,
    index,
    pos: pos.clone(),
    quat: quat.clone(),
    sx, sy, sz,
    t,
    kind
  });

  setInstance(mesh, index, pos, quat, 1e-4, 1e-4, 1e-4);
}

// --------------------------------------------------
// Solid backbone tubes
// --------------------------------------------------
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function buildStrandFrames(path, phase, radius, samples) {
  const centers = [];

  for (let i = 0; i <= samples; i++) {
    centers.push(getHelixPoint(path, i / samples, phase, radius));
  }

  return centers.map((c, i) => {
    const prev = centers[Math.max(i - 1, 0)];
    const next = centers[Math.min(i + 1, samples)];

    const tangent = next.clone().sub(prev).normalize();
    const u = new THREE.Vector3().crossVectors(tangent, Z_AXIS).normalize();
    const v = new THREE.Vector3().crossVectors(tangent, u).normalize();

    return { c, u, v };
  });
}

function createBackbone(path, phase, radius, pathLen, rungCount) {
  const samples = Math.max(300, Math.round(pathLen * 45));
  const frames = buildStrandFrames(path, phase, radius, samples);

  const radial = 18;
  const ring = radial + 1;
  const vertexCount = (samples + 1) * ring;

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const centers = new Float32Array(vertexCount * 3);
  const ts = new Float32Array(vertexCount);

  for (let i = 0; i <= samples; i++) {
    const { c, u, v } = frames[i];
    const t = i / samples;

    const bead = 1 + CONFIG.beadAmount *
      Math.cos(Math.PI * 2 * (t * rungCount - 0.5));

    const r = CONFIG.tubeRadius * perspective(c.z, radius) * bead;

    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      const nx = u.x * ca + v.x * sa;
      const ny = u.y * ca + v.y * sa;
      const nz = u.z * ca + v.z * sa;

      const vi = i * ring + j;
      const idx = vi * 3;

      positions[idx] = c.x + nx * r;
      positions[idx + 1] = c.y + ny * r;
      positions[idx + 2] = c.z + nz * r;

      normals[idx] = nx;
      normals[idx + 1] = ny;
      normals[idx + 2] = nz;

      centers[idx] = c.x;
      centers[idx + 1] = c.y;
      centers[idx + 2] = c.z;

      ts[vi] = t;
    }
  }

  const indices = [];

  for (let i = 0; i < samples; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * ring + j;
      const b = a + ring;

      indices.push(
        a, a + 1, b,
        b, a + 1, b + 1
      );
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3)
  );

  geometry.setAttribute(
    "normal",
    new THREE.BufferAttribute(normals, 3)
  );

  geometry.setAttribute(
    "aCenter",
    new THREE.BufferAttribute(centers, 3)
  );

  geometry.setAttribute(
    "aT",
    new THREE.BufferAttribute(ts, 1)
  );

  geometry.setIndex(indices);

  const mesh = new THREE.Mesh(geometry, tubeMaterial);
  mesh.frustumCulled = false;
  world.add(mesh);

  // Rounded caps where the strand starts and ends
  [[frames[0], 0], [frames[samples], 1]].forEach(([frame, t]) => {
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(
        CONFIG.tubeRadius * perspective(frame.c.z, radius),
        20,
        14
      ),
      jointMaterial
    );

    cap.position.copy(frame.c);
    cap.frustumCulled = false;
    world.add(cap);

    growables.push({
      object: cap,
      t,
      kind: "tube"
    });
  });
}

// --------------------------------------------------
// Base pairs: two-colour bars, small end balls and joints
// --------------------------------------------------
const BASE_PALETTE = [
  ["#304963", "#7892AC"],
  ["#263F5A", "#607F9D"],
  ["#3D5C78", "#91A8BE"],
  ["#2B4562", "#6F8BA7"]
].map((pair) => pair.map((hex) => new THREE.Color(hex)));

function createBasePairs(path, radius, count) {
  const barGeometry = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false);
  const ballGeometry = new THREE.SphereGeometry(1, 20, 14);

  const bars = new THREE.InstancedMesh(
    barGeometry,
    baseMaterial,
    count * 2
  );

  const plates = new THREE.InstancedMesh(
    ballGeometry,
    baseMaterial,
    count * 2
  );

  const joints = new THREE.InstancedMesh(
    ballGeometry,
    jointMaterial,
    count * 2
  );

  const identity = new THREE.Quaternion();

  for (let k = 0; k < count; k++) {
    const t = (k + 0.5) / count;

    const a = getHelixPoint(path, t, 0, radius);
    const b = getHelixPoint(path, t, Math.PI, radius);
    const mid = a.clone().add(b).multiplyScalar(0.5);

    const pair = BASE_PALETTE[
      Math.floor(Math.random() * BASE_PALETTE.length)
    ];

    const flip = Math.random() < 0.5;

    [a, b].forEach((p, side) => {
      const index = k * 2 + side;

      _dir.subVectors(mid, p).normalize();

      const jointR =
        CONFIG.tubeRadius *
        CONFIG.jointScale *
        perspective(p.z, radius);

      const start = p.clone().addScaledVector(_dir, jointR * 0.6);
      const end = mid.clone().addScaledVector(_dir, -CONFIG.rungGap);

      const length = start.distanceTo(end);
      const center = start.clone().add(end).multiplyScalar(0.5);
      const rb = CONFIG.rungRadius * perspective(center.z, radius);

      const color = flip ? pair[1 - side] : pair[side];

      // Bar
      _quat.setFromUnitVectors(_up, _dir);

      addGrowableInstance(
        bars,
        index,
        center,
        _quat,
        rb,
        length,
        rb,
        t,
        "rung"
      );

      bars.setColorAt(index, color);

      // Small ball at the inner end of the bar
      const plateCenter = end.clone().addScaledVector(_dir, -0.1);
      const rp = rb * CONFIG.plateScale;

      addGrowableInstance(
        plates,
        index,
        plateCenter,
        _quat,
        rp,
        rp * CONFIG.plateLength,
        rp,
        t,
        "rung"
      );

      plates.setColorAt(
        index,
        color.clone().lerp(_white, 0.25)
      );

      // Ball where the rung meets the backbone
      addGrowableInstance(
        joints,
        index,
        p,
        identity,
        jointR,
        jointR,
        jointR,
        t,
        "rung"
      );
    });
  }

  for (const mesh of [bars, plates, joints]) {
    mesh.instanceMatrix.needsUpdate = true;

    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }

    mesh.frustumCulled = false;
    world.add(mesh);
  }
}

// --------------------------------------------------
// Floating sparkles, background dust and bokeh orbs
// --------------------------------------------------
function pickDustColor() {
  const palette = [
    [0.5, C.mid],
    [0.28, C.light],
    [0.1, C.white],
    [0.1, C.deep],
    [0.02, C.gold]
  ];

  let r = Math.random();

  for (const [w, c] of palette) {
    r -= w;
    if (r <= 0) return c;
  }

  return C.mid;
}

function createDust(path, dustBuilder, orbBuilder, radius) {
  for (let i = 0; i < CONFIG.dustNearCount; i++) {
    const t = Math.random();
    const p = path.getPointAt(t);
    const T = path.getTangentAt(t);

    const off = gauss() * radius * 1.7;
    const along = gauss() * radius * 1.2;

    const x = p.x - T.y * off + T.x * along;
    const y = p.y + T.x * off + T.y * along;
    const z = gauss() * 2.0;

    const blur = clamp01(
      0.15 + Math.abs(z) * 0.2 + rand(0, 0.25)
    );

    const size = rand(0.9, 2.8) * (1 + blur * 1.4);
    const alpha = rand(0.12, 0.48) * (1 - blur * 0.45);

    dustBuilder.add(
      x, y, z,
      size,
      alpha,
      blur,
      pickDustColor(),
      rand(0.02, 0.1),
      rand(0.15, 0.7),
      rand(0, 6.28),
      rand(0.8, 3.5)
    );
  }

  const farCount = Math.round(
    worldWidth * worldHeight * CONFIG.dustFarDensity
  );

  for (let i = 0; i < farCount; i++) {
    const col = Math.random() < 0.7
      ? rgb("#263C55")
      : rgb("#405D7A");

    dustBuilder.add(
      (Math.random() - 0.5) * worldWidth * 1.05,
      (Math.random() - 0.5) * worldHeight,
      rand(-6, 2),
      rand(0.8, 1.9),
      rand(0.08, 0.25),
      rand(0, 0.5),
      col,
      rand(0.02, 0.08),
      rand(0.1, 0.5),
      rand(0, 6.28),
      rand(0.5, 2.5)
    );
  }

  // Large faint bokeh discs, far behind the helix
  const orbCount = Math.round(
    worldWidth * worldHeight * CONFIG.orbDensity
  );

  for (let i = 0; i < orbCount; i++) {
    orbBuilder.add(
      (Math.random() - 0.5) * worldWidth,
      (Math.random() - 0.5) * worldHeight,
      -6,
      rand(36, 140),
      rand(0.015, 0.045),
      rand(0.3, 0.9),
      mixRGB(C.orbDark, C.orbLight, Math.random()),
      rand(0.15, 0.5),
      rand(0.05, 0.15),
      rand(0, 6.28),
      rand(0.2, 0.8)
    );
  }

  // Brighter out-of-focus orbs near the helix
  for (let i = 0; i < CONFIG.brightOrbCount; i++) {
    const t = Math.random();
    const p = path.getPointAt(t);
    const T = path.getTangentAt(t);
    const off = gauss() * radius * 1.8;

    const col = Math.random() < 0.1
      ? C.white
      : C.orbBright;

    orbBuilder.add(
      p.x - T.y * off,
      p.y + T.x * off,
      -5,
      rand(8, 34),
      rand(0.05, 0.16),
      rand(0.2, 0.8),
      col,
      rand(0.05, 0.2),
      rand(0.1, 0.4),
      rand(0, 6.28),
      rand(0.5, 2)
    );
  }
}

// --------------------------------------------------
// Glowing particles drifting around the helix
// Only the part of the helix that has already grown gets particles.
// --------------------------------------------------
function createFlow(table, radius) {
  const builder = new PointBuilder();
  const particles = [];

  for (let i = 0; i < CONFIG.flowCount; i++) {
    particles.push({
      u: Math.random(),
      speed: rand(0.008, 0.03),
      phase: (i % 2 ? Math.PI : 0) + gauss() * 0.12,
      radius: radius * rand(0.9, 1.1),
      ox: rand(-0.5, 0.5),
      oy: rand(-0.5, 0.5),
      oz: rand(-0.5, 0.5)
    });

    const col = Math.random() < 0.3
      ? C.white
      : mixRGB(C.mid, C.light, Math.random());

    builder.add(
      0, 0, 0,
      rand(1.6, 3.2),
      rand(0.2, 0.5),
      rand(0, 0.25),
      col,
      0, 0,
      rand(0, 6.28),
      rand(1, 4)
    );
  }

  const points = builder.toPoints(flowMaterial);
  const positions = points.geometry.attributes.position;

  function update(delta, maxT) {
    points.visible = maxT > 0.01;
    if (!points.visible) return;

    const arr = positions.array;
    const { n, centers, normals } = table;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      p.u = (
        p.u + (p.speed * delta) / Math.max(maxT, 0.15)
      ) % 1;

      const t = p.u * maxT;

      const f = t * n;
      const i0 = Math.min(Math.floor(f), n - 1);
      const k = f - i0;
      const i1 = i0 + 1;

      const cx = lerp(
        centers[i0 * 2],
        centers[i1 * 2],
        k
      );

      const cy = lerp(
        centers[i0 * 2 + 1],
        centers[i1 * 2 + 1],
        k
      );

      const nx = lerp(
        normals[i0 * 2],
        normals[i1 * 2],
        k
      );

      const ny = lerp(
        normals[i0 * 2 + 1],
        normals[i1 * 2 + 1],
        k
      );

      const angle = t * helixTurns * Math.PI * 2 + p.phase;
      const c = Math.cos(angle) * p.radius;

      arr[i * 3] =
        cx + nx * c + p.ox + Math.sin(t * 50 + p.phase) * 0.03;

      arr[i * 3 + 1] =
        cy + ny * c + p.oy + Math.cos(t * 37 + p.phase) * 0.03;

      arr[i * 3 + 2] =
        Math.sin(angle) * p.radius + p.oz;
    }

    positions.needsUpdate = true;
  }

  update(0, 0.5);

  return { points, update };
}

// --------------------------------------------------
// GROWING TIP
// --------------------------------------------------

function createTip() {
  const builder = new PointBuilder();

  builder.add(0, 0, 3, 70, 0.45, 1, C.mid);
  builder.add(0, 0, 3, 16, 0.9, 0.6, C.white);

  return builder.toPoints(tipMaterial);
}

function updateTip() {
  if (!tipPoints || !growth || !pathTable) return;

  const t = growth.tipT;

  tipPoints.visible = t > 0.002 && t < 0.998;
  if (!tipPoints.visible) return;

  const { n, centers } = pathTable;

  const f = t * n;
  const i0 = Math.min(Math.floor(f), n - 1);
  const k = f - i0;

  const x = lerp(
    centers[i0 * 2],
    centers[(i0 + 1) * 2],
    k
  );

  const y = lerp(
    centers[i0 * 2 + 1],
    centers[(i0 + 1) * 2 + 1],
    k
  );

  const arr = tipPoints.geometry.attributes.position.array;

  arr[0] = x;
  arr[1] = y;
  arr[2] = 3;

  arr[3] = x;
  arr[4] = y;
  arr[5] = 3;

  tipPoints.geometry.attributes.position.needsUpdate = true;
}

// --------------------------------------------------
// BACKGROUND SHADER
// Pure black background, no blue gradient
// --------------------------------------------------

const GLOW_POINTS = 24;

const bgVertex = /* glsl */ `
  varying vec2 vWorld;
  varying vec2 vUv;

  void main() {
    vWorld = position.xy;
    vUv = uv;

    gl_Position = projectionMatrix *
      modelViewMatrix *
      vec4(position, 1.0);
  }
`;

const bgFragment = /* glsl */ `
  uniform vec2 uGlow[${GLOW_POINTS}];
  uniform float uSigma;
  uniform float uHead;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uLight;
  varying vec2 vWorld;
  varying vec2 vUv;

  void main() {
    float g = 0.0;

    for (int i = 0; i < ${GLOW_POINTS}; i++) {
      float ti = (float(i) + 0.5) / ${GLOW_POINTS}.0;
      float w = 1.0 - smoothstep(uHead - 0.05, uHead + 0.1, ti);
      vec2 d = vWorld - uGlow[i];
      g += w * exp(-dot(d, d) / (uSigma * uSigma));
    }

    vec3 col = mix(uDeep, uMid, 1.0 - exp(-g * 0.9));
    col = mix(col, uLight, smoothstep(1.0, 3.0, g) * 0.35);

    float vx = abs(vUv.x - 0.5) * 2.0;
    col *= 1.0 - 0.35 * smoothstep(0.55, 1.0, vx);

    float n = fract(
      sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453
    );

    col += (n - 0.5) / 255.0;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createBackground(path) {
  const glow = [];

  for (let i = 0; i < GLOW_POINTS; i++) {
    const p = path.getPointAt((i + 0.5) / GLOW_POINTS);
    glow.push(new THREE.Vector2(p.x, p.y));
  }

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uGlow: { value: glow },
      uSigma: { value: worldWidth * 0.2 },
      uHead: { value: 0 },

      // Black background with a very subtle muted blue glow
      uDeep: {
        value: new THREE.Vector3(...rgb("#000000"))
      },
      uMid: {
        value: new THREE.Vector3(...rgb("#080E17"))
      },
      uLight: {
        value: new THREE.Vector3(...rgb("#17283B"))
      }
    },

    vertexShader: bgVertex,
    fragmentShader: bgFragment,
    depthTest: false,
    depthWrite: false
  });

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldHeight),
    material
  );

  mesh.position.z = -15;
  mesh.renderOrder = -100;

  return mesh;
}

// --------------------------------------------------
// Scroll-driven growth
// --------------------------------------------------
const scrollState = { progress: 0 };
let appliedHead = -1;

// Map the page y-position (0..1) to the matching point on the path (0..1)
function pathParamFromY(frac) {
  const { yMax, N } = growth;

  if (frac <= yMax[0]) return 0;
  if (frac >= yMax[N]) return 1;

  let i = 1;

  while (i < N && yMax[i] < frac) {
    i++;
  }

  const den = yMax[i] - yMax[i - 1];
  const k = den > 1e-9
    ? (frac - yMax[i - 1]) / den
    : 0;

  return (i - 1 + k) / N;
}

// Scroll progress (0..1) -> how much of the path has grown (0..1)
function headFromProgress(progress) {
  const vf = Math.min(1, window.innerHeight / pageHeight);

  const frac =
    (progress * (1 - vf) + vf * CONFIG.revealLead) /
    (1 - (1 - CONFIG.revealLead) * vf);

  return pathParamFromY(frac);
}

function applyReveal(force = false, delta = 0) {
  if (!growth) return;

  const targetHead = headFromProgress(scrollState.progress);

  if (force || !Number.isFinite(appliedHead)) {
    appliedHead = targetHead;
  } else {
    // Smoothly follow the scroll position
    const smoothing = 1 - Math.exp(-8 * delta);

    appliedHead += (targetHead - appliedHead) * smoothing;
  }

  const raw = appliedHead;

  const { fade, headMax } = growth;
  const headT = raw * headMax;

  tubeUniforms.uHeadT.value = headT;
  tubeUniforms.uFade.value = fade;

  growth.tipT = clamp01(headT - fade * 0.5);

  if (bgMesh) {
    bgMesh.material.uniforms.uHead.value = raw * 1.15;
  }

  const dirty = new Set();

  for (const item of growables) {
    const g = Math.max(
      1e-4,
      item.kind === "tube"
        ? 1 - smoothstep(
            headT - fade,
            headT,
            item.t
          )
        : 1 - smoothstep(
            headT - fade * 1.5,
            headT - fade * 0.3,
            item.t
          )
    );

    if (item.object) {
      item.object.scale.setScalar(g);
      item.object.visible = g > 0.001;
    } else {
      setInstance(
        item.mesh,
        item.index,
        item.pos,
        item.quat,
        item.sx * g,
        item.sy * g,
        item.sz * g
      );

      dirty.add(item.mesh);
    }
  }

  dirty.forEach((mesh) => {
    mesh.instanceMatrix.needsUpdate = true;
  });
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

// Uses the page's own GSAP if it is already loaded, otherwise loads it
async function ensureGsap() {
  if (!window.gsap) {
    await loadScript(
      "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"
    );
  }

  if (!window.ScrollTrigger) {
    await loadScript(
      "https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js"
    );
  }

  window.gsap.registerPlugin(window.ScrollTrigger);
}

function createScrollTimeline() {
  const gsap = window.gsap;

  const initial = document.querySelector(".container.initial");
  const final = document.querySelector(".final");

  const scrollTrigger =
    initial && final
      ? {
          trigger: initial,
          start: "clamp(top center)",
          endTrigger: final,
          end: "clamp(top center)",
          scrub: 1
        }
      : {
          trigger: document.body,
          start: "top top",
          endTrigger: document.body,
          end: "bottom bottom",
          scrub: 1
        };

  gsap
    .timeline({ scrollTrigger })
    .fromTo(
      scrollState,
      { progress: 0 },
      {
        progress: 1,
        duration: 1,
        ease: "none"
      }
    );
}

// Plain scroll fallback if GSAP can't be loaded
function useNativeScroll() {
  const update = () => {
    const max =
      document.documentElement.scrollHeight - window.innerHeight;

    scrollState.progress = max > 0
      ? clamp01(window.scrollY / max)
      : 0;
  };

  window.addEventListener("scroll", update, { passive: true });
  update();
}

// --------------------------------------------------
// Scene build / teardown
// --------------------------------------------------
function disposeWorld() {
  world.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.dispose();
    }

    if (obj.isInstancedMesh) {
      obj.dispose();
    }
  });

  if (bgMesh) {
    bgMesh.material.dispose();
  }

  world.clear();

  bgMesh = null;
  flowSystem = null;
  tipPoints = null;
  growth = null;
  growables = [];
  appliedHead = -1;
}

function buildScene() {
  disposeWorld();

  const path = createSPath();
  const pathLen = path.getLength();
  const radius = worldWidth * 0.075;

  helixTurns = pathLen / (radius * CONFIG.pitchRatio);

  const rungCount = Math.round(pathLen / CONFIG.rungSpacing);

  // Lookup used to turn page progress into path progress
  const N = 600;
  const yMax = new Float32Array(N + 1);

  let running = -1;

  for (let i = 0; i <= N; i++) {
    const p = path.getPointAt(i / N);

    running = Math.max(
      running,
      (worldHeight / 2 - p.y) / worldHeight
    );

    yMax[i] = running;
  }

  const fade = CONFIG.growFade / pathLen;

  growth = {
    N,
    yMax,
    fade,
    headMax: 1 + 2 * fade,
    tipT: 0
  };

  bgMesh = createBackground(path);
  world.add(bgMesh);

  // Bokeh + dust
  const orbBuilder = new PointBuilder();
  const dustBuilder = new PointBuilder();

  createDust(path, dustBuilder, orbBuilder, radius);

  const orbs = orbBuilder.toPoints(orbMaterial);
  orbs.renderOrder = 1;
  world.add(orbs);

  const dust = dustBuilder.toPoints(dustMaterial);
  dust.renderOrder = 2;
  world.add(dust);

  // The DNA itself: two solid backbones + base pairs
  createBackbone(path, 0, radius, pathLen, rungCount);
  createBackbone(path, Math.PI, radius, pathLen, rungCount);
  createBasePairs(path, radius, rungCount);

  // Glowing particles drifting around it + the glow at the growing tip
  pathTable = buildPathTable(path, Math.ceil(pathLen * 40));

  flowSystem = createFlow(pathTable, radius);
  flowSystem.points.renderOrder = 4;
  world.add(flowSystem.points);

  tipPoints = createTip();
  tipPoints.renderOrder = 5;
  world.add(tipPoints);

  applyReveal(true);
}

// Real height of the page (never shorter than VIEWPORTS screens).
// The canvas layer is hidden while measuring so it can't inflate the result.
function measurePageHeight() {
  const previous = app.style.display;
  app.style.display = "none";

  const height = Math.max(
    document.documentElement.scrollHeight,
    document.body.scrollHeight,
    window.innerHeight * VIEWPORTS
  );

  app.style.display = previous;

  return height;
}

function applySize() {
  const width = window.innerWidth;
  const height = measurePageHeight();

  pageHeight = height;

  app.style.height = `${height}px`;
  worldHeight = worldWidth * (height / width);

  camera.left = -worldWidth / 2;
  camera.right = worldWidth / 2;
  camera.top = worldHeight / 2;
  camera.bottom = -worldHeight / 2;
  camera.updateProjectionMatrix();

  // Keep the drawing buffer under the browser's max canvas size
  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 2, 16000 / height)
  );

  renderer.setSize(width, height, false);

  renderer.domElement.style.width = `${width}px`;
  renderer.domElement.style.height = `${height}px`;

  // Point sizes are authored for a ~1440px wide screen
  sharedUniforms.uScale.value =
    renderer.getPixelRatio() *
    Math.min(1.5, Math.max(0.6, width / 1440));
}

let rebuildTimer = null;

function onResize() {
  applySize();

  clearTimeout(rebuildTimer);

  rebuildTimer = setTimeout(buildScene, 150);
}

let previousTime = performance.now();

function animate(currentTime) {
  const delta = Math.min(
    (currentTime - previousTime) / 1000,
    0.05
  );

  previousTime = currentTime;

  sharedUniforms.uTime.value += delta;

  applyReveal(false, delta);
  updateTip();

  if (flowSystem && growth) {
    flowSystem.update(delta, growth.tipT);
  }

  renderer.render(scene, camera);

  requestAnimationFrame(animate);
}

window.addEventListener("resize", onResize);

// Re-fit if the page height changes after load
window.addEventListener("load", onResize);

if (typeof ResizeObserver !== "undefined") {
  new ResizeObserver(onResize).observe(document.body);
}

createEnvironment();
createLights();
applySize();
buildScene();

renderer.render(scene, camera);
requestAnimationFrame(animate);

// ScrollTrigger refreshes itself on resize, so the timeline is created once
ensureGsap()
  .then(createScrollTimeline)
  .catch(() => useNativeScroll());