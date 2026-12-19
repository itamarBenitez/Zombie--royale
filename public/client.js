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
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(2000, 2000, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0x2a3326, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

function scatterDecor() {
  const trunkGeo = new THREE.CylinderGeometry(.2, .26, 2.2, 6);
  const leafGeo = new THREE.ConeGeometry(1.1, 2.4, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: .9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x29432a, roughness: .9 });
  const rockGeo = new THREE.IcosahedronGeometry(.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a3f3c, roughness: 1 });
  for (let i = 0; i < 260; i++) {
    const x = (Math.random() - .5) * MAP_SIZE * 2.1, z = (Math.random() - .5) * MAP_SIZE * 2.1;
    if (Math.hypot(x, z) < 18) continue;
    if (Math.random() < .72) {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat); trunk.position.y = 1.1; g.add(trunk);
      const leaf = new THREE.Mesh(leafGeo, leafMat); leaf.position.y = 2.6; g.add(leaf);
      g.position.set(x, 0, z); g.rotation.y = Math.random() * Math.PI * 2;
      const s = .7 + Math.random() * .8; g.scale.setScalar(s);
      scene.add(g);
    } else {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(x, .3, z); rock.scale.setScalar(.6 + Math.random());
      rock.rotation.set(Math.random(), Math.random(), Math.random());
      scene.add(rock);
    }
  }
}

function buildPOIs() {
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: .95 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0xffb94a, emissive: 0xffb94a, emissiveIntensity: .9 });
  for (const poi of POIS) {
    const group = new THREE.Group();
    const buildings = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < buildings; i++) {
      const w = 4 + Math.random() * 5, h = 3 + Math.random() * 6, d = 4 + Math.random() * 5;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r * .7;
      b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      b.rotation.y = Math.random() * Math.PI * 2;
      group.add(b);
      if (Math.random() < .6) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(.8, 1), winMat);
        win.position.set(0, h * .2, d / 2 + .02);
        b.add(win);
      }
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
function humanoid({ bodyColor, headColor, eyeColor, hunch = 0 }) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: .8 });
  const headMat = new THREE.MeshStandardMaterial({ color: headColor, roughness: .7 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.32, .62, 4, 8), bodyMat);
  torso.position.y = 1.02; torso.rotation.x = hunch;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.26, 10, 8), headMat);
  head.position.y = 1.56 + Math.sin(hunch) * .2;
  g.add(head);
  const eyeMat = new THREE.MeshStandardMaterial({ color: eyeColor, emissive: eyeColor, emissiveIntensity: 1.6 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.035, 6, 6), eyeMat);
    eye.position.set(side * .1, 1.58 + Math.sin(hunch) * .2, .22);
    g.add(eye);
  }
  const limbGeo = new THREE.CapsuleGeometry(.09, .5, 4, 6);
  const limbs = {};
  for (const [key, x, y] of [['armL', -.42, 1.12], ['armR', .42, 1.12], ['legL', -.16, .42], ['legR', .16, .42]]) {
    const m = new THREE.Mesh(limbGeo, bodyMat);
    m.position.set(x, y, 0);
    g.add(m); limbs[key] = m;
  }
  g.userData.limbs = limbs;
  const holdPoint = new THREE.Group(); holdPoint.position.set(.5, 1.1, .2); g.add(holdPoint);
  g.userData.holdPoint = holdPoint;
  return g;
}

function weaponMesh(type) {
  const meta = ITEM_META[type];
  if (!meta) return null;
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: meta.color, metalness: .6, roughness: .35, emissive: meta.color, emissiveIntensity: .25 });
  if (type === 'pistola') g.add(new THREE.Mesh(new THREE.BoxGeometry(.08, .12, .32), mat));
  else g.add(new THREE.Mesh(new THREE.BoxGeometry(.05, .62, .05), mat));
  return g;
}

const playerMeshes = new Map();
const zombieMeshes = new Map();
const lootMeshes = new Map();

function playerVisual(name, isSelf) {
  const g = humanoid({ bodyColor: 0x3f5a46, headColor: 0xd8b48a, eyeColor: 0xffffff, hunch: 0 });
  if (!isSelf) {
    const tag = makeLabelSprite(name, '#eaf3ec', 20);
    tag.position.y = 2.15; g.add(tag);
    const hpBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x1c2420, transparent: true, opacity: .7 }));
    hpBg.scale.set(1, .12, 1); hpBg.position.y = 1.92; g.add(hpBg);
  }
  return g;
}
function zombieVisual() {
  return humanoid({ bodyColor: 0x4a5a3c, headColor: 0x5a6b48, eyeColor: 0xff3b2e, hunch: .35 });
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
  const mat = new THREE.MeshStandardMaterial({ color: meta.color, emissive: meta.color, emissiveIntensity: .7, roughness: .4 });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(.3, 0), mat));
  const label = makeLabelSprite(meta.label, '#' + meta.color.toString(16).padStart(6, '0'), 16);
  label.position.y = .7; g.add(label);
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
