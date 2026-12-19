import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';

const ITEM_META = {
  machado: { label: 'Machado', color: 0xb0402a, model: 'survival-kit/machado.glb', heldScale: 2.1 },
  taco: { label: 'Taco', color: 0xcaa23f, model: 'survival-kit/taco.glb', heldScale: 3.4 },
  faca: { label: 'Faca', color: 0xd7dde6, model: null, heldScale: 1 },
  pistola: { label: 'Pistola', color: 0x5fb4ff, model: 'blaster-kit/pistola.glb', heldScale: 0.62 },
  kit: { label: 'Kit médico', color: 0x9fe06a, model: null, heldScale: 1 },
  'pistola-municao': { label: 'Munição', color: 0xd8c98a, model: null },
};

// ---------- cena three.js ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x4a5c54);
scene.fog = new THREE.FogExp2(0x4a5c54, 0.0032);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 500);

const sunLight = new THREE.DirectionalLight(0xe2e8de, 1.4);
sunLight.position.set(-70, 110, -50);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 260;
sunLight.shadow.camera.left = -110;
sunLight.shadow.camera.right = 110;
sunLight.shadow.camera.top = 110;
sunLight.shadow.camera.bottom = -110;
sunLight.shadow.bias = -0.0015;
scene.add(sunLight);
scene.add(sunLight.target);

const ambient = new THREE.AmbientLight(0x8a978c, 1.3);
scene.add(ambient);
const warm = new THREE.DirectionalLight(0xffb27a, 0.4);
warm.position.set(80, 40, 60);
scene.add(warm);
const fill = new THREE.HemisphereLight(0xb9cdbd, 0x2a2620, 0.8);
scene.add(fill);
const camLight = new THREE.PointLight(0xdfe8e0, 0.7, 14);
camera.add(camLight);
scene.add(camera);

// céu procedural (atmosfera de apocalipse: luz baixa, névoa pesada)
let sky, skyUniforms;
try {
  sky = new Sky();
  sky.scale.setScalar(450000);
  scene.add(sky);
  skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 3.2;
  skyUniforms.rayleigh.value = 0.28;
  skyUniforms.mieCoefficient.value = 0.0028;
  skyUniforms.mieDirectionalG.value = 0.82;
  const sunPos = new THREE.Vector3(-0.55, 0.42, -0.35).normalize();
  skyUniforms.sunPosition.value.copy(sunPos);
} catch (err) {
  console.warn('Sky procedural falhou, usando fundo sólido', err);
}

// pós-processamento: bloom sutil (janelas, olhos de zumbi, loot) + saída correta de cor
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.65, 0.42);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- terreno variado (heightmap por ruído simplex) ----------
let MAP_SIZE = 220, POIS = [];
const simplex = new SimplexNoise();

function poiFlatten(x, z) {
  // perto de um POI o terreno fica mais plano, pra prédios não ficarem tortos
  let minFactor = 1;
  for (const poi of POIS.length ? POIS : DEFAULT_POIS) {
    const d = Math.hypot(x - poi.x, z - poi.z);
    const r = poi.r * 1.15;
    if (d < r) minFactor = Math.min(minFactor, d / r);
  }
  return Math.max(0.12, minFactor);
}

const DEFAULT_POIS = [
  { name: 'Posto Avançado', x: 0, z: 0, r: 26 },
  { name: 'Vila Abandonada', x: 120, z: 90, r: 34 },
  { name: 'Hospital de Campanha', x: -140, z: 60, r: 30 },
  { name: 'Galpão Industrial', x: -90, z: -130, r: 28 },
  { name: 'Posto de Gasolina', x: 150, z: -110, r: 22 },
  { name: 'Torre de Rádio', x: 20, z: 170, r: 20 },
];

function heightAt(x, z) {
  const flatten = poiFlatten(x, z);
  const base =
    simplex.noise(x * 0.012, z * 0.012) * 3.2 +
    simplex.noise(x * 0.03 + 50, z * 0.03 + 50) * 1.1 +
    simplex.noise(x * 0.08 + 130, z * 0.08 + 130) * 0.35;
  return base * flatten;
}

function buildTerrainGeometry(size, segments) {
  const geo = new THREE.BufferGeometry();
  const verts = [], uvs = [], indices = [], colors = [];
  const half = size / 2;
  // também um pouco mais claras que o original — multiplicam a cor da textura, então muito
  // escuras aqui deixavam qualquer trecho "queimado" preto mesmo com o chão já mais claro
  const burnColor = new THREE.Color(0x3c3024);
  const scorchColor = new THREE.Color(0x544537);
  const grassColor = new THREE.Color(0xffffff);
  for (let j = 0; j <= segments; j++) {
    for (let i = 0; i <= segments; i++) {
      const x = (i / segments) * size - half;
      const z = (j / segments) * size - half;
      const y = heightAt(x, z);
      verts.push(x, y, z);
      uvs.push((i / segments) * (size / 7), (j / segments) * (size / 7));
      // manchas de terra queimada/carbonizada espalhadas (vibe pós-apocalipse)
      const burn = simplex.noise(x * 0.018 + 400, z * 0.018 + 400);
      const scorch = simplex.noise(x * 0.05 - 200, z * 0.05 - 200);
      const c = grassColor.clone();
      if (burn > 0.45) c.lerp(burnColor, Math.min(1, (burn - 0.45) * 2.4));
      else if (scorch > 0.5) c.lerp(scorchColor, Math.min(1, (scorch - 0.5) * 1.6));
      colors.push(c.r, c.g, c.b);
    }
  }
  const rowLen = segments + 1;
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * rowLen + i, b = a + 1, c = a + rowLen, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function groundTexture() {
  // cor de base original (#2c3d26) era escura demais — não dava pra notar no mapa pequeno (as
  // construções/decoração cobriam quase tudo), mas no mapa de 1,5km tem trechos enormes de chão
  // aberto entre os POIs, e esse verde quase preto dominava a tela inteira (virava "ecrã preto")
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#596b45'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 11000; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const v = Math.random();
    ctx.fillStyle = v < .5 ? 'rgba(78,98,64,0.5)' : v < .8 ? 'rgba(104,116,78,0.4)' : 'rgba(126,108,80,0.35)';
    const s = 1.5 + Math.random() * 3.5;
    ctx.fillRect(x, y, s, s);
  }
  for (let i = 0; i < 14; i++) {
    const cx = Math.random() * 512, cy = Math.random() * 512, r = 30 + Math.random() * 80;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, 'rgba(112,94,66,0.4)'); grad.addColorStop(1, 'rgba(112,94,66,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let groundMesh = null;
function buildTerrain() {
  const size = MAP_SIZE * 2 + 60;
  // nº de segmentos escala com o tamanho do mapa (senão o terreno de 1,5km ficaria com um
  // quadriculado bem mais grosso/visível que o mapa pequeno original tinha), só que com teto —
  // sem teto a malha ficava enorme (118 mil vértices) e travava o carregamento por vários segundos
  const segments = Math.min(190, Math.round(110 * (size / 500)));
  const geo = buildTerrainGeometry(size, segments);
  const mat = new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1, vertexColors: true });
  if (groundMesh) scene.remove(groundMesh); // reconstrói do tamanho certo quando MAP_SIZE muda (depois do "welcome")
  groundMesh = new THREE.Mesh(geo, mat);
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
}
buildTerrain(); // chão provisório (tamanho padrão) só pra ter algo visível antes de conectar

// ---------- carregamento de assets glTF reais (CC0 — ver public/assets/CREDITS.md) ----------
const loader = new GLTFLoader();
const loadingEl = document.getElementById('loading');
let loadedCount = 0, totalToLoad = 0;

function loadGLB(path) {
  totalToLoad++;
  return new Promise((resolve) => {
    loader.load(path, (gltf) => {
      loadedCount++;
      updateLoadingUI();
      resolve(gltf);
    }, undefined, (err) => {
      console.warn('Falha ao carregar', path, err);
      loadedCount++;
      updateLoadingUI();
      resolve(null);
    });
  });
}
function updateLoadingUI() {
  if (!loadingEl) return;
  const pct = totalToLoad ? Math.round((loadedCount / totalToLoad) * 100) : 100;
  loadingEl.querySelector('.bar-fill').style.width = pct + '%';
  if (loadedCount >= totalToLoad) loadingEl.style.display = 'none';
}

// normaliza escala/pivô de um template (pés em y=0, altura alvo em metros)
function normalizeTemplate(object3d, targetHeight) {
  const box = new THREE.Box3().setFromObject(object3d);
  const h = Math.max(0.001, box.max.y - box.min.y);
  const scale = targetHeight / h;
  object3d.scale.setScalar(scale);
  const box2 = new THREE.Box3().setFromObject(object3d);
  object3d.position.y -= box2.min.y;
  object3d.updateMatrixWorld(true);
}

function enableShadows(object3d) {
  object3d.traverse((n) => {
    if (n.isMesh) {
      n.castShadow = true; n.receiveShadow = true;
      n.frustumCulled = false; // malha animada (skinned) com bounding desatualizado nao deve ser cortada por frustum
    }
  });
}

// os clipes Mixamo trazem translação no quadril (root motion); como a posição do personagem
// já é ditada pelo servidor (World.js), zeramos X/Z do quadril pra não "escorregar" duplicado,
// mantendo só o leve balanço vertical (Y) da animação.
function stripRootMotion(clip) {
  for (const track of clip.tracks) {
    if (/Hips\.position$/i.test(track.name)) {
      const v = track.values;
      const x0 = v[0], z0 = v[2];
      for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    }
  }
  return clip;
}

const CHARACTER_FILES = {
  survivor: 'characters/survivor.glb',
  zombie: 'characters/zombie.glb',
};
const PROP_FILES = {
  machado: 'survival-kit/machado.glb',
  taco: 'survival-kit/taco.glb',
  pistola: 'blaster-kit/pistola.glb',
  'building-sample-tower-a': 'modular-buildings/building-sample-tower-a.glb',
  'building-sample-tower-b': 'modular-buildings/building-sample-tower-b.glb',
  'building-sample-tower-c': 'modular-buildings/building-sample-tower-c.glb',
  'building-sample-tower-d': 'modular-buildings/building-sample-tower-d.glb',
  'barricade-doorway-a': 'building-kit/barricade-doorway-a.glb',
  'barricade-doorway-b': 'building-kit/barricade-doorway-b.glb',
  'barricade-doorway-c': 'building-kit/barricade-doorway-c.glb',
  'barricade-window-a': 'building-kit/barricade-window-a.glb',
  'barricade-window-b': 'building-kit/barricade-window-b.glb',
  'barricade-window-c': 'building-kit/barricade-window-c.glb',
  'crypt-a': 'graveyard-kit/crypt-a.glb', 'crypt-b': 'graveyard-kit/crypt-b.glb',
  'crypt-small': 'graveyard-kit/crypt-small.glb', 'crypt-small-roof': 'graveyard-kit/crypt-small-roof.glb',
  'crypt-door': 'graveyard-kit/crypt-door.glb',
  coffin: 'graveyard-kit/coffin.glb', 'coffin-old': 'graveyard-kit/coffin-old.glb',
  cross: 'graveyard-kit/cross.glb', 'cross-wood': 'graveyard-kit/cross-wood.glb', 'cross-column': 'graveyard-kit/cross-column.glb',
  'brick-wall': 'graveyard-kit/brick-wall.glb', 'brick-wall-end': 'graveyard-kit/brick-wall-end.glb',
  bench: 'graveyard-kit/bench.glb', 'bench-damaged': 'graveyard-kit/bench-damaged.glb',
  candle: 'graveyard-kit/candle.glb', 'altar-stone': 'graveyard-kit/altar-stone.glb', 'border-pillar': 'graveyard-kit/border-pillar.glb',
  // casas e prédios (City Kit Urban / Commercial — CC0 Kenney)
  'house-01': 'urban-houses/house_type01.glb', 'house-02': 'urban-houses/house_type02.glb',
  'house-03': 'urban-houses/house_type03.glb', 'house-04': 'urban-houses/house_type04.glb',
  'house-05': 'urban-houses/house_type05.glb', 'house-06': 'urban-houses/house_type06.glb',
  'house-07': 'urban-houses/house_type07.glb', 'house-08': 'urban-houses/house_type08.glb',
  'house-10': 'urban-houses/house_type10.glb', 'house-12': 'urban-houses/house_type12.glb',
  'house-14': 'urban-houses/house_type14.glb', 'house-16': 'urban-houses/house_type16.glb',
  'house-18': 'urban-houses/house_type18.glb',
  'house-fence': 'urban-houses/fence_medium.glb', 'house-fence-open': 'urban-houses/fence_open.glb',
  'house-tree-small': 'urban-houses/tree_small.glb', 'house-tree-large': 'urban-houses/tree_large.glb',
  'commercial-a': 'commercial/building-a.glb', 'commercial-b': 'commercial/building-b.glb',
  'commercial-c': 'commercial/building-c.glb', 'commercial-awning': 'commercial/detail-awning.glb',
  'commercial-overhang': 'commercial/detail-overhang-wide.glb', 'commercial-parasol': 'commercial/detail-parasol.glb',
  // ponte (City Kit Roads — CC0 Kenney)
  'bridge-deck': 'roads/road-bridge.glb', 'bridge-pillar': 'roads/bridge-pillar.glb', 'bridge-pillar-wide': 'roads/bridge-pillar-wide.glb',
  // mercadinho abandonado, interior saqueável (Mini Market — CC0 Kenney)
  'mkt-wall': 'mini-market/wall.glb', 'mkt-wall-window': 'mini-market/wall-window.glb',
  'mkt-wall-door': 'mini-market/wall-door-rotate.glb', 'mkt-wall-corner': 'mini-market/wall-corner.glb',
  'mkt-floor': 'mini-market/floor.glb', 'mkt-column': 'mini-market/column.glb',
  'mkt-shelf-boxes': 'mini-market/shelf-boxes.glb', 'mkt-shelf-bags': 'mini-market/shelf-bags.glb',
  'mkt-shelf-end': 'mini-market/shelf-end.glb', 'mkt-freezer': 'mini-market/freezer.glb',
  'mkt-freezer-stand': 'mini-market/freezers-standing.glb', 'mkt-cash-register': 'mini-market/cash-register.glb',
  'mkt-cart': 'mini-market/shopping-cart.glb', 'mkt-basket': 'mini-market/shopping-basket.glb',
  'mkt-display-bread': 'mini-market/display-bread.glb', 'mkt-display-fruit': 'mini-market/display-fruit.glb',
  'mkt-bottle-return': 'mini-market/bottle-return.glb', 'mkt-fence': 'mini-market/fence.glb',
  'mkt-employee': 'mini-market/character-employee.glb',
};
const HOUSE_KEYS = ['house-01', 'house-02', 'house-03', 'house-04', 'house-05', 'house-06', 'house-07', 'house-08', 'house-10', 'house-12', 'house-14', 'house-16', 'house-18'];
const TOWER_KEYS = ['building-sample-tower-a', 'building-sample-tower-b', 'building-sample-tower-c', 'building-sample-tower-d', 'commercial-a', 'commercial-b', 'commercial-c'];
const NATURE_WEIGHTED = [
  ['tree_default_dark', 14], ['tree_fat_darkh', 8], ['tree_small_dark', 10], ['tree_thin_dark', 8],
  ['tree_default', 6], ['tree_oak', 5], ['tree_cone', 4], ['tree_pineTallA', 4], ['tree_pineTallB', 4],
  ['tree_pineRoundA', 3], ['tree_pineRoundB', 3], ['tree_small', 4], ['tree_thin', 4],
  ['rock_largeA', 5], ['rock_largeB', 4], ['rock_largeC', 4], ['rock_largeD', 3],
  ['rock_smallA', 6], ['rock_smallB', 6], ['rock_smallC', 5], ['rock_tallA', 3], ['rock_tallB', 3],
  ['stump_old', 3], ['stump_round', 3], ['stump_square', 2],
  ['fence_simple', 4], ['fence_simpleHigh', 2], ['fence_corner', 2], ['fence_bend', 2], ['fence_gate', 1],
  ['mushroom_red', 2], ['mushroom_tan', 2],
  ['grass', 8], ['grass_large', 5], ['grass_leafs', 5],
  ['plant_bush', 5], ['plant_bushLarge', 3], ['plant_bushSmall', 4],
  ['flower_redA', 2], ['flower_purpleA', 2], ['flower_yellowA', 2],
  ['log', 3], ['log_large', 2], ['log_stack', 2],
];
for (const [key] of NATURE_WEIGHTED) PROP_FILES[key] = `nature/${key}.glb`;

const characterTemplates = {};
const propTemplates = {};

async function preloadAssets() {
  const charEntries = Object.entries(CHARACTER_FILES);
  const propEntries = Object.entries(PROP_FILES);
  await Promise.all([
    ...charEntries.map(async ([key, path]) => {
      const gltf = await loadGLB('/assets/' + path);
      if (!gltf) return;
      normalizeTemplate(gltf.scene, 1.78);
      enableShadows(gltf.scene);
      for (const clip of gltf.animations) stripRootMotion(clip);
      characterTemplates[key] = { scene: gltf.scene, animations: gltf.animations };
    }),
    ...propEntries.map(async ([key, path]) => {
      const gltf = await loadGLB('/assets/' + path);
      if (!gltf) return;
      enableShadows(gltf.scene);
      propTemplates[key] = gltf.scene;
    }),
  ]);
}
const assetsReady = preloadAssets();

function cloneProp(key, fallbackScale = 1) {
  const tpl = propTemplates[key];
  if (!tpl) return new THREE.Group();
  const inst = tpl.clone(true);
  inst.scale.multiplyScalar(fallbackScale);
  return inst;
}

// ---------- personagens: rig Mixamo (sobrevivente/zumbi reais, enviados pelo usuário) ----------
// os bundles trazem dezenas de clipes com nomes próprios do Mixamo; mapeamos os estados lógicos
// do jogo (idle/walk/sprint/die/attack/shoot) pros clipes mais próximos disponíveis.
const ZOMBIE_CLIP_MAP = { idle: 'zombie-idle', walk: 'zombie-walk', sprint: 'zombie-run', die: 'zombie-death', 'attack-melee-right': 'zombie-attack' };
const SURVIVOR_CLIP_MAP_GUN = { idle: 'pistol-idle', walk: 'pistol-walk', sprint: 'pistol-run', die: 'hit-reaction', 'attack-melee-right': 'zombie-attack', 'holding-right-shoot': 'firing-rifle' };
const SURVIVOR_CLIP_MAP_BARE = { idle: 'rifle-aiming-idle', walk: 'walking', sprint: 'rifle-run', die: 'hit-reaction', 'attack-melee-right': 'zombie-attack', 'holding-right-shoot': 'firing-rifle' };

class CharacterInstance {
  constructor(type) {
    this.type = type;
    const tpl = characterTemplates[type] || characterTemplates.survivor;
    // clone(true) comum do three.js NÃO rebind o esqueleto do SkinnedMesh pros ossos clonados
    // (ele reusa a referência do skeleton original) — com personagens reais riggeados (Mixamo)
    // isso quebra a deformação. SkeletonUtils.clone faz o rebind corretamente.
    this.root = tpl ? skeletonClone(tpl.scene) : new THREE.Group();
    this.mixer = tpl ? new THREE.AnimationMixer(this.root) : null;
    this.clips = {};
    this.actions = {};
    this.current = null;
    this.mode = null;
    this.oneShot = null;
    if (tpl) for (const clip of tpl.animations) this.clips[clip.name] = clip;
    this.armRight = this.root.getObjectByName('mixamorigRightHand') || this.root.getObjectByName('arm-right');
    this.holdPoint = new THREE.Group();
    this.holdPoint.position.set(0, 0, 0.09);
    this.holdPoint.rotation.set(-Math.PI / 2, 0, 0);
    if (this.armRight) this.armRight.add(this.holdPoint);
    else this.root.add(this.holdPoint);
    this.heldType = undefined;
  }
  resolveClip(name) {
    if (this.type !== 'survivor') return ZOMBIE_CLIP_MAP[name] || name;
    const map = this.heldType === 'pistola' ? SURVIVOR_CLIP_MAP_GUN : SURVIVOR_CLIP_MAP_BARE;
    return map[name] || name;
  }
  action(name) {
    const clipName = this.resolveClip(name);
    if (!this.mixer || !this.clips[clipName]) return null;
    if (!this.actions[clipName]) this.actions[clipName] = this.mixer.clipAction(this.clips[clipName]);
    return this.actions[clipName];
  }
  // ativa um clipe e desliga (fadeOut) QUALQUER outra ação em execução — sem isso, uma ação
  // de "golpe" (one-shot) que termina congelada (clampWhenFinished) fica pra sempre com peso 1
  // ao mesmo tempo que o idle/walk também está com peso 1, e as duas brigam pelos mesmos ossos
  // (resultado: personagem travado numa pose estranha/"borrada", sem andar nem atacar direito).
  _activate(clipName, { fade, loop, clamp }) {
    if (!this.mixer || !this.clips[clipName]) return null;
    if (!this.actions[clipName]) this.actions[clipName] = this.mixer.clipAction(this.clips[clipName]);
    const next = this.actions[clipName];
    for (const [key, act] of Object.entries(this.actions)) {
      if (key !== clipName && act.isRunning()) act.fadeOut(fade);
    }
    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    next.clampWhenFinished = !loop && !!clamp;
    next.enabled = true;
    next.fadeIn(fade).play();
    return next;
  }
  play(name, { fade = 0.18 } = {}) {
    const resolved = this.resolveClip(name);
    if (this.current === resolved && this.mode === 'loop') return;
    if (!this._activate(resolved, { fade, loop: true })) return;
    this.current = resolved;
    this.mode = 'loop';
    this.oneShot = null;
  }
  playOnce(name, { fade = 0.08, hold = false } = {}) {
    const resolved = this.resolveClip(name);
    const act = this._activate(resolved, { fade, loop: false, clamp: hold });
    if (!act) return;
    this.oneShot = name;
    this.current = resolved;
    this.mode = 'oneshot';
    const mixer = this.mixer;
    const onFinished = (e) => {
      if (e.action !== act) return;
      mixer.removeEventListener('finished', onFinished);
      if (!hold) {
        // libera o estado "oneshot" assim que o golpe termina, pra o próximo play('idle'/'walk')
        // ser aplicado de verdade (senão ele acha que já está no estado certo e não faz nada)
        this.mode = 'loop-stale';
      }
    };
    mixer.addEventListener('finished', onFinished);
  }
  update(dt) { if (this.mixer) this.mixer.update(dt); }
  setHeldWeapon(type) {
    if (this.heldType === type) return;
    this.heldType = type;
    while (this.holdPoint.children.length) this.holdPoint.remove(this.holdPoint.children[0]);
    if (type && ITEM_META[type]?.model) {
      const key = type; // machado/taco/pistola usam a própria chave como propKey
      const mesh = cloneProp(key, ITEM_META[type].heldScale || 1);
      this.holdPoint.add(mesh);
    } else if (type === 'faca' || type === 'kit') {
      this.holdPoint.add(simpleHeldFallback(type));
    }
  }
}

function simpleHeldFallback(type) {
  // faca e kit médico não vieram de um pacote CC0 pronto — mantemos uma geometria simples discreta
  const g = new THREE.Group();
  if (type === 'faca') {
    const metal = new THREE.MeshStandardMaterial({ color: 0xc7cdd3, metalness: .75, roughness: .3 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3f28, roughness: .8 });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .18, 6), wood); handle.position.y = .09; g.add(handle);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(.045, .32, 4), metal);
    blade.rotation.x = Math.PI; blade.position.y = .34; blade.scale.set(1, 1, .35);
    g.add(blade);
  } else if (type === 'kit') {
    const accent = new THREE.MeshStandardMaterial({ color: 0x9fe06a, emissive: 0x9fe06a, emissiveIntensity: .4 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(.26, .18, .16), new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: .6 }));
    box.position.y = .12; g.add(box);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(.04, .13, .01), accent); crossV.position.set(0, .12, .085); g.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(.13, .04, .01), accent); crossH.position.set(0, .12, .085); g.add(crossH);
  }
  return g;
}

function makeLabelSprite(text, color, fontSize = 26) {
  const cv = document.createElement('canvas'); const ctx = cv.getContext('2d');
  ctx.font = `700 ${fontSize * 2}px Segoe UI, Arial`;
  const w = ctx.measureText(text).width + 40;
  cv.width = w; cv.height = fontSize * 2.6;
  ctx.font = `700 ${fontSize * 2}px Segoe UI, Arial`;
  ctx.fillStyle = 'rgba(8,10,9,.55)'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, cv.width / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  spr.scale.set(w / 40, cv.height / 40, 1);
  return spr;
}

function pickZombieVariant(id) {
  // por enquanto só temos um modelo de zumbi real (enviado pelo usuário via Mixamo);
  // dá pra variar com tingir/recolorir depois se quiser mais variedade visual.
  return 'zombie';
}

function playerVisual(name, isSelf, id) {
  const inst = new CharacterInstance('survivor');
  inst.play('idle');
  const g = inst.root;
  g.userData.character = inst;
  if (!isSelf) {
    const tag = makeLabelSprite(name, '#eaf3ec', 20);
    tag.position.y = 2.15; g.add(tag);
  }
  return g;
}
function zombieVisual(id) {
  const variant = pickZombieVariant(id);
  const inst = new CharacterInstance(variant);
  inst.play('idle');
  const g = inst.root;
  g.userData.character = inst;
  return g;
}

// ---------- zona segura (parede + anel no chão) ----------
// opacidade baixa (.16) parecia inofensiva isolada, mas um cilindro de 48 lados visto quase de
// raspão (câmera perto da borda da zona, olhando quase tangente à parede) atravessa dezenas de
// faces semitransparentes empilhadas na mesma direção do olhar — cada uma soma mais opacidade, e
// o resultado empilhado cobria a tela inteira de rosa sólido. Menos lados + mais baixo + uma só
// face (de fora pra dentro) evita esse empilhamento.
const zoneWall = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, 22, 20, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xe7786b, transparent: true, opacity: .22, side: THREE.BackSide, depthWrite: false })
);
zoneWall.position.y = 11;
scene.add(zoneWall);
const zoneRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.4, 64), new THREE.MeshBasicMaterial({ color: 0xe7786b, transparent: true, opacity: .55, side: THREE.DoubleSide }));
zoneRing.rotation.x = -Math.PI / 2; zoneRing.position.y = .05;
scene.add(zoneRing);
function setZoneRadius(r) {
  const s = Math.max(r, 0.01);
  zoneWall.scale.set(s, 1, s);
  zoneRing.scale.set(s, s, 1);
}

// ---------- montagem do mapa (POIs com prédios reais + decoração) ----------
function placeAt(obj, x, z, ry = 0) {
  obj.position.set(x, heightAt(x, z), z);
  obj.rotation.y = ry;
  scene.add(obj);
  return obj;
}

const BARRICADE_DOOR_KEYS = ['barricade-doorway-a', 'barricade-doorway-b', 'barricade-doorway-c'];
const BARRICADE_WIN_KEYS = ['barricade-window-a', 'barricade-window-b', 'barricade-window-c'];
const CRYPT_KEYS = ['crypt-a', 'crypt-b', 'crypt-small'];

// os kits "urban-houses" e "modular-buildings" vêm modelados numa grade bem menor que 1
// personagem (casa crua com ~0,74-1,14m de altura, torre crua com ~1,9-3,8m) — sem esse fator
// as casas ficavam literalmente menores que o jogador, tipo casa de boneca. Medido com trimesh
// nos .glb reais e comparado com a altura do personagem (1,78m).
const HOUSE_SCALE = 3.2;  // casa crua * 3.2 => ~2,4 a 3,6m de altura (térreo de verdade)
const TOWER_SCALE = 4.0;  // torre/prédio comercial crua * 4.0 => ~3,6 a 15m (prédio de verdade)

// espalha casas/prédios (bairro comum); useTowerChance e count controlam a densidade, pra dar
// pra reaproveitar tanto pro "city" normal quanto pro "mall" (shopping), que é só uma cidade
// mais densa e com muito mais torre/prédio comercial que casa.
function scatterBuildings(poi, count, useTowerChance) {
  for (let i = 0; i < count; i++) {
    const useTower = Math.random() < useTowerChance;
    const key = useTower ? TOWER_KEYS[Math.floor(Math.random() * TOWER_KEYS.length)] : HOUSE_KEYS[Math.floor(Math.random() * HOUSE_KEYS.length)];
    const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r * 0.7;
    const building = cloneProp(key, useTower ? TOWER_SCALE : HOUSE_SCALE);
    placeAt(building, poi.x + Math.cos(a) * r, poi.z + Math.sin(a) * r, Math.random() * Math.PI * 2);
    if (!useTower && Math.random() < 0.7) {
      // cerca + arvore ao redor de casas, pra ficar com cara de bairro abandonado
      // (checado: cerca/árvore encostam certinho no chão, sem flutuar — testado com raycasting)
      placeAt(cloneProp('house-fence'), building.position.x + Math.cos(a) * 4.6, building.position.z + Math.sin(a) * 4.6, a + Math.PI / 2);
      if (Math.random() < 0.6) placeAt(cloneProp(Math.random() < 0.5 ? 'house-tree-small' : 'house-tree-large'), building.position.x - Math.cos(a) * 4.0, building.position.z - Math.sin(a) * 4.0, Math.random() * Math.PI * 2);
    }
    // nota: as tábuas de barricada (barricade-window-*/barricade-doorway-*) são modeladas pra
    // encaixar numa abertura de janela/porta a ~1-1.2m de altura (bbox delas começa acima de
    // y=0), não no chão — sem a posição real da janela de cada casa, colocá-las soltas no chão
    // só criava tábuas "flutuando" do nada do lado da casa. Removido até ter um jeito real de
    // encaixar na parede (ou ancorar via um ponto nomeado no modelo da casa).
  }
}

// farmácia: prédio comercial pequeno + sinalização vermelha/branca, pra diferenciar do mercado
function buildPharmacy(poi) {
  const n = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < n; i++) {
    const key = TOWER_KEYS.filter(k => k.startsWith('commercial'))[Math.floor(Math.random() * 3)] || 'commercial-a';
    const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r * 0.5;
    placeAt(cloneProp(key, TOWER_SCALE * 0.75), poi.x + Math.cos(a) * r, poi.z + Math.sin(a) * r, Math.random() * Math.PI * 2);
  }
  const sign = makeLabelSprite('+ Farmácia +', '#ff5a5a', 20);
  sign.position.set(poi.x, heightAt(poi.x, poi.z) + 5, poi.z);
  scene.add(sign);
}

// bosque: só vegetação densa (sem prédio) + um toque de cemitério/zumbi escondido no meio do mato
function scatterForest(poi) {
  const n = Math.round(poi.r * 0.9);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r * 0.92;
    const key = Math.random() < 0.55 ? 'house-tree-large' : 'house-tree-small';
    const obj = cloneProp(key, 1.3 + Math.random() * 1.1);
    placeAt(obj, poi.x + Math.cos(a) * r, poi.z + Math.sin(a) * r, Math.random() * Math.PI * 2);
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.random() * Math.PI * 2, r = poi.r * (0.2 + Math.random() * 0.5);
    const key = Math.random() < 0.5 ? 'cross' : 'cross-wood';
    placeAt(cloneProp(key), poi.x + Math.cos(a) * r, poi.z + Math.sin(a) * r, Math.random() * Math.PI * 2);
  }
}

// deserto: bem aberto, quase sem cobertura — só pedras espalhadas e talvez 1 construção isolada
function scatterDesert(poi) {
  const n = Math.round(poi.r * 0.5);
  const desertRocks = [['rock_largeA', 3], ['rock_largeB', 3], ['rock_tallA', 2], ['rock_tallB', 2]];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r * 0.9;
    const obj = cloneProp(weightedPick(desertRocks));
    obj.scale.multiplyScalar(0.8 + Math.random() * 0.8);
    placeAt(obj, poi.x + Math.cos(a) * r, poi.z + Math.sin(a) * r, Math.random() * Math.PI * 2);
  }
  if (Math.random() < 0.7) scatterBuildings(poi, 1, 0.2);
}

// processa um array aos pedaços, um pedaço por frame (requestAnimationFrame), em vez de tudo de
// uma vez só — construir o mapa inteiro (terreno + ~500 props de decoração + dezenas de prédios)
// de uma tacada trava a thread principal por vários segundos; nesse tempo o coração do socket.io
// (ping/pong) não consegue passar e a conexão cai ("transport close") antes do jogador nem entrar
// no jogo. Espalhando o trabalho em vários frames o navegador consegue respirar entre um pedaço e
// outro, e a conexão se mantém de pé.
function runChunked(items, perItem, itemsPerFrame, onDone) {
  let i = 0;
  function step() {
    const end = Math.min(i + itemsPerFrame, items.length);
    for (; i < end; i++) perItem(items[i], i);
    if (i < items.length) requestAnimationFrame(step);
    else if (onDone) onDone();
  }
  step();
}

function buildPOIs(onDone) {
  runChunked(POIS, (poi) => {
    const type = poi.type || 'city';
    if (type === 'market') { buildMarket(poi.x, poi.z); scatterBuildings(poi, 2, 0); }
    else if (type === 'pharmacy') { buildPharmacy(poi); scatterBuildings(poi, 1, 0); }
    else if (type === 'forest') { scatterForest(poi); }
    else if (type === 'desert') { scatterDesert(poi); }
    else if (type === 'mall') { scatterBuildings(poi, 10 + Math.floor(Math.random() * 4), 0.75); }
    else { scatterBuildings(poi, 3 + Math.floor(Math.random() * 3), 0.3); }
    const label = makeLabelSprite(poi.name, '#d8c98a', 30);
    label.position.set(poi.x, heightAt(poi.x, poi.z) + 9, poi.z);
    scene.add(label);
  }, 1, onDone); // 1 POI por frame — cada POI já é bastante trabalho (prédio, mercado etc.)
}

// mercadinho abandonado, montado peça por peça (grade 4x3 "unidades" da Mini Market, escaladas 2.2x
// pra ficar em escala humana — o pacote original é modelado em miniatura) — interior saqueável.
function buildMarket(originX, originZ) {
  const MS = 2.2, UNIT = 1 * MS;
  const groundY = heightAt(originX, originZ);
  const put = (key, gx, gz, ry = 0) => {
    const obj = cloneProp(key);
    obj.scale.multiplyScalar(MS);
    obj.position.set(originX + gx * UNIT, groundY, originZ + gz * UNIT);
    obj.rotation.y = ry;
    scene.add(obj);
  };
  for (let gx = 0; gx < 4; gx++) for (let gz = 0; gz < 3; gz++) put('mkt-floor', gx, gz);
  put('mkt-wall-corner', -0.5, -0.5, 0); put('mkt-wall-corner', 3.5, -0.5, Math.PI / 2);
  put('mkt-wall-corner', -0.5, 2.5, -Math.PI / 2); put('mkt-wall-corner', 3.5, 2.5, Math.PI);
  put('mkt-wall-door', 1, -0.5, 0); put('mkt-wall-window', 2, -0.5, 0); put('mkt-wall', 0, -0.5, 0);
  put('mkt-wall-window', 0, 2.5, Math.PI); put('mkt-wall', 1, 2.5, Math.PI); put('mkt-wall', 2, 2.5, Math.PI);
  put('mkt-column', -0.5, 1); put('mkt-column', 3.5, 1);
  put('mkt-shelf-boxes', 0.5, 0.6); put('mkt-shelf-bags', 1.5, 0.6); put('mkt-shelf-end', 2.4, 0.6, Math.PI / 2);
  put('mkt-freezer-stand', 0.5, 1.7, Math.PI); put('mkt-freezer', 1.7, 1.7, Math.PI);
  put('mkt-display-fruit', 2.6, 1.7, Math.PI); put('mkt-display-bread', 3.1, 1.7, Math.PI);
  put('mkt-cash-register', 3.1, -0.1); put('mkt-cart', 0.2, -0.1, 0.3); put('mkt-basket', 0.6, -0.1, -0.2);
  put('mkt-bottle-return', 3.3, 1.1, Math.PI / 2);
  const label = makeLabelSprite('Mercadinho Abandonado', '#9fe06a', 24);
  label.position.set(originX + UNIT * 1.5, groundY + 6, originZ + UNIT);
  scene.add(label);
}

// ponte sobre um riacho — marco visual fixo no mapa, fora das POIs
function buildBridgeLandmark() {
  const bx = 70, bz = 140; // entre "Vila Abandonada" e "Torre de Rádio"
  const groundY = heightAt(bx, bz);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 70),
    new THREE.MeshStandardMaterial({ color: 0x24424a, roughness: 0.25, metalness: 0.08, transparent: true, opacity: 0.88 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(bx, groundY + 0.03, bz);
  water.rotation.z = Math.PI / 2;
  scene.add(water);
  const BS = 2.6;
  for (let i = -7; i <= 7; i++) {
    const seg = cloneProp('bridge-deck');
    seg.scale.multiplyScalar(BS);
    seg.rotation.y = Math.PI / 2;
    seg.position.set(bx, groundY, bz + i * BS);
    scene.add(seg);
    if (i % 2 === 0) {
      const pillar = cloneProp('bridge-pillar');
      pillar.scale.multiplyScalar(BS);
      pillar.rotation.y = Math.PI / 2;
      pillar.position.set(bx, groundY, bz + i * BS);
      scene.add(pillar);
    }
  }
}

function weightedPick(weighted) {
  const total = weighted.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [key, w] of weighted) { if ((r -= w) <= 0) return key; }
  return weighted[0][0];
}

function scatterDecor(onDone) {
  // mapa ~11.6x maior em área que antes — sem subir a quantidade a vegetação/pedras genéricas
  // ficariam raras feito deserto solitário fora das zonas; número ainda é conservador pensando
  // em performance (nada de física/animação nesses props, só malha estática). Espalhado em
  // pedaços de 40 por frame (ver runChunked) pra não travar a conexão durante a montagem.
  const indices = Array.from({ length: 520 }, (_, i) => i);
  runChunked(indices, () => {
    const x = (Math.random() - .5) * MAP_SIZE * 2.1, z = (Math.random() - .5) * MAP_SIZE * 2.1;
    if (Math.hypot(x, z) < 18) return;
    let tooClose = false;
    for (const poi of POIS) if (Math.hypot(x - poi.x, z - poi.z) < poi.r * 0.55) { tooClose = true; break; }
    if (tooClose) return;
    const key = weightedPick(NATURE_WEIGHTED);
    const obj = cloneProp(key);
    obj.scale.multiplyScalar(0.85 + Math.random() * 0.4);
    placeAt(obj, x, z, Math.random() * Math.PI * 2);
  }, 40, onDone);
}

// ---------- rede ----------
const socket = io();
let myId = null;
let latestState = null;
let prevState = null;
const joinEl = document.getElementById('join');
const hud = document.getElementById('hud');
const overlay = document.getElementById('overlay');

const lockHint = document.getElementById('lock-hint');
document.getElementById('enter').onclick = async () => {
  await assetsReady;
  const name = document.getElementById('name').value.trim() || 'Sobrevivente';
  socket.emit('join', name);
  joinEl.style.display = 'none';
  hud.style.display = 'block';
  renderer.domElement.requestPointerLock?.();
};
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (lockHint) lockHint.style.display = (hud.style.display === 'block' && !locked) ? 'flex' : 'none';
});

socket.on('welcome', (w) => {
  myId = w.id; MAP_SIZE = w.mapSize; POIS = w.pois;
  buildTerrain(); // o chão provisório era do tamanho antigo (220) — reconstrói no tamanho real (750) vindo do servidor
  buildBridgeLandmark();
  // decoração/POIs em pedaços (ver runChunked) — construir tudo de uma vez travava a aba por
  // vários segundos logo na entrada e derrubava a conexão antes do jogador aparecer em tela
  scatterDecor(() => buildPOIs());
});
socket.on('state', (s) => { prevState = latestState; latestState = s; window.__lastState = s; });

// ---------- input ----------
const input = { mx: 0, mz: 0, angle: 0, attack: false, use: -1 };
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code >= 'Digit1' && e.code <= 'Digit5') input.use = Number(e.code.slice(5)) - 1;
  if (e.code === 'KeyE') input.use = 9999; // usa o item equipado selecionado (kit médico se for o caso)
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('mousedown', (e) => { if (e.button === 0) { input.attack = true; swingWeapon(); } });
addEventListener('mouseup', (e) => { if (e.button === 0) input.attack = false; });
let yaw = 0;
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === renderer.domElement) yaw -= e.movementX * .0062;
});
renderer.domElement.addEventListener('click', () => { if (hud.style.display === 'block') renderer.domElement.requestPointerLock?.(); });

// toque simples (mobile): arrasto no chão da tela move, toque na metade direita ataca
let touchMove = null;
addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  if (t.clientX < innerWidth * .5) touchMove = { id: t.identifier, sx: t.clientX, sy: t.clientY, x: t.clientX, y: t.clientY };
  else { input.attack = true; swingWeapon(); }
}, { passive: true });
addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) if (touchMove && t.identifier === touchMove.id) { touchMove.x = t.clientX; touchMove.y = t.clientY; }
}, { passive: true });
addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) if (touchMove && t.identifier === touchMove.id) touchMove = null;
  input.attack = false;
}, { passive: true });

function readMoveAxes() {
  let mx = 0, mz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (touchMove) {
    const dx = touchMove.x - touchMove.sx, dy = touchMove.y - touchMove.sy;
    if (Math.hypot(dx, dy) > 10) { mx = Math.max(-1, Math.min(1, dx / 50)); mz = Math.max(-1, Math.min(1, -dy / 50)); }
  }
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.sin(yaw + Math.PI / 2), rz = Math.cos(yaw + Math.PI / 2);
  return { mx: fx * mz + rx * mx, mz: fz * mz + rz * mx };
}

function sendInput() {
  const { mx, mz } = readMoveAxes();
  input.mx = mx; input.mz = mz; input.angle = yaw;
  socket.emit('input', input);
  if (input.use !== -1) input.use = -1;
}

const crosshairEl = document.getElementById('crosshair');
function swingWeapon() {
  crosshairEl?.classList.add('hit');
  setTimeout(() => crosshairEl?.classList.remove('hit'), 110);
  const mesh = playerMeshes.get(myId);
  const inst = mesh?.userData.character;
  if (inst) {
    const equipped = latestState?.players.find(p => p.id === myId)?.equippedItem;
    const kind = equipped === 'pistola' ? 'holding-right-shoot' : 'attack-melee-right';
    inst.playOnce(kind, { fade: 0.05 });
  }
}

// ---------- loop ----------
const playerMeshes = new Map();
const zombieMeshes = new Map();
const lootMeshes = new Map();
const prevPos = new Map(); // id -> {x,z,t} pra estimar velocidade e escolher animação

let camDist = 8.5, camHeight = 5.2;
let lastT = performance.now();
let assetsLoaded = false;
assetsReady.then(() => { assetsLoaded = true; });
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now(); const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  sendInput();
  // só começa a criar visuais (jogadores/zumbis/loot) depois que os modelos 3D terminaram de
  // carregar — senão um zumbi que aparece no primeiro "state" (antes dos assets prontos) fica
  // com uma malha vazia pra sempre, já que o syncGroup só cria o mesh de cada id uma única vez.
  const s = assetsLoaded ? latestState : null;
  if (s) {
    const me = s.players.find(p => p.id === myId);
    syncGroup(playerMeshes, s.players, (p) => playerVisual(p.name, p.id === myId, p.id), (mesh, p) => {
      const y = heightAt(p.x, p.z);
      mesh.position.set(p.x, y, p.z);
      mesh.rotation.y = p.angle;
      mesh.visible = p.alive;
      updateCharacterAnim(mesh, p, dt);
      updateHeldWeapon(mesh, p.equippedItem);
    });
    syncGroup(zombieMeshes, s.zombies, (z) => zombieVisual(z.id), (mesh, z) => {
      const y = heightAt(z.x, z.z);
      mesh.position.set(z.x, y, z.z);
      const target = s.players.find(p => p.id === me?.id);
      if (target && z.state === 'chase') mesh.lookAt(target.x, y, target.z);
      updateCharacterAnim(mesh, z, dt, true);
    });
    syncGroup(lootMeshes, s.loot, (l) => lootVisual(l.type), (mesh, l) => { mesh.position.set(l.x, heightAt(l.x, l.z) + .55 + Math.sin(performance.now() * .003 + l.x) * .08, l.z); mesh.rotation.y += .02; });
    setZoneRadius(s.zoneRadius);

    if (me && me.alive) {
      for (const l of s.loot) {
        const d = Math.hypot(l.x - me.x, l.z - me.z);
        if (d < 1.6) { socket.emit('pickup', l.id); break; }
      }
    }

    if (me) updateHud(me, s);
    updateOverlay(me, s);

    if (me) {
      const camX = me.x - Math.sin(yaw) * camDist, camZ = me.z - Math.cos(yaw) * camDist;
      const camY = heightAt(camX, camZ) + camHeight;
      camera.position.lerp(new THREE.Vector3(camX, camY, camZ), .25);
      camera.lookAt(me.x, heightAt(me.x, me.z) + 1.2, me.z);
      sunLight.target.position.set(me.x, 0, me.z);
      sunLight.position.set(me.x - 70, 110, me.z - 50);
    }
  }

  for (const mesh of playerMeshes.values()) mesh.userData.character?.update(dt);
  for (const mesh of zombieMeshes.values()) mesh.userData.character?.update(dt);

  composer.render();
}
animate();

function updateCharacterAnim(mesh, entity, dt, isZombie = false) {
  const inst = mesh.userData.character;
  if (!inst) return;
  const id = entity.id;
  const prev = prevPos.get(id);
  let speed = 0;
  if (prev && prev.t) {
    const ddt = Math.max(0.001, (performance.now() - prev.t) / 1000);
    speed = Math.hypot(entity.x - prev.x, entity.z - prev.z) / ddt;
  }
  prevPos.set(id, { x: entity.x, z: entity.z, t: performance.now() });

  if (!isZombie && entity.alive === false) { inst.playOnce('die', { hold: true }); return; }
  if (inst.oneShot === 'die') return; // já morreu, fica congelado na pose

  if (isZombie) {
    if (speed > 3.1) inst.play('sprint');
    else if (speed > 0.25) inst.play('walk');
    else inst.play('idle');
  } else {
    if (speed > 0.25) inst.play('walk'); else inst.play('idle');
  }
}

function syncGroup(map, list, create, update) {
  const seen = new Set();
  for (const item of list) {
    seen.add(item.id);
    let mesh = map.get(item.id);
    if (!mesh) { mesh = create(item); scene.add(mesh); map.set(item.id, mesh); }
    update(mesh, item);
  }
  for (const [id, mesh] of map) if (!seen.has(id)) { scene.remove(mesh); map.delete(id); prevPos.delete(id); }
}

function lootVisual(type) {
  const meta = ITEM_META[type] || { color: 0xffffff, label: type };
  const g = new THREE.Group();

  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.6, 6, 1, true), new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: .35, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = .9; g.add(beam);
  const pad = new THREE.Mesh(new THREE.RingGeometry(.22, .3, 24), new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: .7, side: THREE.DoubleSide }));
  pad.rotation.x = -Math.PI / 2; pad.position.y = .03; g.add(pad);

  let icon;
  if (meta.model && propTemplates[type]) { icon = cloneProp(type); icon.scale.multiplyScalar(1.4); }
  else if (type === 'faca' || type === 'kit') { icon = simpleHeldFallback(type); icon.scale.multiplyScalar(1.4); }
  else icon = new THREE.Mesh(new THREE.OctahedronGeometry(.18, 0), new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: .6 }));
  icon.position.y = .5;
  g.add(icon);

  const label = makeLabelSprite(meta.label, '#' + meta.color.toString(16).padStart(6, '0'), 13);
  label.position.y = .95; label.scale.multiplyScalar(.75); g.add(label);
  return g;
}

function updateHeldWeapon(mesh, equipped) {
  const inst = mesh.userData.character;
  if (!inst) return;
  inst.setHeldWeapon(equipped || null);
}

function updateHud(me, s) {
  document.getElementById('hp-fill').style.width = Math.max(0, me.hp) + '%';
  document.getElementById('hp-label').textContent = `${Math.max(0, me.hp)} / 100`;
  document.getElementById('alive').textContent = `${s.players.filter(p => p.alive).length} vivos`;
  document.getElementById('zone').querySelector('.r').textContent = `${s.zoneRadius} m`;

  const inv = document.getElementById('inv'); inv.innerHTML = '';
  me.inventory.forEach((type, i) => {
    const meta = ITEM_META[type] || { label: type };
    const el = document.createElement('div');
    el.className = 'slot';
    if (type === me.equippedItem) el.classList.add('active');
    el.textContent = `${i + 1}. ${meta.label}`;
    inv.appendChild(el);
  });

  const ammoEl = document.getElementById('ammo');
  if (me.equippedItem === 'pistola') { ammoEl.style.display = 'block'; ammoEl.textContent = `Munição: ${me.ammo?.pistola || 0}`; }
  else ammoEl.style.display = 'none';
}

let lastOverlayState = null;
function updateOverlay(me, s) {
  let mode = null;
  if (s.ended) mode = s.winner && s.winner.id === myId ? 'win' : (s.winner ? 'lost-other' : 'nobody');
  else if (me && !me.alive) mode = 'dead';
  if (mode === lastOverlayState) return;
  lastOverlayState = mode;
  const title = document.getElementById('overlay-title'), sub = document.getElementById('overlay-sub');
  overlay.classList.remove('dead', 'win');
  if (mode === 'dead') {
    overlay.style.display = 'flex'; overlay.classList.add('dead');
    title.textContent = 'Você morreu'; sub.textContent = 'Seu loot caiu no chão onde você caiu. Espere a próxima partida.';
  } else if (mode === 'win') {
    overlay.style.display = 'flex'; overlay.classList.add('win');
    title.textContent = 'Você venceu!'; sub.textContent = 'Última pessoa viva na ilha. Nova partida em instantes.';
  } else if (mode === 'lost-other') {
    overlay.style.display = 'flex';
    title.textContent = `${s.winner.name} venceu`; sub.textContent = 'Nova partida em instantes.';
  } else if (mode === 'nobody') {
    overlay.style.display = 'flex';
    title.textContent = 'Ninguém sobreviveu'; sub.textContent = 'Nova partida em instantes.';
  } else {
    overlay.style.display = 'none';
  }
}
