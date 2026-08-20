const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();
const instruments = [
  { name: 'Guitarra', damage: 24, speed: 1.05, range: 420, color: '#ffd166' },
  { name: 'Baixo', damage: 38, speed: 0.78, range: 360, color: '#7bdff2' },
  { name: 'Bateria', damage: 18, speed: 1.55, range: 220, color: '#f7a8b8' },
  { name: 'Piano', damage: 32, speed: 0.92, range: 500, color: '#cdb4db' },
  { name: 'Harmônica', damage: 15, speed: 1.85, range: 460, color: '#90be6d' }
];

function roomState(room) {
  return {
    wave: room.wave,
    instrument: room.instrument,
    players: Object.values(room.players).map(p => ({
      id: p.id,
      name: p.name,
      hp: p.hp,
      maxHp: p.maxHp,
      xp: p.xp,
      level: p.level,
      stats: p.stats,
      score: p.score
    }))
  };
}

function createRoom(code) {
  return {
    code,
    wave: 1,
    instrument: instruments[0],
    players: {},
    zombies: new Map(),
    nextZombieId: 1,
    alive: false,
    lastTick: Date.now(),
    waveTimer: null
  };
}

function chooseInstrument(room) {
  room.instrument = instruments[Math.floor(Math.random() * instruments.length)];
}

function spawnWave(room) {
  room.zombies.clear();
  chooseInstrument(room);
  const count = Math.min(5 + room.wave * 2, 42);
  for (let i = 0; i < count; i++) {
    const side = Math.random() > 0.5 ? 1 : -1;
    const x = side === 1 ? 1040 + Math.random() * 180 : -40 - Math.random() * 180;
    const y = 90 + Math.random() * 420;
    const hp = 45 + room.wave * 14;
    const id = room.nextZombieId++;
    room.zombies.set(id, {
      id,
      x, y,
      hp,
      maxHp: hp,
      speed: 0.38 + Math.random() * 0.22 + room.wave * 0.015,
      targetId: null,
      hitFlash: 0
    });
  }
  room.alive = true;
  io.to(room.code).emit('wave', {
    wave: room.wave,
    instrument: room.instrument,
    count
  });
}

function reward(room, player, amount) {
  if (!player) return;
  player.xp += amount;
  const needed = player.level * 120;
  while (player.xp >= needed) {
    player.xp -= needed;
    player.level += 1;
    player.stats.damage += 5;
    player.stats.speed += 0.06;
    player.stats.maxHp += 15;
    player.hp = player.stats.maxHp;
    player.maxHp = player.stats.maxHp;
    io.to(player.id).emit('levelUp', { level: player.level, stats: player.stats });
    if (player.level * 120 > player.xp) break;
  }
}

io.on('connection', socket => {
  socket.on('joinRoom', ({ code, name }) => {
    code = String(code || '1234').toUpperCase().slice(0, 8);
    if (!rooms.has(code)) rooms.set(code, createRoom(code));
    const room = rooms.get(code);
    if (Object.keys(room.players).length >= 2) {
      socket.emit('joinError', 'A sala já tem 2 jogadores.');
      return;
    }

    const slot = Object.keys(room.players).length === 0 ? 'Paul McCartney' : 'John Lennon';
    const player = {
      id: socket.id,
      name: slot,
      hp: 100,
      maxHp: 100,
      xp: 0,
      level: 1,
      score: 0,
      x: slot === 'Paul McCartney' ? 300 : 760,
      y: 340,
      stats: { damage: 10, speed: 1.0, maxHp: 100 },
      lastShot: 0
    };
    room.players[socket.id] = player;
    socket.join(code);
    socket.data.room = code;
    socket.emit('joined', { player: slot, room: code });
    io.to(code).emit('state', roomState(room));

    if (Object.keys(room.players).length === 1) {
      spawnWave(room);
    }
  });

  socket.on('move', ({ dx, dy }) => {
    const room = rooms.get(socket.data.room);
    const p = room?.players[socket.id];
    if (!p) return;
    const len = Math.hypot(dx, dy) || 1;
    p.x = Math.max(80, Math.min(1000, p.x + (dx / len) * 8 * p.stats.speed));
    p.y = Math.max(80, Math.min(520, p.y + (dy / len) * 8 * p.stats.speed));
    socket.emit('playerPos', { x: p.x, y: p.y });
  });

  socket.on('shoot', ({ tx, ty }) => {
    const room = rooms.get(socket.data.room);
    const p = room?.players[socket.id];
    if (!room || !p || !room.instrument) return;
    const now = Date.now();
    const cooldown = 500 / room.instrument.speed;
    if (now - p.lastShot < cooldown) return;
    p.lastShot = now;

    let closest = null;
    let closestD = Infinity;
    for (const z of room.zombies.values()) {
      const d = Math.hypot(z.x - p.x, z.y - p.y);
      if (d < closestD && d <= room.instrument.range) {
        closestD = d;
        closest = z;
      }
    }
    if (closest) {
      const damage = room.instrument.damage + p.stats.damage;
      closest.hp -= damage;
      closest.hitFlash = 1;
      if (closest.hp <= 0) {
        room.zombies.delete(closest.id);
        p.score += 100;
        reward(room, p, 45 + room.wave * 4);
        socket.emit('hit', { id: closest.id, damage, killed: true });
      } else {
        socket.emit('hit', { id: closest.id, damage, killed: false });
      }
    }
  });

  socket.on('disconnect', () => {
    const code = socket.data.room;
    const room = code ? rooms.get(code) : null;
    if (!room) return;
    delete room.players[socket.id];
    io.to(code).emit('state', roomState(room));
    if (Object.keys(room.players).length === 0) rooms.delete(code);
  });
});

setInterval(() => {
  for (const room of rooms.values()) {
    if (!room.alive) continue;
    const players = Object.values(room.players);
    if (!players.length) continue;

    for (const z of room.zombies.values()) {
      let target = players[0];
      let best = Infinity;
      for (const p of players) {
        const d = Math.hypot(p.x - z.x, p.y - z.y);
        if (d < best) { best = d; target = p; }
      }
      const dx = target.x - z.x;
      const dy = target.y - z.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > 34) {
        z.x += (dx / d) * z.speed * 4;
        z.y += (dy / d) * z.speed * 4;
      } else {
        target.hp -= 0.55;
      }
    }

    const allDead = players.every(p => p.hp <= 0);
    if (allDead) {
      room.alive = false;
      io.to(room.code).emit('gameOver', { wave: room.wave });
      setTimeout(() => {
        if (!rooms.has(room.code)) return;
        room.wave = 1;
        for (const p of Object.values(room.players)) {
          p.hp = p.maxHp = 100;
          p.level = 1;
          p.xp = 0;
          p.score = 0;
          p.stats = { damage: 10, speed: 1.0, maxHp: 100 };
        }
        spawnWave(room);
      }, 2500);
    } else if (room.zombies.size === 0) {
      room.alive = false;
      room.wave += 1;
      for (const p of players) {
        p.hp = Math.min(p.maxHp, p.hp + 25);
        reward(room, p, 80 + room.wave * 10);
      }
      setTimeout(() => {
        if (rooms.has(room.code)) spawnWave(room);
      }, 1200);
    }

    const payload = {
      wave: room.wave,
      instrument: room.instrument,
      players: players.map(p => ({ id: p.id, name: p.name, x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, xp: p.xp, level: p.level, score: p.score, stats: p.stats })),
      zombies: [...room.zombies.values()].map(z => ({ id: z.id, x: z.x, y: z.y, hp: z.hp, maxHp: z.maxHp, hitFlash: z.hitFlash }))
    };
    for (const z of room.zombies.values()) z.hitFlash = 0;
    io.to(room.code).emit('world', payload);
  }
}, 50);

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

server.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});
