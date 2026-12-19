// Zumbizin — mundo autoritativo de uma partida de battle royale com zumbis.
// O servidor é a única fonte de verdade: ele move zumbis, aplica dano, encolhe a
// zona seguvra e decide quem ganha. O cliente só manda intenção (pra onde andar,
// pra onde olhar, se está atacando) e desenha o que o servidor manda de volta.

export const MAP_SIZE = 750; // metade do lado do mapa (mapa vai de -750 a +750 = 1,5km x 1,5km)
export const TICK_HZ = 15;

const PLAYER_SPEED = 6.2;
const PLAYER_MAX_HP = 100;
const PLAYER_RADIUS = 0.5;
const PICKUP_RADIUS = 1.6;
const MAX_INVENTORY = 5;

// mapa ~11.6x maior em área — sobe loot/zumbis um pouco (não na mesma proporção: zumbi demais
// numa partida de teste sozinho vira morte instantânea; isso recebe o ajuste fino de verdade na
// etapa 5 do roadmap, quando testarmos com várias "pessoas" de verdade e 30 no lobby)
const ZOMBIE_MAX = 70;
const ZOMBIE_SPEED = 2.6;
const ZOMBIE_CHASE_SPEED = 4.0;
const ZOMBIE_SIGHT = 16;
const ZOMBIE_ATTACK_RANGE = 1.5;
const ZOMBIE_ATTACK_COOLDOWN = 1.1;
const ZOMBIE_MAX_HP = 60;
const ZOMBIE_DAMAGE = 9;
const ZOMBIE_RESPAWN_EVERY = 9; // segundos entre tentativas de repor zumbis mortos

export const ITEMS = {
  machado: { name: 'Machado', kind: 'melee', damage: 32, range: 2.1, cooldown: .62 },
  taco: { name: 'Taco de beisebol', kind: 'melee', damage: 20, range: 2.0, cooldown: .42 },
  faca: { name: 'Faca', kind: 'melee', damage: 14, range: 1.6, cooldown: .3 },
  pistola: { name: 'Pistola', kind: 'ranged', damage: 24, range: 26, cooldown: .5, ammoPerLoot: 8 },
  kit: { name: 'Kit médico', kind: 'heal', heal: 45 },
};
const LOOT_WEIGHTS = [['machado', 3], ['taco', 4], ['faca', 5], ['pistola', 3], ['kit', 5]];

// mapa 1,5km x 1,5km (antes era 440m x 440m) — tempo de partida maior pra combinar com a
// distância a pé (velocidade do jogador não mudou, então cruzar o mapa agora demora bem mais)
const ZONE_STAGES = [ // [segundosDesdeInicio, raio] — a interpolação começa JÁ no primeiro trecho,
  // então pra ter um platô real no raio cheio no começo da partida (pra dar tempo de explorar/
  // saquear num mapa de 1,5km) preciso de dois pontos iguais no início, não só um
  [0, MAP_SIZE], [75, MAP_SIZE], [170, 520], [290, 360], [410, 230], [530, 130], [630, 60], [720, 0],
];
const ZONE_TICK_DAMAGE = 4; // por segundo, fora da zona

// pontos de interesse: nome, centro, raio, tipo de bioma — o cliente usa "type" pra escolher
// qual kit de construção/decoração desenhar ali (cidade, mercado, farmácia, shopping, bosque,
// deserto); o servidor usa x/z/r igual antes, pra spawn de jogador/zumbi/loot.
const POIS = [
  { name: 'Posto Avançado', x: 0, z: 0, r: 60, type: 'city' },
  { name: 'Shopping Center Abandonado', x: 60, z: -50, r: 150, type: 'mall' },
  { name: 'Centro Urbano', x: 180, z: 220, r: 170, type: 'city' },
  { name: 'Mercado Popular', x: -380, z: 220, r: 95, type: 'market' },
  { name: 'Mercadinho da Vila', x: 300, z: -380, r: 90, type: 'market' },
  { name: 'Farmácia Central', x: -60, z: 420, r: 75, type: 'pharmacy' },
  { name: 'Farmácia da Esquina', x: 480, z: 70, r: 70, type: 'pharmacy' },
  // raio da zona começa em MAP_SIZE (750) — centro+raio de cada POI tem que caber dentro disso
  // com uma margem, senão parte do bioma fica sempre fora da zona jogável desde o início
  { name: 'Bosque Norte', x: -350, z: 340, r: 210, type: 'forest' },
  { name: 'Bosque Sul', x: -350, z: -340, r: 210, type: 'forest' },
  { name: 'Deserto Leste', x: 360, z: 345, r: 190, type: 'desert' },
  { name: 'Deserto Sul', x: 360, z: -345, r: 190, type: 'desert' },
];

const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
const clampToMap = v => Math.max(-MAP_SIZE + 2, Math.min(MAP_SIZE - 2, v));
const uid = (() => { let n = 1; return (p) => `${p}${n++}`; })();

function weightedLoot() {
  const total = LOOT_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [key, w] of LOOT_WEIGHTS) { if ((r -= w) <= 0) return key; }
  return LOOT_WEIGHTS[0][0];
}

function zoneRadiusAt(t) {
  for (let i = ZONE_STAGES.length - 1; i >= 0; i--) {
    const [t0, r0] = ZONE_STAGES[i];
    const next = ZONE_STAGES[i + 1];
    if (t >= t0) {
      if (!next) return r0;
      const [t1, r1] = next;
      if (t >= t1) continue;
      const f = (t - t0) / (t1 - t0);
      return r0 + (r1 - r0) * f;
    }
  }
  return MAP_SIZE;
}

export class World {
  constructor() {
    this.players = new Map();   // id -> player
    this.zombies = new Map();   // id -> zombie
    this.loot = new Map();      // id -> {id,type,x,z}
    this.startedAt = Date.now();
    this.matchTime = 0;
    this.ended = false;
    this.winner = null;
    this.endedAt = 0;
    this.nextZombieRespawn = ZOMBIE_RESPAWN_EVERY;
    this.seedLoot(220);
    this.seedZombies(ZOMBIE_MAX);
  }

  spawnPoint() {
    const poi = POIS[Math.floor(Math.random() * POIS.length)];
    const a = Math.random() * Math.PI * 2, r = Math.random() * poi.r;
    return { x: clampToMap(poi.x + Math.cos(a) * r), z: clampToMap(poi.z + Math.sin(a) * r) };
  }

  // um jogador entrando não pode cair em cima de um zumbi já ativo — tenta alguns
  // pontos e fica com o que estiver mais longe de qualquer zumbi
  safeSpawnPoint() {
    let best = null, bestD = -1;
    for (let i = 0; i < 12; i++) {
      const p = this.spawnPoint();
      let nearest = Infinity;
      for (const z of this.zombies.values()) nearest = Math.min(nearest, dist2(p.x, p.z, z.x, z.z));
      if (nearest > 10 * 10) return p; // já está longe o suficiente, nem precisa continuar
      if (nearest > bestD) { bestD = nearest; best = p; }
    }
    return best || this.spawnPoint();
  }

  seedLoot(n) {
    for (let i = 0; i < n; i++) {
      const { x, z } = this.spawnPoint();
      const id = uid('loot');
      this.loot.set(id, { id, type: weightedLoot(), x, z });
    }
  }

  seedZombies(n) {
    for (let i = 0; i < n; i++) this.spawnZombie();
  }

  spawnZombie() {
    const { x, z } = this.spawnPoint();
    const id = uid('z');
    this.zombies.set(id, { id, x, z, hp: ZOMBIE_MAX_HP, state: 'wander', target: null, attackAt: 0, wanderAngle: Math.random() * Math.PI * 2, wanderUntil: 0 });
  }

  addPlayer(id, name) {
    const { x, z } = this.safeSpawnPoint();
    const p = {
      id, name: (name || 'Sobrevivente').slice(0, 18), x, z, angle: 0,
      hp: PLAYER_MAX_HP, alive: true, kills: 0,
      inventory: [], equipped: -1, ammo: {}, attackAt: 0, lastInput: Date.now(),
      input: { mx: 0, mz: 0, angle: 0, attack: false, use: -1 },
    };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id) { this.players.delete(id); }

  setInput(id, input) {
    const p = this.players.get(id);
    if (!p || !p.alive) return;
    p.lastInput = Date.now();
    p.input.mx = clampDir(input?.mx);
    p.input.mz = clampDir(input?.mz);
    if (typeof input?.angle === 'number' && isFinite(input.angle)) p.angle = input.angle;
    p.input.attack = !!input?.attack;
    if (typeof input?.use === 'number') p.input.use = input.use;
  }

  pickup(playerId, lootId) {
    const p = this.players.get(playerId); const item = this.loot.get(lootId);
    if (!p || !p.alive || !item) return;
    if (dist2(p.x, p.z, item.x, item.z) > PICKUP_RADIUS * PICKUP_RADIUS) return;
    if (item.type === 'pistola-municao') { p.ammo.pistola = (p.ammo.pistola || 0) + 6; this.loot.delete(lootId); return; }
    if (p.inventory.length >= MAX_INVENTORY) return;
    p.inventory.push(item.type);
    if (item.type === 'pistola') p.ammo.pistola = (p.ammo.pistola || 0) + ITEMS.pistola.ammoPerLoot;
    if (p.equipped < 0) p.equipped = p.inventory.length - 1;
    this.loot.delete(lootId);
  }

  dropAllLoot(p) {
    for (const type of p.inventory) {
      const id = uid('loot');
      this.loot.set(id, { id, type, x: p.x + rand(-1.2, 1.2), z: p.z + rand(-1.2, 1.2) });
    }
    p.inventory = []; p.equipped = -1;
  }

  tick(dt) {
    if (this.ended) return;
    this.matchTime += dt;
    const zoneR = zoneRadiusAt(this.matchTime);
    this.zoneRadius = zoneR;

    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const mx = p.input.mx, mz = p.input.mz;
      const len = Math.hypot(mx, mz) || 1;
      if (mx || mz) {
        p.x = clampToMap(p.x + (mx / len) * PLAYER_SPEED * dt);
        p.z = clampToMap(p.z + (mz / len) * PLAYER_SPEED * dt);
      }
      if (dist2(p.x, p.z, 0, 0) > zoneR * zoneR) this.damagePlayer(p, ZONE_TICK_DAMAGE * dt, null);
      if (p.input.use >= 0) {
        this.useItem(p, p.input.use);
        p.input.use = -1;
      }
      if (p.input.attack) this.playerAttack(p);
    }

    for (const z of this.zombies.values()) this.tickZombie(z, dt, zoneR);

    this.nextZombieRespawn -= dt;
    if (this.nextZombieRespawn <= 0) {
      this.nextZombieRespawn = ZOMBIE_RESPAWN_EVERY;
      if (this.zombies.size < ZOMBIE_MAX) this.spawnZombie();
    }

    this.checkEndOfMatch();
  }

  useItem(p, invIndex) {
    const type = p.inventory[invIndex];
    const def = ITEMS[type];
    if (!def) return;
    if (def.kind === 'heal') {
      p.hp = Math.min(PLAYER_MAX_HP, p.hp + def.heal);
      p.inventory.splice(invIndex, 1);
      if (p.equipped === invIndex) p.equipped = p.inventory.length ? 0 : -1;
      else if (p.equipped > invIndex) p.equipped--;
    } else {
      p.equipped = invIndex;
    }
  }

  playerAttack(p) {
    const type = p.inventory[p.equipped];
    const def = ITEMS[type];
    const now = this.matchTime;
    if (!def || def.kind === 'heal') return;
    if (now < p.attackAt) return;
    if (def.kind === 'ranged' && (p.ammo[type] || 0) <= 0) return;
    p.attackAt = now + def.cooldown;
    if (def.kind === 'ranged') p.ammo[type]--;
    const range2 = def.range * def.range;
    let bestTarget = null, bestD = Infinity;
    for (const z of this.zombies.values()) {
      const d = dist2(p.x, p.z, z.x, z.z);
      if (d <= range2 && inFrontCone(p, z.x, z.z, def.kind === 'ranged' ? 0.5 : 0.9) && d < bestD) { bestD = d; bestTarget = { kind: 'zombie', ref: z }; }
    }
    for (const other of this.players.values()) {
      if (other.id === p.id || !other.alive) continue;
      const d = dist2(p.x, p.z, other.x, other.z);
      if (d <= range2 && inFrontCone(p, other.x, other.z, def.kind === 'ranged' ? 0.5 : 0.9) && d < bestD) { bestD = d; bestTarget = { kind: 'player', ref: other }; }
    }
    if (!bestTarget) return;
    if (bestTarget.kind === 'zombie') {
      const z = bestTarget.ref; z.hp -= def.damage;
      if (z.hp <= 0) { this.zombies.delete(z.id); this.maybeDropFromZombie(z); }
    } else {
      this.damagePlayer(bestTarget.ref, def.damage, p);
    }
  }

  maybeDropFromZombie(z) {
    if (Math.random() < 0.35) {
      const id = uid('loot');
      this.loot.set(id, { id, type: weightedLoot(), x: z.x, z: z.z });
    }
  }

  damagePlayer(p, amount, byId) {
    if (!p.alive) return;
    p.hp -= amount;
    if (p.hp <= 0) {
      p.hp = 0; p.alive = false; p.deadAt = this.matchTime;
      if (byId && byId.id !== p.id) byId.kills++;
      this.dropAllLoot(p);
    }
  }

  tickZombie(z, dt, zoneR) {
    const now = this.matchTime;
    let nearest = null, nearestD = Infinity;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const d = dist2(z.x, z.z, p.x, p.z);
      if (d < nearestD) { nearestD = d; nearest = p; }
    }
    const sees = nearest && nearestD <= ZOMBIE_SIGHT * ZOMBIE_SIGHT;
    if (sees) {
      z.state = 'chase'; z.target = nearest.id;
      const d = Math.sqrt(nearestD) || 1;
      if (d > ZOMBIE_ATTACK_RANGE) {
        z.x = clampToMap(z.x + ((nearest.x - z.x) / d) * ZOMBIE_CHASE_SPEED * dt);
        z.z = clampToMap(z.z + ((nearest.z - z.z) / d) * ZOMBIE_CHASE_SPEED * dt);
      } else if (now >= z.attackAt) {
        z.attackAt = now + ZOMBIE_ATTACK_COOLDOWN;
        this.damagePlayer(nearest, ZOMBIE_DAMAGE, null);
      }
    } else {
      z.state = 'wander'; z.target = null;
      if (now >= z.wanderUntil) { z.wanderAngle = Math.random() * Math.PI * 2; z.wanderUntil = now + rand(1.5, 4); }
      z.x = clampToMap(z.x + Math.cos(z.wanderAngle) * ZOMBIE_SPEED * .35 * dt);
      z.z = clampToMap(z.z + Math.sin(z.wanderAngle) * ZOMBIE_SPEED * .35 * dt);
    }
    // a zona também corrói zumbis que ficam muito tempo fora dela, pra não acumular no canto do mapa
    if (dist2(z.x, z.z, 0, 0) > (zoneR + 20) * (zoneR + 20)) z.hp -= ZONE_TICK_DAMAGE * dt;
    if (z.hp <= 0) this.zombies.delete(z.id);
  }

  checkEndOfMatch() {
    const alive = [...this.players.values()].filter(p => p.alive);
    const someoneJoined = this.players.size > 0;
    if (!someoneJoined) return;
    if (this.players.size > 1 && alive.length <= 1 && !this.ended) {
      this.ended = true; this.endedAt = this.matchTime;
      this.winner = alive[0] ? { id: alive[0].id, name: alive[0].name } : null;
    } else if (this.players.size === 1 && alive.length === 0 && !this.ended) {
      this.ended = true; this.endedAt = this.matchTime; this.winner = null;
    } else if (this.matchTime > ZONE_STAGES[ZONE_STAGES.length - 1][0] + 20 && !this.ended) {
      this.ended = true; this.endedAt = this.matchTime;
      this.winner = alive[0] ? { id: alive[0].id, name: alive[0].name } : null;
    }
  }

  snapshot() {
    return {
      t: Math.round(this.matchTime),
      zoneRadius: Math.round(this.zoneRadius || MAP_SIZE),
      ended: this.ended, winner: this.winner,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, x: round2(p.x), z: round2(p.z), angle: round2(p.angle),
        hp: Math.round(p.hp), alive: p.alive, kills: p.kills,
        equippedItem: p.inventory[p.equipped] || null,
        inventory: p.inventory, ammo: p.ammo,
      })),
      zombies: [...this.zombies.values()].map(z => ({ id: z.id, x: round2(z.x), z: round2(z.z), hp: z.hp, state: z.state })),
      loot: [...this.loot.values()].map(l => ({ id: l.id, type: l.type, x: round2(l.x), z: round2(l.z) })),
    };
  }
}

function clampDir(v) { v = Number(v) || 0; return Math.max(-1, Math.min(1, v)); }
function round2(v) { return Math.round(v * 100) / 100; }
function inFrontCone(p, tx, tz, minDot) {
  const dx = tx - p.x, dz = tz - p.z, len = Math.hypot(dx, dz) || 1;
  const fx = Math.sin(p.angle), fz = Math.cos(p.angle); // ângulo 0 = olhando +Z
  const dot = (dx / len) * fx + (dz / len) * fz;
  return dot >= minDot;
}

export { POIS };
