export class Net {
  constructor() {
    this.ws = null;
    this.id = null;
    this.players = new Map(); // id -> {id,name,x,z,facing,hp,alive,kills,deaths}
    this.arenaHalf = 42;
    this.obstacles = [];
    this.onReady = false;
    this.onShot = null;      // (id, dx, dz) => void
    this.onHit = null;       // (id, hp, byId) => void
    this.onKill = null;      // (id, byId, killerKills, victimDeaths) => void
    this.onRespawn = null;   // (id, x, z, hp) => void
    this.onJoin = null;      // (player) => void
    this.onLeave = null;     // (id) => void
  }

  connect(name) {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      this.ws = new WebSocket(`${proto}//${location.host}/ws`);

      this.ws.addEventListener("open", () => {
        this.ws.send(JSON.stringify({ t: "name", name }));
      });

      this.ws.addEventListener("message", (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch { return; }
        this._handle(m, resolve);
      });

      this.ws.addEventListener("close", () => { this.onReady = false; });
      this.ws.addEventListener("error", () => reject(new Error("Không kết nối được máy chủ")));
    });
  }

  _handle(m, resolve) {
    switch (m.t) {
      case "welcome":
        this.id = m.id;
        this.arenaHalf = m.arenaHalf;
        this.obstacles = m.obstacles;
        this.me = m.you;
        this.onReady = true;
        resolve();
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
      case "shot":
        if (this.onShot) this.onShot(m.id, m.dx, m.dz);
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
    }
  }

  sendPose(x, z, facing) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: "pose", x, z, facing }));
  }

  sendShoot(dx, dz) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: "shoot", dx, dz }));
  }

  scoreboard() {
    const list = [...this.players.values()];
    if (this.me) list.push({ id: this.id, name: "Bạn", kills: this.me.kills, deaths: this.me.deaths });
    return list.sort((a, b) => (b.kills || 0) - (a.kills || 0));
  }
}
