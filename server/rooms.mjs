// Phòng chơi "Phoenix 2.5D": bắn súng góc nhìn trên cao (twin-stick),
// máy chủ giữ quyền quyết định về vị trí, phát đạn, sát thương, quái vật.
import { WEAPONS, DEFAULT_WEAPON, isValidWeapon } from "./weapons.mjs";

export const ARENA_HALF = 42;
export const OBSTACLES = [
  // Khối lớn giữa đấu trường — boongke trung tâm, nơi giao tranh chính
  { x: 0, z: 0, w: 9, d: 9, kind: "bunker" },
  // 4 khối vuông quanh boongke trung tâm — nơi núp gần
  { x: -14, z: 8, w: 6, d: 6, kind: "crate" },
  { x: 14, z: -8, w: 6, d: 6, kind: "crate" },
  { x: -14, z: -8, w: 6, d: 6, kind: "crate" },
  { x: 14, z: 8, w: 6, d: 6, kind: "crate" },
  // Tường dài hẹp — che chắn khi băng qua khoảng trống
  { x: -22, z: -18, w: 10, d: 3, kind: "wall" },
  { x: 22, z: 18, w: 10, d: 3, kind: "wall" },
  { x: -10, z: -28, w: 3, d: 10, kind: "wall" },
  { x: 10, z: 28, w: 3, d: 10, kind: "wall" },
  // Khối nhỏ rải rác gần biên — chỗ núp lẻ, không bịt kín đường đi
  { x: -30, z: 6, w: 4, d: 4, kind: "crate" },
  { x: 30, z: -6, w: 4, d: 4, kind: "crate" },
  { x: 6, z: -30, w: 4, d: 4, kind: "crate" },
  { x: -6, z: 30, w: 4, d: 4, kind: "crate" },
  // 2 boongke phụ lệch về 2 góc còn lại, tạo thêm đường vòng
  { x: -26, z: -26, w: 7, d: 7, kind: "bunker" },
  { x: 26, z: 26, w: 7, d: 7, kind: "bunker" },
];

const SPAWNS = [
  [-36, -36], [36, 36], [-36, 36], [36, -36], [0, -38], [0, 38], [-38, 0], [38, 0],
];

// Đội Xanh-Đỏ: xuất phát ở 2 phía đối diện nhau của đấu trường
const TEAM_SPAWNS = {
  red: [[-36, -36], [36, -36], [0, -38], [-20, -30], [20, -30]],
  blue: [[-36, 36], [36, 36], [0, 38], [-20, 30], [20, 30]],
};

const MAX_HP = 100;
const POSE_MAX_STEP = 14;       // chống dạy vị trí (1 lần gửi không được nhảy quá xa)
const RESPAWN_DELAY = 2200;
const MAX_PLAYERS_QUICK = 8;    // phòng chơi nhanh đầy thì tự tạo phòng mới

const ENEMY_BASE_HP = 40;
const ENEMY_HP_PER_WAVE = 6;
const ENEMY_BASE_SPEED = 2.1;
const ENEMY_SPEED_PER_WAVE = 0.12;
const ENEMY_BASE_COUNT = 3;
const ENEMY_COUNT_PER_WAVE = 2;
const ENEMY_CONTACT_RANGE = 1.3;
const ENEMY_CONTACT_DMG = 10;
const ENEMY_CONTACT_COOLDOWN = 900;
const WAVE_INTERMISSION = 6000;

function randSpawn(team) {
  const list = team ? TEAM_SPAWNS[team] : SPAWNS;
  const [x, z] = list[Math.floor(Math.random() * list.length)];
  return { x, z };
}

function dist2(ax, az, bx, bz) {
  const dx = ax - bx, dz = az - bz;
  return dx * dx + dz * dz;
}

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

const VALID_MODES = new Set(["pvp", "survival", "team"]);

export class Room {
  constructor(code, mode, hub) {
    this.code = code;
    this.mode = VALID_MODES.has(mode) ? mode : "pvp"; // "pvp" | "survival" | "team"
    this.hub = hub;
    this.members = new Map(); // ws -> member
    this.nextId = 1;

    // Chỉ dùng khi mode === "survival"
    this.wave = 0;
    this.waveState = "intermission"; // "intermission" | "active"
    this.nextWaveAt = this.hub.clock() + 2500;
    this.enemies = [];
    this.nextEnemyId = 1;
  }

  get playerCount() {
    return this.members.size;
  }

  _assignTeam() {
    let red = 0, blue = 0;
    for (const m of this.members.values()) { if (m.team === "red") red++; else if (m.team === "blue") blue++; }
    if (red === blue) return Math.random() < 0.5 ? "red" : "blue";
    return red < blue ? "red" : "blue";
  }

  join(ws, name) {
    const id = "p" + this.nextId++;
    const team = this.mode === "team" ? this._assignTeam() : null;
    const spawn = randSpawn(team);
    const member = {
      id, name: (name || "Khách").slice(0, 16) || "Khách",
      x: spawn.x, z: spawn.z, facing: 0,
      hp: MAX_HP, alive: true, respawnAt: 0,
      kills: 0, deaths: 0,
      weapon: DEFAULT_WEAPON,
      lastShotAt: 0,
      team,
    };
    this.members.set(ws, member);
    ws.send(JSON.stringify({
      t: "welcome", id, code: this.code, mode: this.mode,
      arenaHalf: ARENA_HALF, obstacles: OBSTACLES, weapons: WEAPONS,
      you: this._publicOf(member),
    }));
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
    return { id: m.id, name: m.name, x: m.x, z: m.z, facing: m.facing, hp: m.hp, alive: m.alive, kills: m.kills, deaths: m.deaths, weapon: m.weapon, team: m.team || null };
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

    if (msg.t === "weapon") {
      if (isValidWeapon(msg.id)) {
        member.weapon = msg.id;
        this.broadcast({ t: "weaponChange", id: member.id, weapon: member.weapon });
      }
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
      const weapon = WEAPONS[member.weapon] || WEAPONS[DEFAULT_WEAPON];
      if (now - member.lastShotAt < weapon.cooldown) return;
      const dx = Number(msg.dx), dz = Number(msg.dz);
      if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
      const len = Math.hypot(dx, dz) || 1;
      const ndx = dx / len, ndz = dz / len;
      member.lastShotAt = now;

      this.broadcast({ t: "shot", id: member.id, dx: ndx, dz: ndz, weapon: member.weapon });

      if (this.mode === "survival") this._resolveShootVsEnemies(member, ndx, ndz, weapon, now);
      else this._resolveShootVsPlayers(member, ndx, ndz, weapon, now);
    }
  }

  _resolveShootVsPlayers(member, ndx, ndz, weapon, now) {
    let best = null, bestT = Infinity;
    for (const other of this.members.values()) {
      if (other === member || !other.alive) continue;
      if (this.mode === "team" && other.team === member.team) continue; // cấm bắn đồng đội
      const rx = other.x - member.x, rz = other.z - member.z;
      const proj = rx * ndx + rz * ndz;
      if (proj < 0 || proj > weapon.range) continue;
      const perpDist = Math.hypot(rx - ndx * proj, rz - ndz * proj);
      if (perpDist <= weapon.hitRadius && proj < bestT) { bestT = proj; best = other; }
    }
    if (!best) return;
    best.hp -= weapon.dmg;
    this.broadcast({ t: "hit", id: best.id, hp: Math.max(0, best.hp), by: member.id });
    if (best.hp <= 0) {
      best.alive = false;
      best.deaths += 1;
      member.kills += 1;
      best.respawnAt = now + RESPAWN_DELAY;
      this.broadcast({ t: "kill", id: best.id, by: member.id, killerKills: member.kills, victimDeaths: best.deaths });
    }
  }

  _resolveShootVsEnemies(member, ndx, ndz, weapon, now) {
    let best = null, bestT = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const rx = e.x - member.x, rz = e.z - member.z;
      const proj = rx * ndx + rz * ndz;
      if (proj < 0 || proj > weapon.range) continue;
      const perpDist = Math.hypot(rx - ndx * proj, rz - ndz * proj);
      if (perpDist <= weapon.hitRadius && proj < bestT) { bestT = proj; best = e; }
    }
    if (!best) return;
    best.hp -= weapon.dmg;
    this.broadcast({ t: "enemyHit", id: best.id, hp: Math.max(0, best.hp), by: member.id });
    if (best.hp <= 0) {
      best.alive = false;
      member.kills += 1;
      this.broadcast({ t: "enemyDown", id: best.id, by: member.id, killerKills: member.kills });
    }
  }

  // ---------- Vòng đời phòng ----------
  tick(dt, now) {
    for (const member of this.members.values()) {
      if (!member.alive && member.respawnAt && now >= member.respawnAt) {
        const spawn = randSpawn(member.team);
        member.x = spawn.x;
        member.z = spawn.z;
        member.hp = MAX_HP;
        member.alive = true;
        member.respawnAt = 0;
        this.broadcast({ t: "respawn", id: member.id, x: member.x, z: member.z, hp: member.hp });
      }
    }

    if (this.mode === "survival") this._tickSurvival(dt, now);
  }

  _tickSurvival(dt, now) {
    if (this.members.size === 0) return;

    if (this.waveState === "intermission") {
      if (now >= this.nextWaveAt) this._spawnWave(now);
      return;
    }

    // Quái tự lần về phía người chơi gần nhất còn sống, chạm thì gây sát thương
    const alivePlayers = [...this.members.values()].filter((m) => m.alive);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      let nearest = null, best = Infinity;
      for (const p of alivePlayers) {
        const d = dist2(e.x, e.z, p.x, p.z);
        if (d < best) { best = d; nearest = p; }
      }
      if (!nearest) continue;
      const dx = nearest.x - e.x, dz = nearest.z - e.z;
      const len = Math.hypot(dx, dz) || 1;
      if (len > ENEMY_CONTACT_RANGE) {
        e.x += (dx / len) * e.speed * dt;
        e.z += (dz / len) * e.speed * dt;
      } else if (now - (e.lastHitAt || 0) > ENEMY_CONTACT_COOLDOWN) {
        e.lastHitAt = now;
        nearest.hp -= ENEMY_CONTACT_DMG;
        this.broadcast({ t: "hit", id: nearest.id, hp: Math.max(0, nearest.hp), by: null });
        if (nearest.hp <= 0) {
          nearest.alive = false;
          nearest.deaths += 1;
          nearest.respawnAt = now + RESPAWN_DELAY;
          this.broadcast({ t: "kill", id: nearest.id, by: null, killerKills: 0, victimDeaths: nearest.deaths });
        }
      }
    }

    this.broadcast({
      t: "enemies",
      list: this.enemies.filter((e) => e.alive).map((e) => ({ id: e.id, x: e.x, z: e.z, hp: e.hp })),
    });

    if (this.enemies.length > 0 && this.enemies.every((e) => !e.alive)) {
      this.waveState = "intermission";
      this.nextWaveAt = now + WAVE_INTERMISSION;
      this.broadcast({ t: "wave", wave: this.wave, state: "cleared", nextWaveIn: WAVE_INTERMISSION });
    }
  }

  _spawnWave(now) {
    this.wave += 1;
    const count = ENEMY_BASE_COUNT + (this.wave - 1) * ENEMY_COUNT_PER_WAVE;
    const hp = ENEMY_BASE_HP + (this.wave - 1) * ENEMY_HP_PER_WAVE;
    const speed = ENEMY_BASE_SPEED + (this.wave - 1) * ENEMY_SPEED_PER_WAVE;
    this.enemies = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      this.enemies.push({
        id: "e" + this.nextEnemyId++,
        x: Math.cos(angle) * (ARENA_HALF - 2),
        z: Math.sin(angle) * (ARENA_HALF - 2),
        hp, speed, alive: true, lastHitAt: 0,
      });
    }
    this.waveState = "active";
    this.broadcast({ t: "wave", wave: this.wave, state: "start", count });
    this.broadcast({ t: "enemies", list: this.enemies.map((e) => ({ id: e.id, x: e.x, z: e.z, hp: e.hp })) });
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
    this.rooms = new Map(); // code -> Room
    this.wsRoom = new Map(); // ws -> code
  }

  _findOpenQuickRoom() {
    for (const room of this.rooms.values()) {
      if (room.mode === "pvp" && room.playerCount < MAX_PLAYERS_QUICK && room.code.startsWith("Q")) return room;
    }
    return null;
  }

  createRoom(mode) {
    let code;
    do { code = makeCode(); } while (this.rooms.has(code));
    const room = new Room(code, mode, this);
    this.rooms.set(code, room);
    return room;
  }

  quickJoin(ws, name) {
    let room = this._findOpenQuickRoom();
    if (!room) {
      let code;
      do { code = "Q" + makeCode(); } while (this.rooms.has(code));
      room = new Room(code, "pvp", this);
      this.rooms.set(code, room);
    }
    this.wsRoom.set(ws, room.code);
    room.join(ws, name);
    return room;
  }

  joinByCode(ws, code, mode, name) {
    const normalized = String(code || "").toUpperCase().trim();
    let room = this.rooms.get(normalized);
    if (!room) {
      room = new Room(normalized || makeCode(), mode, this);
      this.rooms.set(room.code, room);
    }
    this.wsRoom.set(ws, room.code);
    room.join(ws, name);
    return room;
  }

  leave(ws) {
    const code = this.wsRoom.get(ws);
    if (!code) return;
    const room = this.rooms.get(code);
    if (room) {
      room.leave(ws);
      if (room.playerCount === 0) this.rooms.delete(code);
    }
    this.wsRoom.delete(ws);
  }

  receive(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.t === "quickJoin") { this.quickJoin(ws, msg.name); return; }
    if (msg.t === "createRoom") { this.joinByCode(ws, makeCode(), msg.mode, msg.name); return; }
    if (msg.t === "joinRoom") { this.joinByCode(ws, msg.code, msg.mode, msg.name); return; }

    const code = this.wsRoom.get(ws);
    const room = code && this.rooms.get(code);
    if (room) room.handle(ws, msg, this.clock());
  }

  tick(dt) {
    const now = this.clock();
    for (const room of this.rooms.values()) room.tick(dt, now);
  }
}
