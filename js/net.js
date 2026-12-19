export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.code = null;
    this.mode = "pvp"; // "pvp" | "survival"
    this.players = new Map(); // id -> {id,name,x,z,facing,hp,alive,kills,deaths,weapon}
    this.enemies = new Map(); // id -> {id,x,z,hp}
    this.arenaHalf = 42;
    this.obstacles = [];
    this.weapons = {};
    this.wave = 0;
    this.waveState = "intermission";
    this.onReady = false;
    this.onShot = null;        // (id, dx, dz, weapon) => void
    this.onHit = null;         // (id, hp, byId) => void
    this.onKill = null;        // (id, byId, killerKills, victimDeaths) => void
    this.onRespawn = null;     // (id, x, z, hp) => void
    this.onJoin = null;        // (player) => void
    this.onLeave = null;       // (id) => void
    this.onWave = null;        // (wave, state, extra) => void
    this.onEnemyHit = null;    // (id, hp, byId) => void
    this.onEnemyDown = null;   // (id, byId) => void
  }

  _open() {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      this.ws = new WebSocket(`${proto}//${location.host}/ws`);
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", () => reject(new Error("Không kết nối được máy chủ")));
      this.ws.addEventListener("close", () => { this.onReady = false; });
    });
  }

  _waitWelcome() {
    return new Promise((resolve) => {
      this._welcomeResolve = resolve;
      this.ws.addEventListener("message", (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        this._handle(m);
      });
    });
  }

  async quickPlay(name) {
    await this._open();
    const p = this._waitWelcome();
    this.ws.send(JSON.stringify({ t: "quickJoin", name }));
    return p;
  }

  async createRoom(name, mode, mapId) {
    await this._open();
    const p = this._waitWelcome();
    this.ws.send(JSON.stringify({ t: "createRoom", name, mode, mapId }));
    return p;
  }

  async joinRoom(name, code, mode, mapId) {
    await this._open();
    const p = this._waitWelcome();
    this.ws.send(JSON.stringify({ t: "joinRoom", name, code, mode, mapId }));
    return p;
  }

  _handle(m) {
    switch (m.t) {
      case "welcome":
        this.id = m.id;
        this.code = m.code;
        this.mode = m.mode;
        this.mapId = m.mapId;
        this.mapName = m.mapName;
        this.arenaHalf = m.arenaHalf;
        this.obstacles = m.obstacles;
        this.weapons = m.weapons;
        this.me = m.you;
        this.onReady = true;
        if (this._welcomeResolve) { this._welcomeResolve(); this._welcomeResolve = null; }
        break;
      case "roster":
        for (const p of m.list) if (p.id !== this.id) this.players.set(p.id, p);
        break;
      case "join":
        if (m.player.id !== this.id) {
          this.players.set(m.player.id, m.player);
          if (this.onJoin) this.onJoin(m.player);
        }
        break;
      case "leave":
        this.players.delete(m.id);
        if (this.onLeave) this.onLeave(m.id);
        break;
      case "pose": {
        const p = this.players.get(m.id);
        if (p) { p.x = m.x; p.z = m.z; p.facing = m.facing; }
        break;
      }
      case "weaponChange": {
        const p = this.players.get(m.id);
        if (p) p.weapon = m.weapon;
        break;
      }
      case "shot":
        if (this.onShot) this.onShot(m.id, m.dx, m.dz, m.weapon);
        break;
      case "hit": {
        const p = this.players.get(m.id);
        if (p) p.hp = m.hp;
        if (m.id === this.id && this.me) this.me.hp = m.hp;
        if (this.onHit) this.onHit(m.id, m.hp, m.by);
        break;
      }
      case "kill": {
        const victim = this.players.get(m.id);
        if (victim) { victim.alive = false; victim.deaths = m.victimDeaths; }
        if (m.id === this.id && this.me) { this.me.alive = false; this.me.deaths = m.victimDeaths; }
        const killer = this.players.get(m.by);
        if (killer) killer.kills = m.killerKills;
        if (m.by === this.id && this.me) this.me.kills = m.killerKills;
        if (this.onKill) this.onKill(m.id, m.by, m.killerKills, m.victimDeaths);
        break;
      }
      case "respawn": {
        const p = this.players.get(m.id);
        if (p) { p.x = m.x; p.z = m.z; p.hp = m.hp; p.alive = true; }
        if (m.id === this.id && this.me) { this.me.x = m.x; this.me.z = m.z; this.me.hp = m.hp; this.me.alive = true; }
        if (this.onRespawn) this.onRespawn(m.id, m.x, m.z, m.hp);
        break;
      }
      case "enemies": {
        const seen = new Set();
        for (const e of m.list) { this.enemies.set(e.id, e); seen.add(e.id); }
        for (const id of [...this.enemies.keys()]) if (!seen.has(id)) this.enemies.delete(id);
        break;
      }
      case "enemyHit":
        if (this.onEnemyHit) this.onEnemyHit(m.id, m.hp, m.by);
        break;
      case "enemyDown": {
        const killer = this.players.get(m.by);
        if (killer) killer.kills = m.killerKills;
        if (m.by === this.id && this.me) this.me.kills = m.killerKills;
        this.enemies.delete(m.id);
        if (this.onEnemyDown) this.onEnemyDown(m.id, m.by);
        break;
      }
      case "wave":
        this.wave = m.wave;
        this.waveState = m.state === "start" ? "active" : "intermission";
        if (this.onWave) this.onWave(m.wave, m.state, m);
        break;
    }
  }

  sendPose(x, z, facing) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: "pose", x, z, facing }));
  }

  sendShoot(dx, dz) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: "shoot", dx, dz }));
  }

  sendWeapon(id) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: "weapon", id }));
  }

  scoreboard() {
    const list = [...this.players.values()];
    if (this.me) list.push({ id: this.id, name: "Bạn", kills: this.me.kills, deaths: this.me.deaths, team: this.me.team });
    return list.sort((a, b) => (b.kills || 0) - (a.kills || 0));
  }
}
