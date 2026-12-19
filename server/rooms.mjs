// Phòng chơi "Phoenix 2.5D": bắn súng góc nhìn trên cao (twin-stick),
// máy chủ giữ quyền quyết định về vị trí, phát đạn và sát thương.

export const ARENA_HALF = 42;
export const OBSTACLES = [
  { x: -14, z: 8, w: 6, d: 6 },
  { x: 14, z: -8, w: 6, d: 6 },
  { x: 0, z: 0, w: 5, d: 5 },
  { x: -22, z: -18, w: 8, d: 4 },
  { x: 22, z: 18, w: 8, d: 4 },
  { x: -10, z: -24, w: 4, d: 8 },
  { x: 10, z: 24, w: 4, d: 8 },
];

const SPAWNS = [
  [-36, -36], [36, 36], [-36, 36], [36, -36], [0, -38], [0, 38], [-38, 0], [38, 0],
];

const MAX_HP = 100;
const DAMAGE = 20;
const SHOOT_RANGE = 55;
const HIT_RADIUS = 1.6; // khoảng cách vuông góc tối đa từ tâm người chơi tới tia bắn để tính trúng
const SHOOT_COOLDOWN = 140; // ms, chống bắn liên thanh gian lận
const POSE_MAX_STEP = 14; // chống dạy vị trí (1 lần gửi không được nhảy quá xa)
const RESPAWN_DELAY = 2200;

function randSpawn() {
  const [x, z] = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
  return { x, z };
}

function dist2(ax, az, bx, bz) {
  const dx = ax - bx, dz = az - bz;
  return dx * dx + dz * dz;
}

export class Room {
  constructor(hub) {
    this.hub = hub;
    this.members = new Map(); // ws -> member
    this.nextId = 1;
  }

  join(ws) {
    const id = "p" + this.nextId++;
    const spawn = randSpawn();
    const member = {
      id, name: "Khách",
      x: spawn.x, z: spawn.z, facing: 0,
      hp: MAX_HP, alive: true, respawnAt: 0,
      kills: 0, deaths: 0,
      lastShotAt: 0,
    };
    this.members.set(ws, member);
    ws.send(JSON.stringify({ t: "welcome", id, arenaHalf: ARENA_HALF, obstacles: OBSTACLES, you: this._publicOf(member) }));
    this._sendRoster(ws);
    this.broadcast({ t: "join", player: this._publicOf(member) }, ws);
    return member;
  }

  leave(ws) {
    const member = this.members.get(ws);
    if (!member) return;
    this.members.delete(ws);
    this.broadcast({ t: "leave", id: member.id });
  }

  _publicOf(m) {
    return { id: m.id, name: m.name, x: m.x, z: m.z, facing: m.facing, hp: m.hp, alive: m.alive, kills: m.kills, deaths: m.deaths };
  }

  _sendRoster(ws) {
    const list = [...this.members.values()].map((m) => this._publicOf(m));
    ws.send(JSON.stringify({ t: "roster", list }));
  }

  handle(ws, msg, now) {
    const member = this.members.get(ws);
    if (!member) return;

    if (msg.t === "name") {
      if (typeof msg.name === "string") member.name = msg.name.slice(0, 16) || member.name;
      return;
    }

    if (msg.t === "pose") {
      if (!member.alive) return;
      const x = Number(msg.x), z = Number(msg.z), facing = Number(msg.facing);
      if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(facing)) return;
      if (dist2(x, z, member.x, member.z) > POSE_MAX_STEP * POSE_MAX_STEP) return;
      member.x = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, x));
      member.z = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, z));
      member.facing = facing;
      this.broadcast({ t: "pose", id: member.id, x: member.x, z: member.z, facing }, ws);
      return;
    }

    if (msg.t === "shoot") {
      if (!member.alive) return;
      if (now - member.lastShotAt < SHOOT_COOLDOWN) return;
      const dx = Number(msg.dx), dz = Number(msg.dz);
      if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
      const len = Math.hypot(dx, dz) || 1;
      const ndx = dx / len, ndz = dz / len;
      member.lastShotAt = now;

      this.broadcast({ t: "shot", id: member.id, dx: ndx, dz: ndz });

      // Tìm người chơi khác gần tia bắn nhất (hitscan đơn giản trên mặt phẳng XZ)
      let best = null, bestT = Infinity;
      for (const other of this.members.values()) {
        if (other === member || !other.alive) continue;
        const rx = other.x - member.x, rz = other.z - member.z;
        const proj = rx * ndx + rz * ndz; // khoảng cách dọc theo tia bắn
        if (proj < 0 || proj > SHOOT_RANGE) continue;
        const perpX = rx - ndx * proj, perpZ = rz - ndz * proj;
        const perpDist = Math.hypot(perpX, perpZ);
        if (perpDist <= HIT_RADIUS && proj < bestT) {
          bestT = proj;
          best = other;
        }
      }

      if (best) {
        best.hp -= DAMAGE;
        this.broadcast({ t: "hit", id: best.id, hp: Math.max(0, best.hp), by: member.id });
        if (best.hp <= 0) {
          best.alive = false;
          best.deaths += 1;
          member.kills += 1;
          best.respawnAt = now + RESPAWN_DELAY;
          this.broadcast({ t: "kill", id: best.id, by: member.id, killerKills: member.kills, victimDeaths: best.deaths });
        }
      }
    }
  }

  tick(dt, now) {
    for (const member of this.members.values()) {
      if (!member.alive && member.respawnAt && now >= member.respawnAt) {
        const spawn = randSpawn();
        member.x = spawn.x;
        member.z = spawn.z;
        member.hp = MAX_HP;
        member.alive = true;
        member.respawnAt = 0;
        this.broadcast({ t: "respawn", id: member.id, x: member.x, z: member.z, hp: member.hp });
      }
    }
  }

  broadcast(msg, except) {
    const raw = JSON.stringify(msg);
    for (const ws of this.members.keys()) {
      if (ws === except) continue;
      if (ws.readyState === 1) ws.send(raw);
    }
  }
}

export class Hub {
  constructor(clock) {
    this.clock = clock || (() => Date.now());
    this.room = new Room(this);
  }

  join(ws) {
    this.room.join(ws);
  }

  leave(ws) {
    this.room.leave(ws);
  }

  receive(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    this.room.handle(ws, msg, this.clock());
  }

  tick(dt) {
    this.room.tick(dt, this.clock());
  }
}
