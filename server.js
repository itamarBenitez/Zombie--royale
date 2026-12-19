import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { World, TICK_HZ, MAP_SIZE, POIS } from './lib/World.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3300;

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.json({ ok: true, players: world.players.size, zombies: world.zombies.size, t: Math.round(world.matchTime) }));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

let world = new World();
const RESET_DELAY_MS = 12000;
let resetTimer = null;

function scheduleResetIfEnded() {
  if (world.ended && !resetTimer) {
    resetTimer = setTimeout(() => {
      const keep = [...world.players.entries()];
      world = new World();
      for (const [id, old] of keep) world.addPlayer(id, old.name);
      resetTimer = null;
    }, RESET_DELAY_MS);
  }
}

io.on('connection', (socket) => {
  socket.on('join', (name) => {
    world.addPlayer(socket.id, name);
    socket.emit('welcome', { id: socket.id, mapSize: MAP_SIZE, pois: POIS });
  });
  socket.on('input', (input) => world.setInput(socket.id, input));
  socket.on('pickup', (lootId) => world.pickup(socket.id, lootId));
  socket.on('disconnect', () => world.removePlayer(socket.id));
});

const DT = 1 / TICK_HZ;
setInterval(() => {
  world.tick(DT);
  scheduleResetIfEnded();
  io.emit('state', world.snapshot());
}, 1000 * DT);

server.listen(PORT, () => console.log(`Zumbizin Online ouvindo na porta ${PORT}`));
