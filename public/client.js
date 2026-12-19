import * as THREE from 'three';

const ITEM_META = {
  machado: { label: 'Machado', color: 0xb0402a },
  taco: { label: 'Taco', color: 0xcaa23f },
  faca: { label: 'Faca', color: 0xd7dde6 },
  pistola: { label: 'Pistola', color: 0x5fb4ff },
  kit: { label: 'Kit médico', color: 0x9fe06a },
  'pistola-municao': { label: 'Munição', color: 0xd8c98a },
};

// ---------- cena three.js ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2a24);
scene.fog = new THREE.FogExp2(0x1b2a24, 0.0075);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 400);

scene.add(new THREE.AmbientLight(0x6a7a6c, 1.7));
const moon = new THREE.DirectionalLight(0xcdd9e0, 1.3);
moon.position.set(-60, 90, -40);
scene.add(moon);
const warm = new THREE.DirectionalLight(0xff8a5c, .35);
warm.position.set(80, 40, 60);
scene.add(warm);
const fill = new THREE.HemisphereLight(0x8fae95, 0x1a1510, .6);
scene.add(fill);
const camLight = new THREE.PointLight(0xdfe8e0, .9, 16);
camera.add(camLight);
scene.add(camera);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// terreno
let MAP_SIZE = 220, POIS = [];

function groundTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#273823'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const v = Math.random();
    ctx.fillStyle = v < .5 ? 'rgba(40,58,34,0.5)' : v < .8 ? 'rgba(60,70,42,0.4)' : 'rgba(80,66,46,0.35)';
    const s = 1.5 + Math.random() * 3.5;
    ctx.fillRect(x, y, s, s);
  }
  // trilhas/manchas de terra batida
  for (let i = 0; i < 10; i++) {
    const cx = Math.random() * 512, cy = Math.random() * 512, r = 30 + Math.random() * 70;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, 'rgba(70,58,40,0.45)'); grad.addColorStop(1, 'rgba(70,58,40,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(140, 140);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(2000, 2000, 1, 1),
  new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

function deadTree() {
  // árvore seca/morta — galhos finos sem folhas, clima pós-apocalíptico
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x3b2e22, roughness: 1 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.14, .22, 2.6, 6), mat);
  trunk.position.y = 1.3; g.add(trunk);
  for (let i = 0; i < 5; i++) {
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(.03, .06, .9 + Math.random() * .6, 5), mat);
    branch.position.set(0, 2.1 + Math.random() * .6, 0);
    branch.rotation.z = (Math.random() - .5) * 1.6;
    branch.rotation.y = Math.random() * Math.PI * 2;
    branch.position.x += Math.sin(branch.rotation.z) * .4;
    g.add(branch);
  }
  return g;
}
function leafyTree() {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: .9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x344a2e, roughness: .95 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.2, .26, 2.2, 6), trunkMat);
  trunk.position.y = 1.1; g.add(trunk);
  for (const [y, s] of [[2.5, 1.1], [3.15, .8], [3.65, .55]]) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), leafMat);
    leaf.position.y = y; g.add(leaf);
  }
  return g;
}

function scatterDecor() {
  const rockGeo = new THREE.IcosahedronGeometry(.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a3f3c, roughness: 1 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: .9, metalness: .3 });
  for (let i = 0; i < 260; i++) {
    const x = (Math.random() - .5) * MAP_SIZE * 2.1, z = (Math.random() - .5) * MAP_SIZE * 2.1;
    if (Math.hypot(x, z) < 18) continue;
    const roll = Math.random();
    let obj;
    if (roll < .42) obj = deadTree();
    else if (roll < .68) obj = leafyTree();
    else if (roll < .85) { obj = new THREE.Mesh(rockGeo, rockMat); obj.scale.setScalar(.6 + Math.random()); obj.rotation.set(Math.random(), Math.random(), Math.random()); }
    else { obj = new THREE.Mesh(new THREE.BoxGeometry(1.8, .9, .06), fenceMat); obj.position.y = .6; }
    obj.position.x = x; obj.position.z = z;
    if (roll >= .85) { const base = new THREE.Group(); base.add(obj); base.position.set(x, 0, z); obj.position.set(0, .6, 0); scene.add(base); continue; }
    obj.rotation.y = Math.random() * Math.PI * 2;
    if (roll < .68) obj.scale.setScalar(.7 + Math.random() * .8);
    scene.add(obj);
  }
}

const WALL_PALETTE = [0x4a4038, 0x3a342c, 0x514636, 0x443c33];
function buildPOIs() {
  const winMat = new THREE.MeshStandardMaterial({ color: 0xffb94a, emissive: 0xffb94a, emissiveIntensity: 1.1 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2c2420, roughness: 1 });
  const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 1 });
  for (const poi of POIS) {
    const group = new THREE.Group();
    const buildings = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < buildings; i++) {
      const w = 4 + Math.random() * 5, h = 3 + Math.random() * 6, d = 4 + Math.random() * 5;
      const wallMat = new THREE.MeshStandardMaterial({ color: WALL_PALETTE[Math.floor(Math.random() * WALL_PALETTE.length)], roughness: .95 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r * .7;
      b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      b.rotation.y = Math.random() * Math.PI * 2;
      group.add(b);
      // telhado — a maioria sobrevive, alguns desabados (clima pós-apocalíptico)
      if (Math.random() < .75) {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * .78, 1.3, 4), roofMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(0, h / 2 + .6, 0);
        b.add(roof);
      } else {
        for (let k = 0; k < 4; k++) {
          const chunk = new THREE.Mesh(new THREE.BoxGeometry(.8 + Math.random(), .4, .8 + Math.random()), rubbleMat);
          chunk.position.set((Math.random() - .5) * w, h / 2 + .2, (Math.random() - .5) * d);
          chunk.rotation.set(Math.random(), Math.random(), Math.random());
          b.add(chunk);
        }
      }
      for (let f = 0; f < 2; f++) {
        if (Math.random() < .65) {
          const win = new THREE.Mesh(new THREE.PlaneGeometry(.8, 1), winMat);
          win.position.set((f - .5) * w * .4, h * .15, d / 2 + .02);
          b.add(win);
        }
      }
    }
    // destroços/entulho espalhado entre os prédios
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r * .8;
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(.5 + Math.random(), .3 + Math.random() * .4, .5 + Math.random()), rubbleMat);
      chunk.position.set(Math.cos(a) * r, .2, Math.sin(a) * r);
      chunk.rotation.y = Math.random() * Math.PI * 2;
      group.add(chunk);
    }
    group.position.set(poi.x, 0, poi.z);
    scene.add(group);

    const label = makeLabelSprite(poi.name, '#d8c98a', 30);
    label.position.set(poi.x, 9, poi.z);
    scene.add(label);
  }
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

// zona segura (parede + anel no chão)
const zoneWall = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, 60, 48, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xe7786b, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false })
);
zoneWall.position.y = 30;
scene.add(zoneWall);
const zoneRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.4, 64), new THREE.MeshBasicMaterial({ color: 0xe7786b, transparent: true, opacity: .55, side: THREE.DoubleSide }));
zoneRing.rotation.x = -Math.PI / 2; zoneRing.position.y = .05;
scene.add(zoneRing);
function setZoneRadius(r) {
  const s = Math.max(r, 0.01);
  zoneWall.scale.set(s, 1, s);
  zoneRing.scale.set(s, s, 1);
}

// ---------- personagens procedurais (low-poly) ----------
function humanoid({ shirtColor, pantsColor, headColor, eyeColor, hunch = 0, torn = false, scruffy = false }) {
  const g = new THREE.Group();
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: .85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: .9 });
  const skinMat = new THREE.MeshStandardMaterial({ color: headColor, roughness: .7 });

  // tronco: peito mais largo que o quadril, formado por dois segmentos pra parecer uma pessoa de verdade
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(.3, .38, 4, 8), shirtMat);
  chest.position.y = 1.26; chest.rotation.x = hunch;
  g.add(chest);
  const hip = new THREE.Mesh(new THREE.CapsuleGeometry(.24, .22, 4, 8), pantsMat);
  hip.position.y = .92; hip.rotation.x = hunch * .6;
  g.add(hip);

  if (torn) {
    // rasgos escuros na roupa — zumbi maltratado
    const tearMat = new THREE.MeshStandardMaterial({ color: 0x241c16, roughness: 1 });
    for (let i = 0; i < 3; i++) {
      const tear = new THREE.Mesh(new THREE.PlaneGeometry(.12 + Math.random() * .1, .18 + Math.random() * .12), tearMat);
      tear.position.set((Math.random() - .5) * .4, 1.2 + (Math.random() - .5) * .3, .29);
      tear.rotation.set(0, 0, (Math.random() - .5) * .6);
      g.add(tear);
    }
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.11, .13, .14, 8), skinMat);
  neck.position.y = 1.5 + Math.sin(hunch) * .18;
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.24, 12, 10), skinMat);
  head.scale.set(.92, 1, .98);
  head.position.y = 1.68 + Math.sin(hunch) * .24;
  g.add(head);
  if (scruffy) {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(.25, 10, 8, 0, Math.PI * 2, 0, Math.PI * .55), new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 1 }));
    hair.position.copy(head.position); hair.position.y += .04;
    g.add(hair);
  }
  const eyeMat = new THREE.MeshStandardMaterial({ color: eyeColor, emissive: eyeColor, emissiveIntensity: 1.6 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.032, 6, 6), eyeMat);
    eye.position.set(side * .095, head.position.y + .02, .2);
    g.add(eye);
  }

  const armGeo = new THREE.CapsuleGeometry(.085, .46, 4, 6);
  const legGeo = new THREE.CapsuleGeometry(.1, .5, 4, 6);
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: .9 });
  const limbs = {};
  for (const [key, x, y, mat, geo] of [
    ['armL', -.4, 1.18, shirtMat, armGeo], ['armR', .4, 1.18, shirtMat, armGeo],
    ['legL', -.15, .42, pantsMat, legGeo], ['legR', .15, .42, pantsMat, legGeo],
  ]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, 0);
    if (key.startsWith('leg') && hunch > .2) m.rotation.x = -hunch * .3;
    g.add(m); limbs[key] = m;
    if (key.startsWith('leg')) {
      const boot = new THREE.Mesh(new THREE.BoxGeometry(.14, .12, .22), bootMat);
      boot.position.set(x, .13, .04); g.add(boot);
    }
  }
  g.userData.limbs = limbs;
  const holdPoint = new THREE.Group(); holdPoint.position.set(.46, 1.18, .18); g.add(holdPoint);
  g.userData.holdPoint = holdPoint;
  return g;
}

function weaponMesh(type) {
  const meta = ITEM_META[type];
  if (!meta) return null;
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xc7cdd3, metalness: .75, roughness: .3 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3f28, roughness: .8 });
  const accent = new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: .4, roughness: .4 });

  if (type === 'machado') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(.025, .03, .62, 6), wood); handle.position.y = .31; g.add(handle);
    const head = new THREE.Mesh(new THREE.ConeGeometry(.16, .22, 4), metal);
    head.rotation.z = Math.PI / 2; head.position.set(.05, .6, 0); head.scale.set(1, 1.4, .5);
    g.add(head);
  } else if (type === 'taco') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(.03, .045, .72, 8), wood); handle.position.y = .36; g.add(handle);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 8), accent); cap.position.y = .02; g.add(cap);
  } else if (type === 'faca') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .18, 6), wood); handle.position.y = .09; g.add(handle);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(.045, .32, 4), metal);
    blade.rotation.x = Math.PI; blade.position.y = .34; blade.scale.set(1, 1, .35);
    g.add(blade);
  } else if (type === 'pistola') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(.09, .14, .3), new THREE.MeshStandardMaterial({ color: 0x2a2d30, metalness: .6, roughness: .4 }));
    body.position.set(0, .12, 0); g.add(body);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(.075, .18, .09), new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: .7 }));
    grip.position.set(0, -.02, -.08); grip.rotation.x = .3; g.add(grip);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .1, 8), metal);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .14, .22); g.add(barrel);
  } else if (type === 'kit') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(.26, .18, .16), new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: .6 }));
    box.position.y = .12; g.add(box);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(.04, .13, .01), accent); crossV.position.set(0, .12, .085); g.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(.13, .04, .01), accent); crossH.position.set(0, .12, .085); g.add(crossH);
  }
  return g;
}

const playerMeshes = new Map();
const zombieMeshes = new Map();
const lootMeshes = new Map();

const SKIN_TONES = [0xd8b48a, 0xc79a6b, 0xeec9a0, 0x8d6240];
const SHIRT_COLORS = [0x3f5a46, 0x37424f, 0x5a4a35, 0x4a3f54, 0x5c3e3e];
const PANTS_COLORS = [0x2c2f33, 0x3a3228, 0x33373d];
function playerVisual(name, isSelf) {
  const g = humanoid({
    shirtColor: SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)],
    pantsColor: PANTS_COLORS[Math.floor(Math.random() * PANTS_COLORS.length)],
    headColor: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)],
    eyeColor: 0xffffff, hunch: 0, scruffy: Math.random() < .6,
  });
  if (!isSelf) {
    const tag = makeLabelSprite(name, '#eaf3ec', 20);
    tag.position.y = 2.15; g.add(tag);
    const hpBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x1c2420, transparent: true, opacity: .7 }));
    hpBg.scale.set(1, .12, 1); hpBg.position.y = 1.92; g.add(hpBg);
  }
  return g;
}
function zombieVisual() {
  const tone = Math.random() < .5 ? 0x5c6b4a : 0x6b7a56;
  return humanoid({
    shirtColor: 0x3a3c2e, pantsColor: 0x2c2d24, headColor: tone,
    eyeColor: 0xff3b2e, hunch: .4 + Math.random() * .2, torn: true,
  });
}

// ---------- rede ----------
const socket = io();
let myId = null;
let latestState = null;
const joinEl = document.getElementById('join');
const hud = document.getElementById('hud');
const overlay = document.getElementById('overlay');

const lockHint = document.getElementById('lock-hint');
document.getElementById('enter').onclick = () => {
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
  scatterDecor(); buildPOIs();
});
socket.on('state', (s) => { latestState = s; window.__lastState = s; });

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
  // move relativo ao ângulo da câmera (yaw)
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.sin(yaw + Math.PI / 2), rz = Math.cos(yaw + Math.PI / 2);
  return { mx: fx * mz + rx * mx, mz: fz * mz + rz * mx };
}

let lastSent = 0;
function sendInput() {
  const { mx, mz } = readMoveAxes();
  input.mx = mx; input.mz = mz; input.angle = yaw;
  socket.emit('input', input);
  if (input.use !== -1) input.use = -1;
}

let swingT = 0; // 0 = parado, conta regressiva durante a animação de golpe
const crosshairEl = document.getElementById('crosshair');
function swingWeapon() {
  swingT = 1;
  crosshairEl?.classList.add('hit');
  setTimeout(() => crosshairEl?.classList.remove('hit'), 110);
}
function tickSwing(dt) {
  if (swingT <= 0) return;
  swingT = Math.max(0, swingT - dt * 4.2);
  const mesh = playerMeshes.get(myId);
  if (!mesh) return;
  const hold = mesh.userData.holdPoint;
  const k = Math.sin((1 - swingT) * Math.PI); // 0 -> 1 -> 0, golpe de ida e volta
  hold.rotation.x = -k * 1.5;
  hold.rotation.z = k * .5;
}

// ---------- loop ----------
let camDist = 8.5, camHeight = 5.2;
let lastT = performance.now();
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now(); const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  sendInput();
  tickSwing(dt);
  const s = latestState;
  if (s) {
    const me = s.players.find(p => p.id === myId);
    syncGroup(playerMeshes, s.players, (p) => playerVisual(p.name, p.id === myId), (mesh, p) => {
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.angle;
      mesh.visible = p.alive;
      updateHeldWeapon(mesh, p.equippedItem);
    });
    syncGroup(zombieMeshes, s.zombies, () => zombieVisual(), (mesh, z) => {
      mesh.position.set(z.x, 0, z.z);
      const target = s.players.find(p => p.id === me?.id);
      if (target) mesh.lookAt(target.x, 0, target.z);
    });
    syncGroup(lootMeshes, s.loot, (l) => lootVisual(l.type), (mesh, l) => { mesh.position.set(l.x, .55 + Math.sin(performance.now() * .003 + l.x) * .08, l.z); mesh.rotation.y += .02; });
    setZoneRadius(s.zoneRadius);

    // pega automaticamente o loot mais próximo quando o jogador anda por cima dele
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
      camera.position.lerp(new THREE.Vector3(camX, camHeight, camZ), .25);
      camera.lookAt(me.x, 1.2, me.z);
    }
  }
  renderer.render(scene, camera);
}
animate();

function syncGroup(map, list, create, update) {
  const seen = new Set();
  for (const item of list) {
    seen.add(item.id);
    let mesh = map.get(item.id);
    if (!mesh) { mesh = create(item); scene.add(mesh); map.set(item.id, mesh); }
    update(mesh, item);
  }
  for (const [id, mesh] of map) if (!seen.has(id)) { scene.remove(mesh); map.delete(id); }
}

function lootVisual(type) {
  const meta = ITEM_META[type] || { color: 0xffffff, label: type };
  const g = new THREE.Group();

  // base: pedestal de luz embaixo do item, pra ficar visível de longe mesmo no escuro
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.6, 6, 1, true), new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: .35, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = .9; g.add(beam);
  const pad = new THREE.Mesh(new THREE.RingGeometry(.22, .3, 24), new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: .7, side: THREE.DoubleSide }));
  pad.rotation.x = -Math.PI / 2; pad.position.y = .03; g.add(pad);

  // ícone real da arma/item, flutuando e girando devagar
  const icon = weaponMesh(type) || new THREE.Mesh(new THREE.OctahedronGeometry(.18, 0), new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: .6 }));
  icon.scale.setScalar(1.15);
  icon.rotation.z = Math.PI / 2.4;
  g.add(icon);
  g.userData.icon = icon;

  const label = makeLabelSprite(meta.label, '#' + meta.color.toString(16).padStart(6, '0'), 13);
  label.position.y = .55; label.scale.multiplyScalar(.75); g.add(label);
  return g;
}

function updateHeldWeapon(mesh, equipped) {
  const hold = mesh.userData.holdPoint;
  const want = equipped || null;
  if (mesh.userData.heldType === want) return;
  mesh.userData.heldType = want;
  while (hold.children.length) hold.remove(hold.children[0]);
  const wm = weaponMesh(want);
  if (wm) hold.add(wm);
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
    el.className = 'slot' + (i === me.inventory.indexOf(me.equippedItem) && type === me.equippedItem ? '' : '');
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
